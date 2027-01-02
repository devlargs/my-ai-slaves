import {
  type Account,
  type ActivityEntry,
  ActivityEvent,
  type CreateTaskRequest,
  type DiffResponse,
  formatLocalIso,
  type HistoryItem,
  type HistoryPage,
  matchesSearch,
  NO_REPO,
  NO_REPO_NAME,
  QueuedTaskStatus,
  type RawLine,
  Repo,
  type SettingsFile,
  skillRefs,
  type StreamEvent,
  Task,
  TaskMode,
  TaskSession,
  TaskSource,
  type TaskView,
  promptHasContent,
} from "@my-ai-slaves/shared";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AdapterRegistry } from "../providers";
import { preview } from "../providers/spawn";
import type { RunHandle, RunResult } from "../providers/types";
import { THIS_MACHINE } from "../remote/machine";
import type { NewActivityEntry } from "../storage/activity-log";
import type { AttachmentStore } from "../storage/attachment-store";
import type { DataStores } from "../storage/data-stores";
import type { AccountService } from "./account-service";
import { pickAccount } from "./account-router";
import { badRequest, type Broadcaster, conflict, notFound, shortTime, slugify } from "./common";
import { EmptyMessageError, type PromptAssembler } from "./prompt-assembler";
import type { PromptLibrary } from "./prompt-library";
import type { RepoService } from "./repo-service";
import type { RepoGit } from "./repo-git";
import { addRun, defaultRun, RunChanges, type RunStart } from "./run-changes";
import { planRun, type ResolvedRepoPrompts, type RunInputs, runFiles } from "./run-plan";
import { activityOnHiddenRepo, hiddenRepoOf, readHidden, reorderWithin, shownActivity, shownHistory, shownTask, tasksOnHiddenExtraRepos } from "./visibility";

const LIVE_BUFFER_LIMIT = 5000;
/** The waiting note of every pending task while the queue is paused. */
export const PAUSED_NOTE = "Queue paused. Resume it to start tasks.";
/** The waiting note of a task you paused on its own. */
export const TASK_PAUSED_NOTE = "Paused by you. Resume it to run it again.";
/** How long a run goes before it asks whether to keep running or pause (and again after each "keep running"). */
const LONG_RUN_MS = 20 * 60 * 1000;
// Raw lines can be huge (a tool result carrying a whole file), and every task in the queue keeps
// its buffer: capped by size as well as by count, so the server's memory stays bounded.
const RAW_BUFFER_MAX_CHARS = 4_000_000;
const MAX_TIMER_MS = 60 * 60 * 1000;
/** Usage-limit / logged-out runs allowed per account in a task's chain before the task stops re-queueing. */
const MAX_FALLBACKS_PER_ACCOUNT = 2;

/**
 * The stand-in repo of a task with no repository (Ask only): an empty scratch folder on this computer,
 * no account chain (the task's picked subscription runs it), no repo prompts, nothing to diff.
 * `SLAVES_ASK_DIR` overrides the folder (the tests point it at a temp one).
 */
export function noRepo(): Repo {
  return { ...Repo.parse({ id: "none", name: NO_REPO_NAME, path: process.env.SLAVES_ASK_DIR || join(tmpdir(), "my-ai-slaves-ask"), defaultBranch: "main" }), id: NO_REPO };
}

interface LiveRun {
  taskId: string;
  repo: string;
  /** Every repo the run reaches (the main one + the task's other repos): busy until it ends. */
  repos: string[];
  account: Account;
  handle: RunHandle;
  isReply: boolean;
  cancelRequested: boolean;
  /** Stopped because the queue was paused: it goes back to pending instead of interrupted. */
  paused?: boolean;
  /** The repo as it was before the CLI started, for the run's diff (null: no repo, or it couldn't be recorded). */
  before?: RunStart | null;
}

export interface OutputBuffer {
  events: StreamEvent[];
  raw: RawLine[];
  /** Total length of the lines in `raw`. */
  rawChars: number;
  /** While the CLI runs: when it last wrote anything (epoch ms), and when the page was last told so. */
  lastOutputAt?: number;
  lastPulseAt?: number;
}

/** The page is told the CLI is still writing at most this often. */
const PULSE_MS = 5000;

const newBuffer = (): OutputBuffer => ({ events: [], raw: [], rawChars: 0 });

/**
 * A task's live output rebuilt from its activity log, for when its in-memory buffer is gone (an ended
 * task in History, or a task after a restart): what you sent each run, the agent's messages, tool
 * calls, file edits and warnings. Streaming text and raw lines aren't logged, so they aren't in it.
 */
/** Activity entries that end a run (a limit is followed by its fallback; only the first counts). */
const RUN_END_EVENTS = new Set<ActivityEntry["event"]>([
  "finished",
  "failed",
  "cancelled",
  "interrupted",
  "limit-hit",
  "fallback",
  "marked-finished",
  "discarded",
]);

export function eventsFromActivity(entries: readonly ActivityEntry[]): StreamEvent[] {
  const events: StreamEvent[] = [];
  let message = "";
  const replies: string[] = [];
  let calls = 0;
  // A run is open from its `started` entry to the entry that ends it: its prompt's timer.
  let open = false;
  const endRun = (at: string) => {
    if (open) events.push({ kind: "run-end", at });
    open = false;
  };
  for (const e of entries) {
    const data = e.data ?? {};
    if (RUN_END_EVENTS.has(e.event)) endRun(e.at);
    switch (e.event) {
      case "queued":
        if (typeof data.message === "string") message = data.message;
        break;
      case "reply":
        if (typeof data.message === "string") replies.push(data.message);
        break;
      case "started": {
        endRun(e.at); // one that ended with no entry of its own (a refused login tried once more)
        open = true;
        const reply = data.kind === "reply";
        const names = (list: unknown) => (Array.isArray(list) ? list.map((p) => String((p as { name?: unknown }).name ?? "")).filter(Boolean) : []);
        events.push({
          kind: "user",
          text: reply ? (replies.shift() ?? "") : message,
          reply,
          attachments: [],
          prompts: reply ? names(data.boundPrompts) : [...names(data.repoPrompts), ...names(data.boundPrompts)],
          ...(Array.isArray(data.skills) && data.skills.length ? { skills: data.skills.map(String) } : {}),
          at: e.at,
        });
        break;
      }
      case "message":
        events.push({ kind: "message", text: typeof data.text === "string" ? data.text : e.detail });
        break;
      case "tool-call": {
        const tool = typeof data.tool === "string" ? data.tool : (e.detail.split(":")[0] ?? "");
        const summary = e.detail.startsWith(`${tool}: `) ? e.detail.slice(tool.length + 2) : e.detail;
        const callId = typeof data.callId === "string" ? data.callId : `logged-${calls}`;
        calls++;
        const detail = typeof data.input === "string" && data.input ? data.input : undefined;
        // Tool results aren't logged: the call is shown as finished.
        events.push({ kind: "tool-start", callId, tool, summary, ...(detail ? { detail } : {}) }, { kind: "tool-end", callId, ok: true, summary: "" });
        break;
      }
      case "file-edit":
        events.push({ kind: "file-edit", path: e.detail });
        break;
      case "warning":
        events.push({ kind: "warning", text: e.detail });
        break;
      default:
        break;
    }
  }
  return events;
}

export interface QueueDeps {
  stores: DataStores;
  accounts: AccountService;
  repos: RepoService;
  git: RepoGit;
  assembler: PromptAssembler;
  adapters: AdapterRegistry;
  broadcaster: Broadcaster;
  attachments: AttachmentStore;
  prompts: PromptLibrary;
  now?: () => Date;
  /** How long a run goes before it asks to keep running or pause. Default 20 minutes (the tests use less). */
  longRunMs?: number;
  /** First wait before a scheduler pass that threw is tried again (doubling, at most 60 s). Default 5 s. */
  schedulerRetryMs?: number;
}

/** The longest wait between retries of a scheduler pass that threw. */
const MAX_SCHEDULER_RETRY_MS = 60 * 1000;

/** The repo's committer, else the default committer, else null (your git config). */
export const identityOf = (repo: Repo, settings: SettingsFile) => {
  const committer =
    settings.committers.find((c) => c.id === repo.committerId) ??
    settings.committers.find((c) => c.id === settings.defaultCommitterId);
  if (committer) return { name: committer.name, email: committer.email };
  return { name: repo.committerName, email: repo.committerEmail };
};

const pushCapped = <T>(list: T[], item: T) => {
  list.push(item);
  if (list.length > LIVE_BUFFER_LIMIT) list.splice(0, list.length - LIVE_BUFFER_LIMIT);
};

/** Adds a raw line, then drops the oldest ones while the buffer is over either limit (the newest line always stays). */
export function pushRawCapped(buffer: OutputBuffer, line: RawLine, maxLines = LIVE_BUFFER_LIMIT, maxChars = RAW_BUFFER_MAX_CHARS): void {
  buffer.raw.push(line);
  buffer.rawChars += line.line.length;
  let drop = 0;
  while (drop < buffer.raw.length - 1 && (buffer.raw.length - drop > maxLines || buffer.rawChars > maxChars)) {
    buffer.rawChars -= (buffer.raw[drop] as RawLine).line.length;
    drop += 1;
  }
  if (drop > 0) buffer.raw.splice(0, drop);
}

/**
 * Owns queue.json and every task run.
 * - 1 running task per repo, `maxParallelTasks` overall, pending tasks start in queue order.
 * - Runs happen in the repo exactly as it's checked out. The app never creates, switches, resets, commits
 *   or deletes branches (in the main repo or a cross-repo task's other repos): the ticked repo prompts
 *   tell the agent how to handle changes. It only records where the checkout was, to show a diff.
 * - Usage limit / logged out mid-run → mark the account and re-run the same prompt on the next account
 *   in the chain (or wait until one frees up).
 */
export class QueueService {
  private readonly live = new Map<string, LiveRun>();
  /** Tasks marked running whose process isn't attached yet (git, attachments, CLI setup): their repos are held too. */
  private readonly starting = new Map<string, string[]>();
  /** Accounts a running or starting task uses (the one it runs on + the one its resumed session is from). */
  private readonly heldAccounts = new Map<string, string[]>();
  /** Tasks whose last run on a local Claude account was refused (401) and already got their one retry. */
  private readonly authRetried = new Set<string>();
  /** Whether a commit-graph action is queued or running in a repo (set by the app; none in tests). */
  private repoActionInFlight: (repoId: string) => boolean = () => false;
  /** Why nothing may start here right now (another machine is the active one), or null. */
  private machineLock: () => string | null = () => null;
  private readonly runsChangedListeners: (() => void)[] = [];
  private taskFinished: (task: Task) => Promise<void> = async () => {};
  private readonly runEndedListeners: (() => void)[] = [];
  private readonly buffers = new Map<string, OutputBuffer>();
  private waitingNotes = new Map<string, string>();
  /** Tasks whose run the paused queue stopped: their next run adds to the output shown so far. */
  private readonly pausedRuns = new Set<string>();
  /** Per running task: the timer that makes it ask to keep running or pause (Long-run check). */
  private readonly longRunTimers = new Map<string, NodeJS.Timeout>();
  /**
   * Accounts whose CLI couldn't be started (`account:<id>`) and tasks that couldn't be set up to run
   * (`task:<id>`): skipped until `until`, then tried again, each strike waiting twice as long (up to 5 min).
   */
  private readonly startBlocks = new Map<string, { until: number; message: string; strikes: number }>();
  private ticking = false;
  private tickAgain = false;
  private timer: NodeJS.Timeout | null = null;
  /** Scheduler passes that threw in a row: the next retry waits 5 s, doubling up to 60 s (reset by a pass that works). */
  private failedPasses = 0;
  /** Set by shutdown(): nothing new starts (queued tasks, replies, fallbacks), runs being started don't spawn. */
  private stopping = false;
  /** startRun calls in flight, so shutdown can wait for them to settle. */
  private readonly launches = new Set<Promise<void>>();
  private readonly now: () => Date;
  private readonly changes: RunChanges;

  constructor(private readonly deps: QueueDeps) {
    this.changes = new RunChanges(deps.stores.paths.root);
    this.now = deps.now ?? (() => new Date());
    // Deleting an account logs it out and removes its config folder: refused while a task uses it.
    deps.accounts.useTaskLock(
      (accountId) => this.taskUsingAccount(accountId),
      (accountId) => [...this.heldAccounts].filter(([, ids]) => ids.includes(accountId)).map(([taskId]) => taskId),
    );
  }

  private get stores() {
    return this.deps.stores;
  }

  private stamp(): string {
    return formatLocalIso(this.now());
  }

  private log(entry: NewActivityEntry): void {
    this.stores.activity.append(entry).catch((error) => console.error(`[activity] ${(error as Error).message}`));
  }

  // ── lifecycle ────────────────────────────────────────────────────────────

  /**
   * Tasks that were running when the server stopped come back as interrupted, except those stopped
   * by "Update and restart": they go back in the queue and run again.
   */
  async init(): Promise<void> {
    // A repo that becomes reachable (or unreachable) again changes what can run.
    this.deps.repos.onChange(() => void this.tick());
    await this.deps.repos.migrateCommitters();
    await this.migrateLegacyWorktrees();
    await this.recordLeftovers();
    const interrupted: Task[] = [];
    const resumed: Task[] = [];
    const { here, root } = this.stores.platform;
    await this.stores.queue.update((q) => {
      for (const task of q.tasks) {
        // A data folder shared with another platform: its running tasks are its own, left alone here.
        if ((task.runningOn ?? root) !== here) continue;
        // The question was about a run that is gone now.
        delete task.askContinue;
        if (task.resumeOnStart && (task.status === "running" || task.status === "interrupted")) {
          task.resumeOnStart = false;
          task.status = "pending";
          task.currentAccount = null;
          // A reply resumes its session with the same reply; a first run starts over in a new one.
          if (task.pendingReply === null || !task.session) task.session = null;
          task.updatedAt = this.stamp();
          resumed.push(task);
        } else if (task.status === "running") {
          task.status = "interrupted";
          task.resumeOnStart = false;
          task.updatedAt = this.stamp();
          interrupted.push(task);
        } else if (task.resumeOnStart) {
          task.resumeOnStart = false;
        }
      }
    });
    for (const task of resumed) {
      this.log({
        taskId: task.id,
        repo: task.repo,
        account: null,
        event: "queued",
        detail: "The app restarted for an update while this task was running: running it again.",
      });
    }
    for (const task of interrupted) {
      this.log({
        taskId: task.id,
        repo: task.repo,
        account: task.currentAccount,
        event: "interrupted",
        detail: "The server stopped while this task was running. Retry it or discard it.",
      });
    }
    await this.tick();
    void this.sweepAttachments();
  }

  // ── what each run changed ────────────────────────────────────────────────

  /** Saves what a run changed since `before`. Never throws: a run's end doesn't depend on its diff. */
  private async recordChanges(repo: Repo | undefined, before: RunStart): Promise<void> {
    try {
      if (!repo) return await this.changes.discard(null, before); // no longer registered
      const run = await this.changes.finish(repo, before);
      if (!run) return;
      await this.stores.taskDiffs(before.taskId).update((f) => {
        f.runs = addRun(f.runs, run);
      });
    } catch (error) {
      console.error(`[diff] ${before.taskId}: ${(error as Error).message}`);
    }
  }

  /** Runs the last stop of the app cut off: recorded before anything runs in their repos again. */
  private async recordLeftovers(): Promise<void> {
    const left = await this.changes.leftovers();
    if (left.length === 0) return;
    const repos = await this.deps.repos.list();
    await Promise.all(left.map((before) => this.recordChanges(repos.find((r) => r.id === before.repo), before)));
  }

  // ── attachments ──────────────────────────────────────────────────────────

  /** Every attachment id a queued task, reply, saved prompt or repo prompt still refers to. */
  private async attachmentsInUse(): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const t of (await this.stores.queue.read()).tasks) {
      for (const a of t.attachments) ids.add(a.id);
      for (const r of t.replies) for (const a of r.attachments) ids.add(a.id);
    }
    for (const p of await this.deps.prompts.list()) for (const a of p.attachments) ids.add(a.id);
    for (const repo of await this.deps.repos.list()) {
      const list = await this.deps.repos.prompts(repo.id).catch(() => null);
      for (const p of (await list?.list()) ?? []) for (const a of p.attachments) ids.add(a.id);
    }
    return ids;
  }

  /**
   * A task left the queue: delete its files (here and on its repo's host) unless something else
   * still uses them. Never fails the action that removed the task.
   */
  private releaseAttachments(task: Task): Promise<void> {
    const ids = [...task.attachments, ...task.replies.flatMap((r) => r.attachments)].map((a) => a.id);
    if (ids.length === 0) return Promise.resolve();
    const release = (async () => {
      const inUse = await this.attachmentsInUse();
      const unused = ids.filter((id) => !inUse.has(id));
      if (unused.length === 0) return;
      const repos = await this.deps.repos.list();
      const hosts = [task.repo, ...task.extraRepos.map((e) => e.repo)]
        .map((id) => repos.find((r) => r.id === id)?.host)
        .filter((h): h is string => !!h);
      await this.deps.attachments.remove(unused, hosts);
    })().catch((error: unknown) => console.error(`[attachments] ${(error as Error).message}`));
    this.attachmentWork.add(release);
    return release.finally(() => this.attachmentWork.delete(release));
  }

  /** Cleanup still in progress (tests wait for it). */
  private readonly attachmentWork = new Set<Promise<void>>();
  async settleAttachments(): Promise<void> {
    await Promise.all([...this.attachmentWork]);
  }

  /**
   * On startup: delete attachment folders older than a day that nothing refers to (a draft never
   * queued, a file removed in the composer, a prompt's replaced screenshot), here and on every repo host.
   */
  sweepAttachments(minAgeMs?: number): Promise<void> {
    const sweep = (async () => {
      const keep = await this.attachmentsInUse();
      const hosts = (await this.deps.repos.list()).map((r) => r.host).filter((h): h is string => !!h);
      await this.deps.attachments.sweep(keep, hosts, minAgeMs);
    })().catch((error: unknown) => console.error(`[attachments] ${(error as Error).message}`));
    this.attachmentWork.add(sweep);
    return sweep.finally(() => this.attachmentWork.delete(sweep));
  }

  /**
   * One-time move off worktrees: commit what an old worktree held onto its branch, remove the
   * worktree (the branch stays in the repo), and record the branch on the task.
   */
  private async migrateLegacyWorktrees(): Promise<void> {
    const { tasks } = await this.stores.queue.read();
    const legacy = tasks.filter((t) => t.worktree);
    if (legacy.length === 0) return;
    const repos = await this.deps.repos.list();
    const settings = await this.stores.settings.read();
    for (const task of legacy) {
      const wt = task.worktree as NonNullable<Task["worktree"]>;
      const repo = repos.find((r) => r.id === task.repo);
      if (repo) {
        try {
          await this.deps.git.removeLegacyWorktree(repo, wt.path, `${task.title} (moved off worktree)`, identityOf(repo, settings));
        } catch (e) {
          console.error(`[queue] couldn't move ${task.id} off its worktree (left as is): ${(e as Error).message}`);
          continue;
        }
      }
      await this.updateTask(task.id, (t) => {
        t.branch = { name: wt.branch, base: wt.baseBranch, baseCommit: wt.baseCommit, returnTo: null };
        delete t.worktree;
      });
      this.log({
        taskId: task.id,
        repo: task.repo,
        account: null,
        event: "warning",
        detail: `Moved off its worktree: the work is on branch ${wt.branch} in the repo.`,
      });
    }
  }

  /** Stops every run. `resume`: they run again on the next start (the app is restarting for an update). */
  async shutdown(opts: { resume?: boolean } = {}): Promise<void> {
    // First: a run ending below frees its repo and slot, and must not start the next queued task.
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (opts.resume && this.live.size > 0) {
      const ids = new Set(this.live.keys());
      await this.stores.queue
        .update((q) => {
          for (const t of q.tasks) if (ids.has(t.id)) t.resumeOnStart = true;
        })
        .catch(() => {});
    }
    // Until nothing is running or starting: a task still starting goes back to pending without spawning
    // (launch checks `stopping`), and any run that attached meanwhile is stopped too.
    const cancelled = new Set<LiveRun>();
    const deadline = Date.now() + 30_000; // a run whose end never settles can't hold up quitting forever
    while ((this.live.size > 0 || this.launches.size > 0) && Date.now() < deadline) {
      const runs = [...this.live.values()].filter((run) => !cancelled.has(run));
      for (const run of runs) {
        cancelled.add(run);
        run.cancelRequested = true;
      }
      await Promise.all([
        ...runs.map((run) => run.handle.cancel().catch(() => {})),
        ...[...this.launches].map((p) => p.catch(() => {})),
      ]);
      // finishRun deletes from `live` once the queue is written; give a settled run a moment to do that.
      if (runs.length === 0 && this.launches.size === 0 && this.live.size > 0) await new Promise((r) => setTimeout(r, 20));
    }
    await this.stores.activity.close().catch(() => {});
  }

  /** Lets the scheduler wait for a commit-graph action (pull, rebase…) in a repo before starting a task there. */
  useRepoActionLock(inFlight: (repoId: string) => boolean): void {
    this.repoActionInFlight = inFlight;
  }

  /**
   * One active machine at a time (cloud sync): while this returns a reason, no queued task, reply or
   * fallback starts here. Running tasks go on to the end.
   */
  useMachineLock(lockedReason: () => string | null): void {
    this.machineLock = lockedReason;
  }

  /** Called whenever a task starts or stops running here (the number of running tasks may have changed). */
  onRunsChanged(cb: () => void): void {
    this.runsChangedListeners.push(cb);
  }

  private runsChanged(): void {
    for (const listener of this.runsChangedListeners) listener();
  }

  /** The tasks running (or starting) here, as the app shows them: tasks on hidden repos are left out. */
  async runningTasks(): Promise<{ id: string; title: string }[]> {
    const ids = new Set([...this.live.keys(), ...this.starting.keys()]);
    if (ids.size === 0) return [];
    return (await this.list()).filter((t) => ids.has(t.id)).map((t) => ({ id: t.id, title: t.title }));
  }

  /** Called (not awaited) after a task is marked finished, e.g. to close the GitHub issue it came from. */
  onTaskFinished(cb: (task: Task) => Promise<void>): void {
    this.taskFinished = cb;
  }

  /** Called whenever a run ends (its repos and accounts are free again), e.g. for cloud sync's waiting changes. */
  onRunEnded(cb: () => void): void {
    this.runEndedListeners.push(cb);
  }

  // ── reads ────────────────────────────────────────────────────────────────

  /** Repos (main and extra) in a running or starting task right now. */
  busyRepoIds(): Set<string> {
    return new Set([...[...this.live.values()].flatMap((r) => r.repos), ...[...this.starting.values()].flat()]);
  }

  /** The running or starting task that uses the account (runs on it, or resumes a session from it). */
  taskUsingAccount(accountId: string): string | null {
    for (const [taskId, ids] of this.heldAccounts) if (ids.includes(accountId)) return taskId;
    return null;
  }

  /** The queue as the app shows it: tasks on a hidden repo (Settings → Security) are left out. */
  async list(): Promise<TaskView[]> {
    const { tasks } = await this.stores.queue.read();
    const hidden = await readHidden(this.stores);
    return tasks
      .filter((t) => !hiddenRepoOf(t, hidden))
      .map((t) => ({ ...shownTask(t, hidden), waitingNote: t.status === "pending" ? (this.waitingNotes.get(t.id) ?? null) : null }));
  }

  /** Status lines and notifications of a task on a hidden repo aren't sent to the page. */
  private async quiet(task: Pick<Task, "repo" | "extraRepos">): Promise<boolean> {
    return hiddenRepoOf(task, await readHidden(this.stores)) !== null;
  }

  private async getTask(id: string): Promise<Task> {
    const task = (await this.stores.queue.read()).tasks.find((t) => t.id === id);
    if (!task) throw notFound(`Task "${id}" is not in the queue.`);
    return task;
  }

  replay(taskId: string): OutputBuffer {
    return this.buffers.get(taskId) ?? newBuffer();
  }

  /**
   * Whether the app may show this task (Settings → Security): not when it is on a hidden repo, in
   * the queue or in its activity log. A task that is in neither is left to the caller's own 404.
   */
  async isShown(taskId: string): Promise<boolean> {
    const hidden = await readHidden(this.stores);
    if (hidden.repos.size === 0) return true;
    const task = (await this.stores.queue.read()).tasks.find((t) => t.id === taskId);
    if (task && hiddenRepoOf(task, hidden)) return false;
    return !activityOnHiddenRepo(await this.stores.activity.forTask(taskId), hidden);
  }

  /** A task's activity log as its History tab shows it: 404 on a hidden repo, hidden subscriptions unnamed. */
  async activityForView(taskId: string): Promise<ActivityEntry[]> {
    if (!(await this.isShown(taskId))) throw notFound(`Task "${taskId}" is not in the queue or History.`);
    return shownActivity(await this.stores.activity.forTask(taskId), await readHidden(this.stores));
  }

  /** What a task view shows on opening: the live buffer, else the output rebuilt from the activity log. */
  async replayForView(taskId: string): Promise<OutputBuffer> {
    if (!(await this.isShown(taskId))) return newBuffer();
    const buffer = this.buffers.get(taskId);
    if (buffer) return buffer;
    return { ...newBuffer(), events: eventsFromActivity(await this.activityForView(taskId)) };
  }

  async publish(): Promise<void> {
    this.deps.broadcaster.queueUpdated(await this.list(), await this.isPaused());
  }

  // ── pause ────────────────────────────────────────────────────────────────

  /** Whether the whole queue is paused (saved in the queue file, so it holds after a restart). */
  async isPaused(): Promise<boolean> {
    return (await this.stores.queue.read()).paused === true;
  }

  /** Pauses (nothing starts, runs here are stopped and go back to pending) or resumes the queue. */
  async setPaused(paused: boolean): Promise<void> {
    await this.stores.queue.update((q) => {
      if (paused) q.paused = true;
      else delete q.paused;
    });
    if (paused) this.stopRunsForPause();
    await this.publish();
    void this.tick();
  }

  /**
   * The queue file changed on another computer sharing the data folder: show it, and if it paused the
   * queue, stop the runs here. Nothing is started from this, so two computers don't race for one task.
   */
  async queueChangedElsewhere(): Promise<void> {
    await this.publish();
    if (await this.isPaused()) this.stopRunsForPause();
    this.stopPausedTasks((await this.stores.queue.read()).tasks);
  }

  /** Stops every run here for a paused queue; each goes back to pending as it ends (recordRunEnd). */
  private stopRunsForPause(): void {
    for (const run of this.live.values()) this.pauseRun(run);
  }

  /** Stops the runs here of tasks paused on their own (paused here or on another computer sharing the folder). */
  private stopPausedTasks(tasks: readonly Task[]): void {
    for (const task of tasks) {
      const run = task.paused ? this.live.get(task.id) : undefined;
      if (run) this.pauseRun(run);
    }
  }

  /** Stops a run so it goes back to pending in its place, output kept (recordRunEnd). */
  private pauseRun(run: LiveRun): void {
    if (run.cancelRequested) return;
    run.cancelRequested = true;
    run.paused = true;
    run.handle.cancel().catch((error: unknown) => console.error(`[queue] pausing ${run.taskId}: ${(error as Error).message}`));
  }

  // ── long-run check ───────────────────────────────────────────────────────

  /** (Re)starts the timer after which the running task asks to keep running or pause. */
  private armLongRun(taskId: string): void {
    this.disarmLongRun(taskId);
    const timer = setTimeout(() => {
      this.longRunTimers.delete(taskId);
      this.askToContinue(taskId).catch((error: unknown) => console.error(`[queue] long-run check ${taskId}: ${(error as Error).message}`));
    }, this.deps.longRunMs ?? LONG_RUN_MS);
    timer.unref?.();
    this.longRunTimers.set(taskId, timer);
  }

  private disarmLongRun(taskId: string): void {
    const timer = this.longRunTimers.get(taskId);
    if (timer) clearTimeout(timer);
    this.longRunTimers.delete(taskId);
  }

  private async askToContinue(taskId: string): Promise<void> {
    const run = this.live.get(taskId);
    if (!run || run.cancelRequested) return;
    let asked: Task | null = null;
    await this.stores.queue.update((q) => {
      const t = q.tasks.find((x) => x.id === taskId);
      if (t?.status !== "running" || t.askContinue) return;
      t.askContinue = true;
      t.updatedAt = this.stamp();
      asked = structuredClone(t);
    });
    const task = asked as Task | null;
    if (!task) return;
    await this.publish();
    if (!(await this.quiet(task))) {
      this.deps.broadcaster.notify(task.id, "Task still running", `${task.title}: keep it running, or pause it so the next task can start?`);
    }
  }

  /** "Keep running": the question goes away and comes back after another stretch of the same run. */
  async keepRunning(id: string): Promise<void> {
    await this.updateTask(id, (t) => {
      delete t.askContinue;
    });
    if (this.live.has(id)) this.armLongRun(id);
    await this.publish();
  }

  /**
   * Pauses one task (a running one is stopped and goes back to pending in its place, output kept) so the rest
   * of the queue goes on, or resumes it.
   */
  async setTaskPaused(id: string, paused: boolean): Promise<void> {
    const task = await this.updateTask(id, (t) => {
      if (!paused) {
        delete t.paused;
        return;
      }
      if (t.status !== "running" && t.status !== "pending") throw conflict(`Only a running or pending task can be paused (this one is ${t.status}).`);
      t.paused = true;
      delete t.askContinue;
    });
    if (paused) {
      this.disarmLongRun(id);
      this.stopPausedTasks([task]);
    } else {
      this.log({ taskId: id, repo: task.repo, account: null, event: "queued", detail: "Resumed: it runs again in its place in the queue." });
    }
    await this.publish();
    void this.tick();
  }

  private async updateTask(id: string, change: (t: Task) => void): Promise<Task> {
    let updated: Task | undefined;
    await this.stores.queue.update((q) => {
      updated = q.tasks.find((t) => t.id === id);
      if (!updated) throw notFound(`Task "${id}" is not in the queue.`);
      change(updated);
      updated.updatedAt = this.stamp();
    });
    return updated as Task;
  }

  private async removeTask(id: string): Promise<void> {
    let removed: Task | undefined;
    await this.stores.queue.update((q) => {
      removed = q.tasks.find((t) => t.id === id);
      q.tasks = q.tasks.filter((t) => t.id !== id);
    });
    this.buffers.delete(id);
    this.pausedRuns.delete(id);
    this.waitingNotes.delete(id);
    if (removed) void this.releaseAttachments(removed);
  }

  // ── commands ─────────────────────────────────────────────────────────────

  /** `internal` is set by the app itself (never from a request body): where the task came from. */
  async create(req: CreateTaskRequest, internal: { source?: TaskSource } = {}): Promise<TaskView> {
    const message = req.message ?? "";
    if (!message.trim() && !req.attachmentIds?.length && !req.promptIds?.length) {
      throw badRequest("The task message is empty. Type a message, attach a file or bind a saved prompt.");
    }
    const bare = req.repo === NO_REPO;
    // A hidden repo (Settings → Security) answers like one that doesn't exist, as the main repo or another one.
    const repo = bare ? noRepo() : await this.deps.repos.getShown(req.repo);
    const override = req.accountOverride || null;
    const draft = req.draft === true;
    const overrideAccount = override ? await this.deps.accounts.get(override) : null;
    if (overrideAccount?.hidden) throw notFound(`No account "${override}".`);
    // A remote subscription only serves repos on its own host, so it could never run a task with no repository.
    if (bare && overrideAccount?.host) {
      throw badRequest(`"${overrideAccount.id}" runs on ${overrideAccount.host}. A task with no repository runs on this computer: pick a local subscription.`);
    }
    // No repository: there is no chain to fall back on, so the subscription is picked with the task.
    if (bare && !draft && !override) throw badRequest("Pick the subscription to ask with: a task with no repository has no account chain.");
    if (req.replacesDraft !== undefined && (await this.getTask(req.replacesDraft)).status !== "draft") {
      throw conflict(`Task "${req.replacesDraft}" is not a draft.`);
    }
    // A draft never runs, so it doesn't need an account yet.
    if (!draft && !override && repo.accountChain.length === 0) {
      throw badRequest(`"${repo.id}" has no accounts in its chain. Add some on the Repos page.`);
    }
    const attachments = await this.deps.attachments.resolve(req.attachmentIds);
    const promptIds = await this.deps.prompts.validate(req.promptIds);
    // A bound prompt counts only if it sends something: a blank one is skipped at run time.
    const boundPrompts = (await this.deps.prompts.resolve(promptIds)).prompts;
    if (!message.trim() && attachments.length === 0 && !boundPrompts.some(promptHasContent)) {
      throw badRequest("The task message is empty. Type a message, attach a file or bind a saved prompt.");
    }
    // Not given (API, scripts) = the repo's default prompts, as the composer pre-ticks them.
    const repoPrompts = bare ? null : await this.deps.repos.prompts(repo.id);
    const repoPromptIds = !repoPrompts ? [] : req.repoPromptIds === undefined ? await repoPrompts.defaultIds() : await repoPrompts.validate(req.repoPromptIds);
    const extraRepos: Task["extraRepos"] = [];
    for (const extra of bare ? [] : await this.deps.repos.extras(repo, req.extraRepos)) {
      const list = await this.deps.repos.prompts(extra.id);
      const ticked = req.extraRepoPromptIds?.[extra.id];
      extraRepos.push({ repo: extra.id, promptIds: ticked === undefined ? await list.defaultIds() : await list.validate(ticked) });
    }

    // Only the skills the message really invokes (`/<name>` in it) are kept: the text is what the CLI expands.
    const skills = skillRefs(message, req.skills ?? []);

    // An attachments-only task is titled after its files; a prompts-only one after its bound prompts.
    const firstLine =
      message.trim().split("\n")[0] ||
      attachments.map((a) => a.name).join(", ") ||
      boundPrompts.map((p) => p.name).join(", ");
    const title = firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine;
    const slug = slugify(firstLine.split(/\s+/).slice(0, 6).join(" ")) || "task";

    let task: Task | undefined;
    let replacedDraft: Task | undefined;
    await this.stores.queue.update((q) => {
      const replaced = req.replacesDraft;
      if (replaced !== undefined && !q.tasks.some((t) => t.id === replaced && t.status === "draft")) {
        throw conflict(`Task "${replaced}" is not a draft.`);
      }
      const at = replaced === undefined ? -1 : q.tasks.findIndex((t) => t.id === replaced);
      replacedDraft = at === -1 ? undefined : q.tasks[at];
      const id = `task_${String(q.nextTaskNumber).padStart(4, "0")}_${slug}`;
      q.nextTaskNumber += 1;
      const stamp = this.stamp();
      task = {
        id,
        title,
        repo: repo.id,
        extraRepos,
        status: draft ? "draft" : "pending",
        message,
        attachments,
        promptIds,
        repoPromptIds,
        accountOverride: override,
        model: req.model ?? null,
        effort: req.effort ?? null,
        // No repository = Ask only (read-only), whatever was picked.
        mode: bare ? "ask" : (req.mode ?? "auto"),
        ...(skills.length ? { skills } : {}),
        currentAccount: null,
        checkout: null,
        branch: null,
        session: null,
        replies: [],
        pendingReply: null,
        fallbacks: 0,
        resumeOnStart: false,
        // An edited draft keeps where it came from (a GitHub issue): app-set, never from the request.
        source: internal.source ?? replacedDraft?.source ?? null,
        createdAt: stamp,
        updatedAt: stamp,
      };
      // A saved-again draft keeps its place; a queued one goes to the back like any new task.
      if (at !== -1 && draft) q.tasks.splice(at, 1, task);
      else {
        if (at !== -1) q.tasks.splice(at, 1);
        q.tasks.push(task);
      }
    });
    const created = task as Task;
    if (req.replacesDraft !== undefined) this.waitingNotes.delete(req.replacesDraft);
    // Files the edited draft no longer has (the ones it kept are in use by the new task).
    if (replacedDraft) void this.releaseAttachments(replacedDraft);
    if (draft) {
      // Nothing started, so nothing to log; it shows up in activity once it's queued.
      await this.publish();
      return { ...created, waitingNote: null };
    }
    this.log({
      taskId: created.id,
      repo: repo.id,
      account: override,
      event: "queued",
      detail: `Queued: ${created.title}`,
      data: { title: created.title, message, accountOverride: override, model: created.model, effort: created.effort, mode: created.mode, attachments, promptIds, repoPromptIds, extraRepos, ...(skills.length ? { skills } : {}), ...(created.source ? { source: created.source } : {}) },
    });
    await this.publish();
    void this.tick();
    return { ...created, waitingNote: null };
  }

  /**
   * Queue a draft as it was saved (the Queue button on its row): the same as loading it into the composer and
   * pressing Queue, so every check and the replacing (issue source, files, back of the queue) stay in `create`.
   */
  async queueDraft(id: string): Promise<TaskView> {
    const d = await this.getTask(id);
    if (d.status !== "draft") throw conflict(`Task "${id}" is not a draft.`);
    return this.create({
      repo: d.repo,
      message: d.message,
      attachmentIds: d.attachments.map((a) => a.id),
      promptIds: d.promptIds,
      repoPromptIds: d.repoPromptIds ?? undefined,
      extraRepos: d.extraRepos.map((x) => x.repo),
      extraRepoPromptIds: Object.fromEntries(d.extraRepos.map((x) => [x.repo, x.promptIds])),
      accountOverride: d.accountOverride,
      model: d.model,
      effort: d.effort,
      mode: d.mode,
      skills: d.skills,
      replacesDraft: id,
    });
  }

  /** Reorder pending tasks; others keep their relative positions. */
  async reorder(ids: string[]): Promise<void> {
    const hidden = await readHidden(this.stores);
    await this.stores.queue.update((q) => {
      // Pending tasks the page didn't list (those on a hidden repo) keep their places.
      const listed = new Set(ids);
      const rest = q.tasks.filter((t) => t.status === "pending" && !listed.has(t.id) && !hiddenRepoOf(t, hidden)).map((t) => t.id);
      q.tasks = reorderWithin(q.tasks, [...ids, ...rest], (t) => t.id, (t) => t.status === "pending");
    });
    await this.publish();
    void this.tick();
  }

  async cancel(id: string): Promise<void> {
    const task = await this.getTask(id);
    if (task.status === "running") {
      const run = this.live.get(id);
      if (!run) throw conflict("Task is marked running but no process is attached. Try again in a moment.");
      run.cancelRequested = true;
      await run.handle.cancel();
      return; // finishRun handles the rest
    }
    if (task.status !== "pending") throw conflict(`Only pending or running tasks can be cancelled (this one is ${task.status}).`);

    if (task.historyEnding) {
      // A reply sent from History that hasn't run: the task goes back to History, ended as it was.
      await this.removeTask(id);
      this.log({
        taskId: id,
        repo: task.repo,
        account: null,
        event: task.historyEnding,
        detail: "Reply from History cancelled; back in History.",
        data: task.session ? { session: task.session } : undefined,
      });
      this.deps.broadcaster.taskStatus(id, "failed", "Cancelled");
    } else if (task.pendingReply !== null && task.session) {
      // Cancelling a queued reply: back to review, work kept, in the mode that work was done in.
      const mode = lastRunMode(await this.stores.activity.forTask(id)) ?? task.mode;
      await this.updateTask(id, (t) => {
        t.status = "needs-review";
        t.pendingReply = null;
        t.replies = t.replies.slice(0, -1);
        t.mode = mode;
      });
      this.log({ taskId: id, repo: task.repo, account: null, event: "cancelled", detail: "Queued reply cancelled.", data: { mode } });
    } else {
      await this.removeTask(id);
      this.log({ taskId: id, repo: task.repo, account: null, event: "cancelled", detail: "Cancelled before it ran." });
      this.deps.broadcaster.taskStatus(id, "failed", "Cancelled");
    }
    await this.publish();
    void this.tick();
  }

  /** Run the original message again in a new session. The repo is left as it is. */
  async retry(id: string): Promise<void> {
    // Checked inside the update, so two quick clicks can't both pass.
    const task = await this.updateTask(id, (t) => {
      refuseIfPinned(t);
      if (t.status !== "interrupted" && t.status !== "needs-review") {
        throw conflict(`Only interrupted or needs-review tasks can be retried (this one is ${t.status}).`);
      }
      t.status = "pending";
      t.session = null;
      t.pendingReply = null;
      t.replies = [];
      t.currentAccount = null;
    });
    this.buffers.delete(id);
    this.pausedRuns.delete(id);
    this.log({ taskId: id, repo: task.repo, account: null, event: "queued", detail: "Retry: running the task again in a new session." });
    await this.publish();
    void this.tick();
  }

  async reply(
    id: string,
    message: string,
    attachmentIds: string[] = [],
    promptIdsIn: string[] = [],
    mode?: TaskMode,
    skillsIn: string[] = [],
  ): Promise<void> {
    if (!message.trim() && attachmentIds.length === 0) throw badRequest("The reply is empty. Type a message or attach a file.");
    const attachments = await this.deps.attachments.resolve(attachmentIds);
    const promptIds = await this.deps.prompts.validate(promptIdsIn);
    const skills = skillRefs(message, skillsIn);
    const queued = (await this.stores.queue.read()).tasks.find((t) => t.id === id);
    if (!queued) {
      await this.replyFromHistory(id, message, attachments, promptIds, mode, skills);
      return;
    }
    replyKind(queued);
    // Checked again inside the update: a second quick reply finds the first one queued and is refused
    // instead of overwriting it.
    let kind: "now" | "waits" = "now";
    let reply: TaskReply | undefined;
    const task = await this.updateTask(id, (t) => {
      kind = replyKind(t);
      // A mode picked with the reply becomes the task's mode, so a planned task can go on in Auto.
      const replyMode = mode ? (t.repo === NO_REPO ? "ask" : mode) : undefined;
      reply = { at: this.stamp(), message, attachments, promptIds, ...(replyMode ? { mode: replyMode } : {}), ...(skills.length ? { skills } : {}) };
      if (kind === "waits") t.waitingReply = reply;
      else sendReply(t, reply);
    });
    if (kind === "now" && reply) this.logReply(task, reply);
    await this.publish();
    void this.tick();
  }

  /** A reply's entry in the task's activity, written when it is queued to be sent. */
  private logReply(task: Task, reply: TaskReply): void {
    const { message, attachments, promptIds, skills } = reply;
    this.log({ taskId: task.id, repo: task.repo, account: null, event: "reply", detail: preview(message, 200), data: { message, attachments, promptIds, mode: task.mode, ...(skills?.length ? { skills } : {}) } });
  }

  /** Drop the task's queued reply: a waiting one goes and nothing else changes; a queued one is cancelled. */
  async cancelReply(id: string): Promise<void> {
    const task = await this.getTask(id);
    if (task.waitingReply) {
      await this.updateTask(id, (t) => {
        delete t.waitingReply;
      });
      await this.publish();
      return;
    }
    if (task.status === "pending" && task.pendingReply !== null && task.session) {
      await this.cancel(id);
      return;
    }
    throw conflict("This task has no queued reply.");
  }

  /**
   * A reply to an ended task (History): the task goes back on the queue, rebuilt from its activity log,
   * and resumes the session its last run recorded. A task whose session wasn't recorded (it ended
   * before sessions were logged, or never got one) starts a new session with the reply as its message,
   * so it gets the base and repo prompts like any first run.
   */
  private async replyFromHistory(
    id: string,
    message: string,
    attachments: Task["attachments"],
    promptIds: string[],
    mode: TaskMode | undefined,
    skills: string[],
  ): Promise<void> {
    const { task, entries, repo, session, override, ending } = await this.rebuildFromHistory(id);
    task.historyEnding = ending;
    const withSkills = skills.length ? { skills } : {};
    if (mode) task.mode = task.repo === NO_REPO ? "ask" : mode;
    const stamp = task.updatedAt;
    if (session) {
      // Resumes the session with only the reply, like a reply in the queue.
      task.session = session;
      task.replies = [{ at: stamp, message, attachments, promptIds, ...(mode ? { mode: task.mode } : {}), ...withSkills }];
      task.pendingReply = message;
    } else {
      // Nothing to resume: a first run of the reply, with its own files and saved prompts.
      task.message = message;
      task.attachments = attachments;
      task.promptIds = promptIds;
      if (skills.length) task.skills = skills;
      else delete task.skills;
    }
    if (!override && repo.accountChain.length === 0) {
      throw badRequest(`"${repo.id}" has no accounts in its chain. Add some on the Repos page.`);
    }
    await this.stores.queue.update((q) => {
      if (q.tasks.some((t) => t.id === id)) throw conflict("This task is already back in the queue.");
      q.tasks.push(task);
    });
    // The view keeps the earlier runs' output above the reply's.
    if (session) this.buffers.set(id, { ...newBuffer(), events: eventsFromActivity(entries) });
    this.log({
      taskId: id,
      repo: repo.id,
      account: null,
      event: session ? "reply" : "queued",
      detail: session ? preview(message, 200) : `Reply from History, in a new session: ${preview(message, 200)}`,
      data: { message, attachments, promptIds, mode: task.mode, fromHistory: true, ...withSkills },
    });
    await this.publish();
    void this.tick();
  }

  /**
   * "Back to queue" on an ended task (History): the same task goes back on the queue, rebuilt from its
   * activity log, with the status it had before it ended. It only runs again when it had never run
   * (it was still waiting when it was cancelled or discarded); otherwise it waits for you as it did.
   */
  async restore(id: string): Promise<void> {
    const { task, entries, repo, session, override } = await this.rebuildFromHistory(id);
    const status = statusBeforeEnd(entries);
    task.status = status;
    let missingFiles = 0;
    if (session) task.session = session;
    if (status === "pending") {
      // A first run: its files, if they're still around.
      const queuedAttachments = Task.shape.attachments.safeParse(entries.find((e) => e.event === "queued")?.data?.attachments);
      const ids = queuedAttachments.success ? queuedAttachments.data.map((a) => a.id) : [];
      // Each file on its own: one that's gone (released when the task left the queue) doesn't drop the rest.
      const found = await Promise.all(ids.map((a) => this.deps.attachments.resolve([a]).then(([x]) => x, () => undefined)));
      task.attachments = found.filter((a): a is Task["attachments"][number] => a !== undefined);
      missingFiles = ids.length - task.attachments.length;
      if (!task.message.trim() && task.attachments.length === 0 && task.promptIds.length === 0) {
        throw conflict(
          ids.length
            ? "This task's attached files are no longer on this computer and it has no message, so there is nothing to run."
            : "This task has no message, so there is nothing to run.",
        );
      }
      task.session = null;
      if (!override && repo.accountChain.length === 0) {
        throw badRequest(`"${repo.id}" has no accounts in its chain. Add some on the Repos page.`);
      }
    }
    await this.stores.queue.update((q) => {
      if (q.tasks.some((t) => t.id === id)) throw conflict("This task is already back in the queue.");
      q.tasks.push(task);
    });
    this.buffers.set(id, { ...newBuffer(), events: eventsFromActivity(entries) });
    const what = { pending: "waiting to run", "needs-review": "waiting for review", interrupted: "interrupted" }[status];
    this.log({
      taskId: id,
      repo: repo.id,
      account: null,
      event: "restored",
      detail: `Back to queue from History, ${what}.${
        missingFiles ? ` ${missingFiles === 1 ? "1 attached file is" : `${missingFiles} attached files are`} no longer on this computer, so it runs without ${missingFiles === 1 ? "it" : "them"}.` : ""
      }`,
      data: { status, fromHistory: true, ...(missingFiles ? { missingAttachments: missingFiles } : {}) },
    });
    await this.publish();
    if (status === "pending") void this.tick();
  }

  /** An ended task rebuilt from its activity log, ready to go back on the queue (not yet saved). */
  private async rebuildFromHistory(id: string) {
    const entries = await this.stores.activity.forTask(id);
    const summary = this.stores.activity.taskSummaries().find((s) => s.taskId === id);
    if (entries.length === 0 || !summary?.terminal) throw notFound(`Task "${id}" is not in the queue or History.`);
    const queuedData = entries.find((e) => e.event === "queued" && e.data?.title !== undefined)?.data ?? {};
    const repo = summary.terminal.repo === NO_REPO ? noRepo() : await this.deps.repos.get(String(summary.terminal.repo));
    if (hiddenRepoOf({ repo: repo.id, extraRepos: [] }, await readHidden(this.stores))) throw notFound(`No repo "${repo.id}".`);
    const session = [...entries].reverse().map((e) => TaskSession.safeParse(e.data?.session)).find((r) => r.success)?.data ?? null;
    const started = entries.find((e) => e.event === "started" && typeof e.data?.commit === "string" && typeof e.data?.ref === "string");
    const accounts = new Set((await this.deps.accounts.listRaw()).filter((a) => !a.hidden).map((a) => a.id));
    const repoIds = new Set((await this.deps.repos.list()).map((r) => r.id));
    const stamp = this.stamp();
    const field = <T>(schema: { safeParse: (v: unknown) => { success: boolean; data?: T } }, value: unknown, fallback: T): T => {
      const parsed = schema.safeParse(value);
      return parsed.success ? (parsed.data as T) : fallback;
    };
    const base = Task.parse({
      id,
      title: String(queuedData.title ?? id),
      repo: repo.id,
      status: "pending",
      message: String(queuedData.message ?? ""),
      createdAt: summary.firstAt,
      updatedAt: stamp,
    });
    const extraRepos = field(Task.shape.extraRepos, queuedData.extraRepos, []).filter((x) => repoIds.has(x.repo) && x.repo !== repo.id);
    const override = typeof queuedData.accountOverride === "string" && accounts.has(queuedData.accountOverride) ? queuedData.accountOverride : null;
    const task: Task = {
      ...base,
      extraRepos,
      promptIds: field(Task.shape.promptIds, queuedData.promptIds, []),
      repoPromptIds: field(Task.shape.repoPromptIds, queuedData.repoPromptIds, null),
      accountOverride: override,
      model: field(Task.shape.model, queuedData.model, null),
      effort: field(Task.shape.effort, queuedData.effort, null),
      mode: repo.id === NO_REPO ? "ask" : (lastRunMode(entries) ?? "auto"),
      ...(Array.isArray(queuedData.skills) && queuedData.skills.length ? { skills: field(Task.shape.skills, queuedData.skills, undefined) } : {}),
      checkout: started ? { ref: String(started.data?.ref), commit: String(started.data?.commit) } : null,
      source: field(TaskSource.nullable(), queuedData.source ?? null, null),
    };
    return { task, entries, repo, session, override, ending: ActivityEvent.safeParse(summary.terminal.event).data ?? "marked-finished" };
  }

  // ── review actions ───────────────────────────────────────────────────────

  /** What one of the task's runs changed (`run`, or the latest that changed something); for a task without recorded runs, what changed since it started. */
  async diff(id: string, run?: number): Promise<DiffResponse> {
    const task = (await this.stores.queue.read()).tasks.find((t) => t.id === id) ?? (await this.endedTaskCheckout(id));
    if (task.repo === NO_REPO) throw conflict("This task has no repository, so there is nothing to diff.");
    const repo = await this.deps.repos.get(task.repo);
    const { runs } = await this.stores.taskDiffs(id).read();
    const index = run ?? defaultRun(runs);
    const picked = runs[index];
    if (picked) {
      return {
        runs: runs.map((r) => ({ at: r.at, prompt: r.prompt, text: r.text, empty: !r.patch.trim() })),
        run: index,
        patch: picked.patch,
        ref: picked.ref,
        from: picked.startedOn?.commit ?? "",
        startedOn: picked.startedOn,
        repoPath: repo.path,
        ...(picked.truncated ? { truncated: true } : {}),
      };
    }
    if (run !== undefined) throw notFound("That run has no recorded changes.");
    if (task.checkout) {
      const changes = await this.deps.git.changesSince(repo, task.checkout);
      return { ...changes, startedOn: task.checkout, repoPath: repo.path };
    }
    if (task.branch) {
      // A task from an older version that still has its ai/ branch: shown, never touched.
      const { patch, truncated } = await this.deps.git.legacyDiff(repo, task.branch);
      return { patch, ...(truncated ? { truncated } : {}), ref: task.branch.name, from: task.branch.baseCommit, startedOn: null, repoPath: repo.path };
    }
    throw conflict("This task hasn't run yet.");
  }

  /** An ended task (History): where its checkout was when it first ran, from its activity log. */
  private async endedTaskCheckout(id: string): Promise<Pick<Task, "repo" | "checkout" | "branch">> {
    const entries = await this.stores.activity.forTask(id);
    if (entries.length === 0) throw notFound(`Task "${id}" is not in the queue or History.`);
    const started = entries.find((e) => e.event === "started" && typeof e.data?.commit === "string" && typeof e.data?.ref === "string");
    if (!started) throw conflict("This task never ran, so there is nothing to diff.");
    return { repo: started.repo, checkout: { ref: String(started.data?.ref), commit: String(started.data?.commit) }, branch: null };
  }

  /** Pin a task waiting for review (listed first, locked until unpinned), or unpin a task in any state. */
  async setPinned(id: string, pinned: boolean): Promise<void> {
    await this.updateTask(id, (t) => {
      if (!pinned) {
        delete t.pinned; // absent = not pinned, so an unpinned task looks as it did before
        return;
      }
      if (t.status !== "needs-review") throw conflict("Only a task waiting for review can be pinned.");
      t.pinned = true;
    });
    await this.publish();
  }

  /** Keep a draft for later in its repo's backlog (off the Queue page), or put it back with the drafts. */
  async setBacklog(id: string, backlog: boolean): Promise<void> {
    await this.updateTask(id, (t) => {
      if (!backlog) {
        delete t.backlog; // absent = on the queue, so a draft moved back looks as it did before
        return;
      }
      if (t.status !== "draft") throw conflict("Only a draft can be added to the backlog.");
      if (t.repo === NO_REPO) throw conflict("A draft with no repository has no backlog to go to.");
      t.backlog = true;
    });
    await this.publish();
  }

  /** You're done with it: off the queue, into History as done. Nothing in the repo is touched. */
  async markFinished(id: string): Promise<void> {
    let task: Task | undefined;
    await this.stores.queue.update((q) => {
      task = q.tasks.find((t) => t.id === id);
      if (!task) throw notFound(`Task "${id}" is not in the queue.`);
      refuseIfPinned(task);
      if (task.status !== "needs-review" && task.status !== "interrupted") {
        throw conflict(`This task is ${task.status}; only a task waiting for review or interrupted can be marked finished.`);
      }
      q.tasks = q.tasks.filter((t) => t.id !== id);
    });
    this.buffers.delete(id);
    this.pausedRuns.delete(id);
    this.waitingNotes.delete(id);
    if (!task) return;
    this.log({
      taskId: id,
      repo: task.repo,
      account: task.currentAccount,
      event: "marked-finished",
      detail: "Marked finished.",
      data: task.session ? { session: task.session } : undefined,
    });
    void this.releaseAttachments(task);
    this.deps.broadcaster.taskStatus(id, "done", "Marked finished");
    await this.publish();
    const finished = task;
    void this.taskFinished(finished).catch(console.error);
  }

  /** Remove a task from the queue in any state. A running task is stopped first. The repo is left as it is. */
  async discard(id: string): Promise<void> {
    let task = await this.getTask(id);
    refuseIfPinned(task);
    if (task.status === "draft") {
      // Never queued or logged: it just goes.
      await this.removeTask(id);
      await this.publish();
      return;
    }
    const wasRunning = task.status === "running";
    if (wasRunning) task = await this.stopForDiscard(id);
    await this.removeTask(id);
    // A run that attached while the task was being removed: stop it (finishRun finds no task and lets it go).
    const late = this.live.get(id);
    if (late) {
      late.cancelRequested = true;
      await late.handle.cancel().catch(() => {});
    }
    this.log({
      taskId: id,
      repo: task.repo,
      account: task.currentAccount,
      event: "discarded",
      detail: wasRunning ? "Stopped and discarded. The repo was left as it is." : "Discarded. The repo was left as it is.",
      data: task.session ? { session: task.session } : undefined,
    });
    this.deps.broadcaster.taskStatus(id, "done", "Discarded");
    await this.publish();
    void this.tick();
  }

  /**
   * Take a task back to the composer (a message sent before it was finished): it leaves the queue like a
   * discarded one (stopped first if it runs; the repo is left as it is, its record stays in History) and a
   * draft with the same message, repos, prompts, files and picks takes its place, to be edited and queued
   * again. A task with replies can't: its first message is no longer what the session is about.
   */
  async editAsDraft(id: string): Promise<TaskView> {
    let task = await this.getTask(id);
    refuseIfPinned(task);
    if (task.status === "draft") return { ...task, waitingNote: null };
    if (task.replies.length > 0 || task.pendingReply !== null || task.waitingReply) {
      throw conflict("This task already has replies. Reply to it instead, or discard it.");
    }
    const wasRunning = task.status === "running";
    if (wasRunning) task = await this.stopForDiscard(id);
    let draft: Task | undefined;
    await this.stores.queue.update((q) => {
      const at = q.tasks.findIndex((t) => t.id === id);
      const old = q.tasks[at];
      if (!old) throw notFound(`Task "${id}" is not in the queue.`);
      if (old.status === "running") throw conflict("The task is still stopping. Try again in a moment.");
      refuseIfPinned(old);
      const slug = old.id.replace(/^task_\d+_/, "") || "task";
      const stamp = this.stamp();
      draft = {
        id: `task_${String(q.nextTaskNumber).padStart(4, "0")}_${slug}`,
        title: old.title,
        repo: old.repo,
        extraRepos: old.extraRepos,
        status: "draft",
        message: old.message,
        attachments: old.attachments,
        promptIds: old.promptIds,
        repoPromptIds: old.repoPromptIds,
        accountOverride: old.accountOverride,
        model: old.model,
        effort: old.effort,
        mode: old.mode,
        ...(old.skills?.length ? { skills: old.skills } : {}),
        currentAccount: null,
        checkout: null,
        branch: null,
        session: null,
        replies: [],
        pendingReply: null,
        fallbacks: 0,
        resumeOnStart: false,
        source: old.source,
        createdAt: stamp,
        updatedAt: stamp,
      };
      q.nextTaskNumber += 1;
      // The draft keeps the task's place; its files move with it (so they aren't released).
      q.tasks.splice(at, 1, draft);
    });
    this.buffers.delete(id);
    this.pausedRuns.delete(id);
    this.waitingNotes.delete(id);
    const late = this.live.get(id);
    if (late) {
      late.cancelRequested = true;
      await late.handle.cancel().catch(() => {});
    }
    const created = draft as Task;
    this.log({
      taskId: id,
      repo: task.repo,
      account: task.currentAccount,
      event: "discarded",
      detail: `${wasRunning ? "Stopped and taken" : "Taken"} back to the composer to edit (draft ${created.id}). The repo was left as it is.`,
      data: task.session ? { session: task.session } : undefined,
    });
    this.deps.broadcaster.taskStatus(id, "done", "Taken back to edit");
    await this.publish();
    void this.tick();
    return { ...created, waitingNote: null };
  }

  /**
   * Stop a running task and wait for its run to wind down (finishRun marks it interrupted).
   * Covers a task that is still starting: waits for its process to attach, then stops it.
   */
  private async stopForDiscard(id: string): Promise<Task> {
    const deadline = Date.now() + 15_000;
    let cancelled = false;
    for (;;) {
      const run = this.live.get(id);
      if (run && !cancelled) {
        cancelled = true;
        run.cancelRequested = true;
        await run.handle.cancel();
      }
      const task = await this.getTask(id);
      if (task.status !== "running") return task;
      if (Date.now() > deadline) return task; // stale "running" with no process: discard anyway
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  // ── history ──────────────────────────────────────────────────────────────

  /** Every ended task, newest first, rebuilt only when the activity log's `historyVersion` moves. */
  private historyCache: { version: number; items: HistoryItem[] } | null = null;

  async history(): Promise<HistoryItem[]> {
    await this.stores.activity.refresh(); // what the other computer of a shared data folder logged meanwhile
    const inQueue = new Set((await this.stores.queue.read()).tasks.map((t) => t.id));
    const hidden = await readHidden(this.stores);
    if (hidden.repos.size > 0) await this.stores.activity.completeSummaries();
    const onHidden = tasksOnHiddenExtraRepos(this.stores.activity.taskSummaries(), (await this.stores.queue.read()).tasks, hidden);
    const items = shownHistory(this.endedTasks(), hidden, onHidden);
    return inQueue.size === 0 ? [...items] : items.filter((item) => !inQueue.has(item.taskId));
  }

  private endedTasks(): HistoryItem[] {
    const activity = this.stores.activity;
    if (this.historyCache?.version === activity.historyVersion) return this.historyCache.items;
    const outcomes: Record<string, HistoryItem["outcome"]> = {
      kept: "done",
      pushed: "done",
      "marked-finished": "done",
      discarded: "discarded",
      failed: "failed",
      cancelled: "cancelled",
    };
    // From the activity log's in-memory summaries: no re-reading every activity file per page.
    const items: HistoryItem[] = [];
    for (const s of activity.taskSummaries()) {
      // Chats from the old Ask page aren't tasks (they never log an ending, but older or hand-made entries might).
      if (!s.terminal || s.taskId.startsWith("ask_")) continue;
      items.push({
        taskId: s.taskId,
        title: String(s.queued?.title ?? s.taskId),
        repo: s.terminal.repo,
        message: String(s.queued?.message ?? ""),
        outcome: outcomes[s.terminal.event] as HistoryItem["outcome"],
        lastAccount: s.lastAccount,
        branch: ((s.started?.ref ?? s.started?.branch) as string | undefined) ?? null,
        queuedAt: s.firstAt,
        endedAt: s.terminal.at,
      });
    }
    items.sort((a, b) => (a.endedAt < b.endedAt ? 1 : -1));
    this.historyCache = { version: activity.historyVersion, items };
    return items;
  }

  /** A page of History (newest first); `repoIds` keeps those repos' tasks (none = every repo) and `search` keeps the items whose title, message, repo (id or name), account, branch or id match it. */
  async historyPage(offset: number, limit: number, search = "", repoIds: readonly string[] = []): Promise<HistoryPage> {
    let all = await this.history();
    const counts = new Map<string, number>();
    for (const h of all) counts.set(h.repo, (counts.get(h.repo) ?? 0) + 1);
    const repos = [...counts].map(([id, count]) => ({ id, count }));
    if (repoIds.length > 0) all = all.filter((h) => repoIds.includes(h.repo));
    if (search.trim()) {
      const names = new Map((await this.deps.repos.list()).map((r) => [r.id, r.name]));
      names.set(NO_REPO, NO_REPO_NAME);
      all = all.filter((h) =>
        matchesSearch(search, [h.title, h.message, h.repo, names.get(h.repo), h.lastAccount, h.branch, h.taskId, h.outcome]),
      );
    }
    const items = all.slice(offset, offset + limit);
    const next = offset + items.length;
    return { items, total: all.length, nextOffset: items.length > 0 && next < all.length ? next : null, repos };
  }

  // ── scheduler ────────────────────────────────────────────────────────────

  async tick(): Promise<void> {
    if (this.stopping) return;
    if (this.ticking) {
      this.tickAgain = true;
      return;
    }
    this.ticking = true;
    try {
      do {
        this.tickAgain = false;
        await this.schedule();
      } while (this.tickAgain);
      this.failedPasses = 0;
    } catch (error) {
      console.error(`[queue] scheduler error: ${(error as Error).stack ?? error}`);
      await this.retryAfterError();
    } finally {
      this.ticking = false;
    }
  }

  /**
   * A pass that threw (say queue.json briefly locked by a sync client on Windows) may have left pending
   * tasks unstarted, and nothing else would look at them again: try again with backoff while any are pending.
   */
  private async retryAfterError(): Promise<void> {
    if (this.stopping) return;
    // Unreadable queue: assume tasks are waiting. Read fine and nothing pending: no retry needed.
    const tasks = await this.stores.queue.read().then((q) => q.tasks, () => null);
    if (this.stopping) return;
    if (tasks && !tasks.some((t) => t.status === "pending")) {
      this.failedPasses = 0;
      return;
    }
    const base = this.deps.schedulerRetryMs ?? 5000;
    const delay = Math.min(base * 2 ** this.failedPasses, MAX_SCHEDULER_RETRY_MS);
    this.failedPasses += 1;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), delay);
    this.timer.unref?.();
  }

  private async schedule(): Promise<void> {
    await this.deps.accounts.expireLimits();
    const settings = await this.stores.settings.read();
    const { tasks } = await this.stores.queue.read();
    const accounts = await this.deps.accounts.listRaw();
    const repos = await this.deps.repos.list();
    const hidden = await readHidden(this.stores);
    const now = this.now();

    let running = this.live.size + [...this.starting.keys()].filter((id) => !this.live.has(id)).length;
    const busyRepos = this.busyRepoIds();
    const notes = new Map<string, string>();
    let wakeAt: number | null = null;

    // Paused by you: nothing starts, and a run still going here (paused elsewhere, or attached since) is stopped.
    const paused = (await this.stores.queue.read()).paused === true;
    if (paused) this.stopRunsForPause();
    this.stopPausedTasks(tasks);

    const locked = this.machineLock();
    for (const task of tasks) {
      if (task.status !== "pending") continue;
      if (paused) {
        notes.set(task.id, PAUSED_NOTE);
        continue;
      }
      if (task.paused) {
        notes.set(task.id, TASK_PAUSED_NOTE);
        continue;
      }
      // Another machine is the active one: nothing new starts here (take over to start the queue again).
      if (locked) {
        notes.set(task.id, locked);
        continue;
      }
      // A hidden repo (Settings → Security): its tasks wait until it is shown again.
      const hiddenRepo = hiddenRepoOf(task, hidden);
      if (hiddenRepo) {
        notes.set(task.id, `Waiting until ${hiddenRepo} is shown again (Settings → Security).`);
        continue;
      }
      if (running >= settings.maxParallelTasks) {
        notes.set(task.id, `Waiting for a free slot (${running} of ${settings.maxParallelTasks} running).`);
        continue;
      }
      // Two agents in one checkout would trip over each other: a repo is in one running task at a time.
      const taskRepos = [task.repo, ...task.extraRepos.map((x) => x.repo)];
      const busy = taskRepos.find((id) => busyRepos.has(id));
      if (busy) {
        notes.set(task.id, busy === task.repo ? "Waiting for the other task on this repo to finish." : `Waiting for the other task on ${busy} to finish.`);
        continue;
      }
      const missingExtra = await this.unavailableExtra(task, repos);
      if (missingExtra) {
        notes.set(task.id, missingExtra);
        continue;
      }
      const repo = task.repo === NO_REPO ? noRepo() : repos.find((r) => r.id === task.repo);
      if (!repo) {
        notes.set(task.id, `Repo "${task.repo}" is no longer registered.`);
        continue;
      }
      // A repo that can't be reached right now (SSH host down, folder gone): wait, it's re-checked.
      const availability = this.deps.repos.availabilityOf(repo.id);
      if (availability?.state === "unreachable") {
        notes.set(task.id, `Unable to load ${repo.name} at this time (${availability.message ?? "unreachable"}). Retrying automatically.`);
        continue;
      }
      if (repo.needsPath || availability?.state === "path-missing") {
        notes.set(task.id, pathMissingNote(repo));
        continue;
      }
      // A pull, rebase… clicked in the commit graph: the task starts once it's done (RepoActions calls tick).
      // Nothing awaits between this check and startRun holding the repos, so a click can't slip in.
      const acting = taskRepos.find((id) => this.repoActionInFlight(id));
      if (acting) {
        notes.set(task.id, acting === task.repo ? "Waiting for a git action on this repo to finish." : `Waiting for a git action on ${acting} to finish.`);
        continue;
      }
      const taskBlock = this.activeBlock(`task:${task.id}`, now);
      if (taskBlock) {
        notes.set(task.id, `Couldn't start: ${taskBlock.message} Trying again at ${shortTime(new Date(taskBlock.until).toISOString(), now)}.`);
        if (wakeAt === null || taskBlock.until < wakeAt) wakeAt = taskBlock.until;
        continue;
      }
      const isReply = task.pendingReply !== null && task.session !== null;
      // Hidden accounts are skipped, as if they weren't in the chain.
      const candidates = [task.accountOverride, ...repo.accountChain].filter((a): a is string => !!a && !hidden.accounts.has(a));
      // An account whose CLI just failed to start is skipped until it's tried again.
      const unstartable = candidates.flatMap((id) => {
        const block = this.activeBlock(`account:${id}`, now);
        return block ? [{ id, ...block }] : [];
      });
      const pick = pickAccount({
        candidates,
        accounts,
        now,
        provider: isReply ? task.session?.provider : undefined,
        host: repo.host ?? null,
        exclude: new Set(unstartable.map((b) => b.id)),
      });
      if (pick.kind === "wait") {
        const first = unstartable.sort((a, b) => a.until - b.until)[0];
        if (first) {
          notes.set(task.id, `Can't start ${first.id}'s CLI: ${first.message} Trying again at ${shortTime(new Date(first.until).toISOString(), now)}.`);
          if (wakeAt === null || first.until < wakeAt) wakeAt = first.until;
        } else {
          notes.set(task.id, pick.until ? `${pick.reason} Next one frees up at ${shortTime(pick.until, now)}.` : pick.reason);
        }
        if (pick.until) {
          const at = new Date(pick.until).getTime();
          if (wakeAt === null || at < wakeAt) wakeAt = at;
        }
        continue;
      }
      // Being deleted (logout + folder removal in progress): nothing awaits between this and startRun.
      const usedAccounts = this.accountsFor(task, pick.account, isReply);
      if (usedAccounts.some((id) => this.deps.accounts.isRemoving(id))) {
        notes.set(task.id, "Waiting for an account being deleted.");
        continue;
      }
      // Quitting, or locked while this pass awaited something: stop here (nothing awaits between this and startRun).
      // A pause meanwhile is caught by startRun before the CLI spawns.
      if (this.stopping) break;
      if (this.machineLock()) {
        this.tickAgain = true;
        break;
      }
      running += 1;
      for (const id of taskRepos) busyRepos.add(id);
      await this.startRun(task, repo, pick.account, isReply, taskRepos, usedAccounts);
    }

    const changed =
      notes.size !== this.waitingNotes.size || [...notes].some(([id, note]) => this.waitingNotes.get(id) !== note);
    this.waitingNotes = notes;
    if (changed) await this.publish();

    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (wakeAt !== null) {
      const delay = Math.min(Math.max(wakeAt - now.getTime() + 1000, 1000), MAX_TIMER_MS);
      this.timer = setTimeout(() => void this.tick(), delay);
      this.timer.unref?.();
    }
  }

  /** A start block still in force at `now` (an expired one is kept for its strike count). */
  private activeBlock(key: string, now: Date): { until: number; message: string } | null {
    const block = this.startBlocks.get(key);
    return block && block.until > now.getTime() ? block : null;
  }

  /** Skip `key` for a while: 1 min, doubling with each strike in a row, at most 5 min. */
  private block(key: string, message: string): void {
    const strikes = (this.startBlocks.get(key)?.strikes ?? 0) + 1;
    const delay = Math.min(60_000 * 2 ** (strikes - 1), 5 * 60_000);
    this.startBlocks.set(key, { until: this.now().getTime() + delay, message: punctuated(message), strikes });
  }

  /** An other repo that is gone or can't be reached right now (its state is never checked or changed). */
  private async unavailableExtra(task: Task, repos: Repo[]): Promise<string | null> {
    for (const { repo: id } of task.extraRepos) {
      const repo = repos.find((r) => r.id === id);
      if (!repo) return `Repo "${id}" is no longer registered.`;
      const availability = this.deps.repos.availabilityOf(repo.id);
      if (availability?.state === "unreachable") {
        return `Unable to load ${repo.name} at this time (${availability.message ?? "unreachable"}). Retrying automatically.`;
      }
      if (repo.needsPath || availability?.state === "path-missing") return pathMissingNote(repo);
    }
    return null;
  }

  // ── running ──────────────────────────────────────────────────────────────

  /** The account a run uses, plus (for a reply) the one its session was recorded on. */
  private accountsFor(task: Task, account: Account, isReply: boolean): string[] {
    const from = isReply ? task.session?.account : undefined;
    return from && from !== account.id ? [account.id, from] : [account.id];
  }

  private async startRun(
    task: Task,
    repo: Repo,
    account: Account,
    isReply: boolean,
    taskRepos: string[],
    usedAccounts: string[],
  ): Promise<void> {
    // Held before the first await: a graph action clicked (or an account deleted) while the task starts is refused.
    this.starting.set(task.id, taskRepos);
    this.heldAccounts.set(task.id, usedAccounts);
    this.runsChanged();
    const launching = this.launch(task, repo, account, isReply);
    this.launches.add(launching);
    try {
      await launching;
    } finally {
      this.launches.delete(launching);
      this.starting.delete(task.id);
      if (!this.live.has(task.id)) this.runsChanged(); // never spawned
      // Never spawned: free its accounts (unless a newer run of the task, e.g. a fallback, holds them now).
      if (!this.live.has(task.id) && this.heldAccounts.get(task.id) === usedAccounts) this.heldAccounts.delete(task.id);
    }
  }

  private async launch(snapshot: Task, repo: Repo, account: Account, isReply: boolean): Promise<void> {
    const settings = await this.stores.settings.read();
    let task = snapshot;

    const repoList = await this.deps.repos.list();
    const extras = task.extraRepos.flatMap((x) => {
      const r = repoList.find((e) => e.id === x.repo);
      return r ? [{ repo: r, promptIds: x.promptIds }] : [];
    });
    const heldRepos = [repo.id, ...extras.map((x) => x.repo.id)];
    // Set once the CLI runs and its end is watched: finishRun records it, never the catch below.
    let launched = false;
    let before: RunStart | null = null;
    try {
      // The pass read the queue once and earlier starts awaited: the task may have changed since (a queued
      // reply cancelled, or cancelled and replaced by another). Only the task as it is now is started.
      let fresh: Task | null = null;
      await this.stores.queue.update((q) => {
        const t = q.tasks.find((x) => x.id === snapshot.id);
        if (!t || !stillAsScheduled(t, snapshot)) return;
        t.status = "running";
        delete t.historyEnding; // it ran: cancelling a later reply keeps it in the queue
        t.currentAccount = account.id;
        t.runningOn = this.stores.platform.here;
        t.updatedAt = this.stamp();
        fresh = structuredClone(t);
      });
      if (!fresh) {
        void this.tick(); // its repos are free again; the task (if still queued) is looked at afresh
        return;
      }
      task = fresh;
      // A reply, or a run stopped by a paused queue, adds to the output shown so far.
      const keepOutput = isReply || this.pausedRuns.delete(task.id);
      const buffer: OutputBuffer = keepOutput ? (this.buffers.get(task.id) ?? newBuffer()) : newBuffer();
      this.buffers.set(task.id, buffer);
      // Where the checkout is (read only, never switched): the diff shows what changed since the first run.
      const bare = repo.id === NO_REPO;
      const where = bare ? null : await this.deps.git.where(repo).catch(() => null);
      if (!task.checkout && where) {
        await this.updateTask(task.id, (t) => {
          t.checkout = where;
        });
      }

      // The prompts' current text, read now (like the base prompts). A reply's session already has the
      // repo prompts: they're still read for their attached files, which stay readable.
      const boundIds = isReply ? (task.replies.at(-1)?.promptIds ?? []) : task.promptIds;
      const repoPrompts: ResolvedRepoPrompts[] = [];
      if (!bare) {
        const repoPromptList = await this.deps.repos.prompts(repo.id);
        repoPrompts.push({ repo: repo.id, ...(await repoPromptList.resolve(task.repoPromptIds ?? (await repoPromptList.defaultIds()))) });
      }
      for (const x of extras) {
        repoPrompts.push({ repo: x.repo.id, ...(await (await this.deps.repos.prompts(x.repo.id)).resolve(x.promptIds)) });
      }
      const inputs: RunInputs = {
        task,
        isReply,
        extras,
        globalBase: isReply ? "" : await this.deps.assembler.globalBase(),
        bound: await this.deps.prompts.resolve(boundIds),
        repoPrompts,
        earlierBound: isReply
          ? (await this.deps.prompts.resolve([task.promptIds, ...task.replies.map((r) => r.promptIds)].flat())).prompts
          : [],
      };
      // Attached files: on this Mac they're read in place; for a remote repo they're copied to the server.
      const located = await this.deps.attachments.locate(repo.host ?? null, runFiles(inputs).allFiles);
      const plan = planRun(inputs, located);
      for (const detail of plan.warnings) {
        this.log({ taskId: task.id, repo: repo.id, account: account.id, event: "warning", detail });
      }
      const { assembled, repoSent } = plan;
      const { bound } = inputs;

      let resume: { sessionId: string; fromConfigDir: string | null } | null = null;
      if (isReply && task.session) {
        const from = (await this.deps.accounts.listRaw()).find((a) => a.id === task.session?.account);
        resume = {
          sessionId: task.session.sessionId,
          fromConfigDir: from ? this.deps.accounts.configDirOf(from) : this.deps.accounts.configDirOf(account),
        };
      }

      this.log({
        taskId: task.id,
        repo: repo.id,
        account: account.id,
        event: "started",
        detail: `Started on ${account.id} (${account.provider})${isReply ? ", continuing the session with your reply" : ""}`,
        data: {
          prompt: assembled.prompt,
          kind: isReply ? "reply" : "fresh",
          ref: where?.ref ?? null,
          commit: where?.commit ?? null,
          cwd: repo.path,
          extraRepos: extras.map((x) => ({ repo: x.repo.id, path: x.repo.path })),
          layers: assembled.layers,
          boundPrompts: bound.prompts.map((p) => ({ id: p.id, name: p.name })),
          repoPrompts: repoSent.map((p) => ({ repo: p.repo, id: p.id, name: p.name })),
          ...(plan.sent.skills ? { skills: plan.sent.skills } : {}),
        },
      });

      const adapter = this.deps.adapters[account.provider];
      const accountContext = await this.deps.accounts.context(account);
      await this.deps.accounts.clearStaleLocks(account, task.id);
      await adapter.prepare?.(accountContext, settings);
      if (!bare) {
        const reply = isReply ? task.replies.at(-1) : undefined;
        before = await this.changes.start(repo, {
          taskId: task.id,
          prompt: reply ? task.replies.length : 0,
          text: preview(reply?.message ?? task.message, 120),
          at: this.stamp(),
        });
      }
      // Discarded (or otherwise taken off running) while it was starting: don't spawn a run nobody can see.
      const queueNow = await this.stores.queue.read();
      const still = queueNow.tasks.find((t) => t.id === task.id);
      if (still?.status !== "running") {
        void this.tick(); // its repos are free again
        return;
      }
      // The queue was paused while it was being set up: it never ran, so it waits in the queue.
      if (queueNow.paused === true || still.paused) {
        await this.updateTask(task.id, (t) => {
          t.status = "pending";
          t.currentAccount = null;
          delete t.runningOn;
        });
        this.log({ taskId: task.id, repo: repo.id, account: account.id, event: "warning", detail: still.paused ? "Not started: you paused it. It runs when you resume it." : "Not started: the queue was paused. It runs when you resume it." });
        await this.publish();
        void this.tick(); // its repos are free again
        return;
      }
      // The app is quitting: no CLI may start that nothing would watch or stop. It never ran, so it waits in the queue.
      if (this.stopping) {
        await this.updateTask(task.id, (t) => {
          t.status = "pending";
          t.currentAccount = null;
          delete t.runningOn;
        });
        this.log({ taskId: task.id, repo: repo.id, account: account.id, event: "warning", detail: "Not started: the app was quitting. It runs when the app is back." });
        return;
      }
      // The scratch folder a task with no repository runs in (Windows won't start a process in a missing one).
      if (bare) await mkdir(repo.path, { recursive: true });
      const handle = adapter.run(
        {
          ...accountContext,
          prompt: assembled.prompt,
          cwd: repo.path,
          resume,
          addDirs: plan.addDirs,
          gitIdentity: identityOf(repo, settings),
          model: task.model,
          effort: task.effort,
          readOnly: bare || task.mode === "ask",
          plan: !bare && task.mode === "plan",
        },
        settings,
      );
      const run: LiveRun = {
        taskId: task.id,
        repo: repo.id,
        repos: heldRepos,
        account,
        handle,
        isReply,
        cancelRequested: false,
        before,
      };
      this.live.set(task.id, run);
      this.armLongRun(task.id);
      // Watched from the moment it exists: whatever goes wrong below, its end is recorded and its repo
      // stays held until the CLI has really stopped.
      handle.done
        .catch((error): RunResult => ({ outcome: "failed", exitCode: null, message: String(error), stderrTail: "" }))
        .then(async (result) => {
          // While its repo is still held, so nothing else's changes get in.
          if (before) await this.recordChanges(repo, before);
          await this.finishRun(run, result);
        })
        .catch((error) => console.error(`[queue] finishing ${task.id}: ${(error as Error).stack ?? error}`));
      launched = true;

      // Only what the page sees from here on: a failure (a store read, a broadcast) must not end a CLI that runs.
      try {
        // Your side of the conversation, shown in the live output right where this run starts.
        const sent: StreamEvent = { ...plan.sent, at: this.stamp() };
        pushCapped(buffer.events, sent);
        this.deps.broadcaster.taskEvent(task.id, sent);
        buffer.lastOutputAt = Date.now();
        buffer.lastPulseAt = undefined;
        handle.onStream((event) => this.onEvent(run, event, buffer));
        handle.onRaw((raw) => {
          pushRawCapped(buffer, raw);
          this.deps.broadcaster.taskRaw(task.id, raw);
          // Proof of life for the page's timer: the CLI is writing, even when nothing shows.
          const at = Date.now();
          buffer.lastOutputAt = at;
          if (buffer.lastPulseAt === undefined || at - buffer.lastPulseAt >= PULSE_MS) {
            buffer.lastPulseAt = at;
            this.deps.broadcaster.taskPulse(task.id, at);
          }
        });
        if (!(await this.quiet(task))) this.deps.broadcaster.taskStatus(task.id, "running", `Running on ${account.id}`);
        await this.publish();
      } catch (error) {
        console.error(`[queue] after starting ${task.id}: ${(error as Error).stack ?? error}`);
      }
    } catch (error) {
      if (launched) {
        console.error(`[queue] after starting ${task.id}: ${(error as Error).stack ?? error}`);
        return;
      }
      const spawned = this.live.has(task.id);
      this.live.delete(task.id);
      const liveRun = { taskId: task.id, repo: repo.id, repos: heldRepos, account, handle: null as never, isReply, cancelRequested: false };
      // Nothing left to send (its only bound prompts were emptied or deleted): trying again can't help, so it fails.
      const empty = !spawned && error instanceof EmptyMessageError;
      // Couldn't be set up to run (attachments, CLI setup…): nothing ran, so it waits and tries again.
      if (!spawned && !empty) this.block(`task:${task.id}`, (error as Error).message);
      await this.finishRun(
        liveRun,
        spawned || empty
          ? { outcome: "failed", exitCode: null, message: (error as Error).message, stderrTail: "" }
          : { outcome: "not-started", cause: "setup", message: (error as Error).message },
      );
    } finally {
      if (before && !launched) await this.changes.discard(repo.host, before);
    }
  }

  /**
   * A local Claude run refused as logged out. Its login may be fine and only its token refresh stuck
   * behind a lock folder a cloud drive won't let go of (issue #99): those are cleared, and if that or
   * `claude auth status` says the login is still there, the task runs once more on it ("retry") before
   * the account counts as logged out. Otherwise: "still-logged-in" (the CLI says so) or "logged-out".
   */
  private async refusedLogin(
    task: Task,
    run: LiveRun,
    account: Account,
    usage: Record<string, unknown>,
    quiet: boolean,
  ): Promise<"retry" | "still-logged-in" | "logged-out"> {
    if (account.provider !== "claude-code" || account.host) return "logged-out";
    const cleared = await this.deps.accounts.clearStaleLocks(account);
    const status = await this.deps.accounts
      .checkAuth(account.id)
      .then((v) => v.status)
      .catch(() => "unknown");
    const loggedIn = status !== "logged-out" && status !== "unknown";
    if (this.authRetried.has(task.id) || (!cleared.length && !loggedIn)) {
      this.authRetried.delete(task.id);
      return loggedIn ? "still-logged-in" : "logged-out";
    }
    this.authRetried.add(task.id);
    await this.updateTask(task.id, (t) => {
      t.status = "pending";
      t.currentAccount = null;
      if (!run.isReply) t.session = null;
    });
    const why = cleared.length ? `cleared stuck Claude lock(s) ${cleared.join(", ")}` : "`claude auth status` says it is still logged in";
    this.log({
      taskId: task.id,
      repo: task.repo,
      account: account.id,
      event: "warning",
      detail: `${account.id}'s run was refused as logged out; ${why}. Trying once more.`,
      data: { ...usage, clearedLocks: cleared },
    });
    if (!quiet) this.deps.broadcaster.taskStatus(task.id, "pending", `${account.id} refused the login; trying once more`);
    return "retry";
  }

  private onEvent(run: LiveRun, event: StreamEvent, buffer: OutputBuffer): void {
    if (event.kind === "usage-limits") {
      // For the account's usage bars only: not part of the conversation.
      void this.deps.accounts
        .recordUsageLimits(run.account.id, event.limits)
        .catch((error) => console.error(`[queue] usage of ${run.account.id}: ${(error as Error).message}`));
      return;
    }
    // Tokens of one reply are kept as a single text-delta, so a task's replay (sent when its view
    // opens) is a few hundred events rather than one per token, and the cap keeps far more history.
    const last = buffer.events.at(-1);
    if (event.kind === "text-delta" && last?.kind === "text-delta") {
      buffer.events[buffer.events.length - 1] = { ...last, text: last.text + event.text };
    } else if (event.kind === "background-progress") {
      // Only a background task's latest progress matters: in a run of progress reports (several tasks
      // report in turn), its earlier one is dropped, so reports can't push real output out of the cap.
      for (let i = buffer.events.length - 1; i >= 0; i--) {
        const e = buffer.events[i];
        if (e?.kind !== "background-progress") break;
        if (e.id === event.id) {
          buffer.events.splice(i, 1);
          break;
        }
      }
      pushCapped(buffer.events, event);
    } else {
      pushCapped(buffer.events, event);
    }
    this.deps.broadcaster.taskEvent(run.taskId, event);
    const base = { taskId: run.taskId, repo: run.repo, account: run.account.id };
    switch (event.kind) {
      case "message":
        this.log({ ...base, event: "message", detail: preview(event.text, 200), data: { text: event.text } });
        break;
      case "tool-start":
        this.log({ ...base, event: "tool-call", detail: `${event.tool}: ${event.summary}`.slice(0, 300), data: { callId: event.callId, tool: event.tool, ...(event.detail ? { input: event.detail } : {}) } });
        break;
      case "file-edit":
        this.log({ ...base, event: "file-edit", detail: event.path });
        break;
      case "warning":
        this.log({ ...base, event: "warning", detail: event.text });
        break;
      default:
        break;
    }
  }

  /**
   * A tool call the run never finished (Stop, a limit, a logout, a crash) gets its closing `tool-end`,
   * as History's `eventsFromActivity` does: no spinner is left on a task that isn't running, and a
   * reply into the same buffer doesn't look like it's still waiting on that call.
   */
  private closeOpenTools(taskId: string): void {
    const buffer = this.buffers.get(taskId);
    if (!buffer) return;
    const open = new Set<string>();
    for (const e of buffer.events) {
      if (e.kind === "tool-start") open.add(e.callId);
      else if (e.kind === "tool-end") open.delete(e.callId);
    }
    for (const callId of open) {
      const event: StreamEvent = { kind: "tool-end", callId, ok: false, summary: "stopped" };
      pushCapped(buffer.events, event);
      this.deps.broadcaster.taskEvent(taskId, event);
    }
  }

  /** Stops the timer of the prompt this run sent (only when it was shown: a run that never started sent none). */
  private endRunTimer(taskId: string): void {
    const buffer = this.buffers.get(taskId);
    if (!buffer) return;
    const started = buffer.lastOutputAt !== undefined;
    buffer.lastOutputAt = undefined;
    buffer.lastPulseAt = undefined;
    if (!started) return;
    const event: StreamEvent = { kind: "run-end", at: this.stamp() };
    pushCapped(buffer.events, event);
    this.deps.broadcaster.taskEvent(taskId, event);
  }

  /**
   * Records how a run ended. If that fails (the queue can't be written: a sync client or antivirus
   * holding queue.json on Windows), the task is still taken off "running", so it never looks busy
   * with nothing attached.
   */
  private async finishRun(run: LiveRun, result: RunResult): Promise<void> {
    try {
      await this.recordRunEnd(run, result);
    } catch (error) {
      console.error(`[queue] finishing ${run.taskId}: ${(error as Error).stack ?? error}`);
      await this.settleUnrecorded(run, error as Error);
    }
  }

  /** A run whose end couldn't be recorded: marked interrupted (retried a few times), so you can retry or discard it. */
  private async settleUnrecorded(run: LiveRun, cause: Error): Promise<void> {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 200 * attempt));
      // A newer run of the task (a retry, a fallback) owns it now.
      if (this.live.has(run.taskId) || this.starting.has(run.taskId)) return;
      try {
        let changed: Task | null = null;
        await this.stores.queue.update((q) => {
          const t = q.tasks.find((x) => x.id === run.taskId);
          if (t?.status !== "running") return;
          t.status = "interrupted";
          t.currentAccount = null;
          delete t.runningOn;
          t.updatedAt = this.stamp();
          changed = t;
        });
        if (changed) {
          this.log({
            taskId: run.taskId,
            repo: run.repo,
            account: run.account.id,
            event: "interrupted",
            detail: `The run ended but couldn't be recorded (${cause.message}). Retry it or discard it.`,
          });
          if (!(await this.quiet(changed).catch(() => true))) this.deps.broadcaster.taskStatus(run.taskId, "interrupted", "Interrupted");
        }
        break;
      } catch (error) {
        console.error(`[queue] marking ${run.taskId} interrupted: ${(error as Error).message}`);
      }
    }
    await this.publish().catch(() => {});
    void this.tick();
  }

  private async recordRunEnd(run: LiveRun, result: RunResult): Promise<void> {
    this.live.delete(run.taskId);
    this.disarmLongRun(run.taskId);
    this.closeOpenTools(run.taskId);
    this.endRunTimer(run.taskId);
    this.heldAccounts.delete(run.taskId);
    for (const listener of this.runEndedListeners) listener();
    this.runsChanged();
    let task = (await this.stores.queue.read()).tasks.find((t) => t.id === run.taskId);
    if (!task) {
      void this.tick(); // discarded while it ran: its repos are free again
      return;
    }
    // The long-run question goes with the run; a pause that didn't stop it (it ended first) goes too.
    if (task.askContinue || (task.paused && !run.paused)) {
      task = await this.updateTask(task.id, (t) => {
        delete t.askContinue;
        if (!run.paused) delete t.paused;
      });
    }
    const account = run.account;
    const base = { taskId: task.id, repo: task.repo, account: account.id };
    const repo = (await this.deps.repos.list()).find((r) => r.id === task.repo);
    // The entry that ends the run carries its token usage, for the Statistics page.
    const usage = result.usage ? { usage: result.usage } : {};
    const hidden = await readHidden(this.stores);
    // A task on a repo that was hidden while it ran: it ends as usual, but the page isn't told.
    const quiet = hiddenRepoOf(task, hidden) !== null;

    // It started: whatever kept this account's CLI from starting before is fixed.
    if (result.outcome !== "not-started") {
      this.startBlocks.delete(`account:${account.id}`);
      this.startBlocks.delete(`task:${task.id}`);
    }

    if (result.outcome !== "logged-out") this.authRetried.delete(task.id);

    // Sent once the queue without this run is published: pages play a sound if nothing is left to do.
    let notice: Notice | null = null;
    switch (result.outcome) {
      case "not-started": {
        // Nothing ran and nothing changed: the task goes back to waiting (files and session kept).
        await this.updateTask(task.id, (t) => {
          t.status = "pending";
          t.currentAccount = null;
          delete t.runningOn;
        });
        if (result.cause === "binary") {
          this.block(`account:${account.id}`, result.message);
        } else if (result.cause !== "setup" && repo) {
          // The repo's folder is gone or its host can't be reached: it waits like any unreachable repo.
          this.deps.repos.markUnreachable(repo, new Error(result.message));
          void this.deps.repos.checkAvailability(repo).catch(() => {});
        }
        this.log({
          ...base,
          event: "warning",
          detail: `Not started: ${punctuated(result.message)} It stays in the queue and tries again.`,
          data: { notStarted: result.cause, reply: run.isReply },
        });
        if (!quiet) this.deps.broadcaster.taskStatus(task.id, "pending", `Not started: ${result.message}`);
        break;
      }

      case "success": {
        let followUp: TaskReply | null = null;
        const done = await this.updateTask(task.id, (t) => {
          t.status = "needs-review";
          t.pendingReply = null;
          t.fallbacks = 0;
          t.session = result.sessionId ? { provider: account.provider, account: account.id, sessionId: result.sessionId } : t.session;
          followUp = sendWaitingReply(t);
        });
        // The mode this run had: `done` may already have the next reply's.
        const answered = task.mode !== "auto";
        this.log({
          ...base,
          event: "finished",
          detail: `Finished on ${account.id}. ${answered ? "Answered" : "Ready for review"}.`,
          // The session, so a reply from History can resume it once the task has left the queue.
          data: { result: result.resultText, costUsd: result.costUsd, ...sessionData(account, result.sessionId), ...usage },
        });
        if (followUp) {
          // A reply sent while it ran goes on at once: no review stop, no notification.
          this.logReply(done, followUp);
          if (!quiet) this.deps.broadcaster.taskStatus(task.id, "pending", "Reply queued");
        } else if (!quiet) {
          this.deps.broadcaster.taskStatus(task.id, "needs-review", answered ? "Answered" : "Ready for review");
          notice = { title: answered ? "Task answered" : "Task ready for review", body: task.title };
        }
        break;
      }

      case "limit":
      case "logged-out": {
        const reason = result.outcome === "limit" ? result.limit.reason : result.message;
        if (result.outcome === "limit") {
          const view = await this.deps.accounts.markLimited(account.id, result.limit.resetsAt, reason);
          this.log({
            ...base,
            event: "limit-hit",
            detail: `${account.id} hit a usage limit (${reason}). Free again at ${view.limitedUntil ? shortTime(view.limitedUntil, this.now()) : "?"}.`,
            data: { resetsAt: result.limit.resetsAt, limitedUntil: view.limitedUntil, ...usage },
          });
        } else {
          const refused = await this.refusedLogin(task, run, account, usage, quiet);
          if (refused === "retry") break;
          await this.deps.accounts.markLoggedOut(account.id);
          const detail =
            refused === "still-logged-in"
              ? `${account.id}'s runs are refused (${reason}), though \`claude auth status\` says it is logged in: Claude Code can't refresh its login token, so logging in again may not help. Check the account on the Settings page.`
              : `${account.id} is logged out (${reason}). Log in again on the Settings page.`;
          this.log({ ...base, event: "warning", detail, data: usage });
        }

        // Each account in the chain gets two goes (one more after its cooldown), then the task stops
        // here instead of being re-run forever: the failure may only have looked like a limit.
        const candidates = [task.accountOverride, ...(repo?.accountChain ?? [])].filter((a): a is string => !!a && !hidden.accounts.has(a));
        const maxFallbacks = MAX_FALLBACKS_PER_ACCOUNT * Math.max(1, new Set(candidates).size);
        if (task.fallbacks + 1 >= maxFallbacks) {
          const what = result.outcome === "limit" ? "a usage limit" : "a logged-out account";
          notice = await this.failRun(
            task,
            run,
            `Stopped after ${maxFallbacks} runs that ended on ${what} (last: ${account.id}, ${reason}).`,
            usage,
          );
          break;
        }

        // Fresh runs start over on the next account (the repo is left as it is); replies keep their
        // session and wait for a same-CLI account.
        await this.updateTask(task.id, (t) => {
          t.status = "pending";
          t.currentAccount = null;
          t.fallbacks += 1;
          if (!run.isReply) t.session = null;
        });

        const next = repo
          ? pickAccount({
              candidates,
              accounts: await this.deps.accounts.listRaw(),
              now: this.now(),
              provider: run.isReply ? task.session?.provider : undefined,
              host: repo.host ?? null,
            })
          : null;
        const what = result.outcome === "limit" ? "hit usage limit" : "is logged out";
        this.log({
          ...base,
          event: "fallback",
          detail:
            next?.kind === "account"
              ? `${account.id} ${what}, retrying on ${next.account.id}`
              : `${account.id} ${what}; no other account available, waiting.`,
        });
        if (!quiet) this.deps.broadcaster.taskStatus(task.id, "pending", `${account.id} ${what}`);
        break;
      }

      case "cancelled": {
        if (run.paused) {
          // Paused with the queue: back to pending in its place, run again on resume like a restart for an
          // update (a reply resumes its session with the same reply; a first run starts over in a new one).
          await this.updateTask(task.id, (t) => {
            t.status = "pending";
            t.currentAccount = null;
            t.fallbacks = 0;
            delete t.runningOn;
            if (!run.isReply) t.session = null;
          });
          this.pausedRuns.add(task.id);
          this.log({
            ...base,
            event: "cancelled",
            detail: task.paused ? "Paused by you: it runs again when you resume it." : "Paused with the queue: it runs again when you resume it.",
            data: { ...sessionData(account, result.sessionId), ...usage },
          });
          if (!quiet) this.deps.broadcaster.taskStatus(task.id, "pending", "Paused");
          break;
        }
        let followUp: TaskReply | null = null;
        const stopped = await this.updateTask(task.id, (t) => {
          t.status = "interrupted";
          t.fallbacks = 0;
          // Keep the session (a stopped first run has one once the CLI started it) so you can reply.
          if (result.sessionId) t.session = { provider: account.provider, account: account.id, sessionId: result.sessionId };
          followUp = sendWaitingReply(t);
        });
        this.log({
          ...base,
          event: "cancelled",
          detail: task.resumeOnStart ? "Stopped to restart for an update; it runs again when the app is back." : "Stopped by you. Retry or discard it.",
          data: { ...sessionData(account, result.sessionId), ...usage },
        });
        if (followUp) {
          this.logReply(stopped, followUp);
          if (!quiet) this.deps.broadcaster.taskStatus(task.id, "pending", "Reply queued");
        } else if (!quiet) this.deps.broadcaster.taskStatus(task.id, "interrupted", "Stopped");
        break;
      }

      case "failed": {
        notice = await this.failRun(task, run, result.message, { exitCode: result.exitCode, stderrTail: result.stderrTail, ...usage });
        break;
      }
    }

    await this.publish();
    if (notice) this.deps.broadcaster.notify(task.id, notice.title, notice.body);
    void this.tick();
  }

  /**
   * A failed reply goes back to review (the earlier work stays); a failed first run leaves the queue.
   * Returns the notification to send (null for a hidden repo's task).
   */
  private async failRun(task: Task, run: LiveRun, message: string, data: Record<string, unknown>): Promise<Notice | null> {
    const base = { taskId: task.id, repo: task.repo, account: run.account.id };
    const quiet = await this.quiet(task);
    if (run.isReply) {
      let followUp: TaskReply | null = null;
      const back = await this.updateTask(task.id, (t) => {
        t.status = "needs-review";
        t.pendingReply = null;
        t.fallbacks = 0;
        followUp = sendWaitingReply(t);
      });
      this.log({ ...base, event: "warning", detail: `Reply run failed: ${message}`, data });
      if (followUp) this.logReply(back, followUp);
      if (!quiet) this.deps.broadcaster.taskStatus(task.id, "needs-review", `Reply failed: ${message}`);
    } else {
      await this.removeTask(task.id);
      this.log({ ...base, event: "failed", detail: message.slice(0, 500), data });
      if (!quiet) this.deps.broadcaster.taskStatus(task.id, "failed", message);
    }
    return quiet ? null : { title: "Task failed", body: `${task.title}: ${message.slice(0, 140)}` };
  }
}

/** A notification about how a run ended. */
interface Notice {
  title: string;
  body: string;
}

/** A run's session for its activity entry, when the CLI reported one. */
function sessionData(account: Account, sessionId: string | null): { session?: NonNullable<Task["session"]> } {
  return sessionId ? { session: { provider: account.provider, account: account.id, sessionId } } : {};
}

/** Files in first-seen order, each once (two prompts may share a screenshot). */

/**
 * The queue status an ended task had before it left the queue, from its activity log (read back from
 * the entry before its ending): waiting for review after a finished run, interrupted after a stopped
 * or failed one, pending while it was still waiting to run.
 */
export function statusBeforeEnd(entries: readonly ActivityEntry[]): "pending" | "needs-review" | "interrupted" {
  const end = entries.at(-1);
  if (end?.event === "failed") return "interrupted";
  for (let i = entries.length - 2; i >= 0; i--) {
    const e = entries[i] as ActivityEntry;
    switch (e.event) {
      case "finished":
      case "kept":
      case "pushed":
      case "reply": // a reply still waiting: the task was waiting for review before it
        return "needs-review";
      case "interrupted":
      case "started": // still running when it was discarded
        return "interrupted";
      case "cancelled":
        // A stopped run has an account; a cancelled queued reply went back to review.
        return e.account ? "interrupted" : "needs-review";
      case "warning":
        if (e.detail.startsWith("Reply run failed")) return "needs-review";
        // A run that never started: still waiting (a reply's task was waiting for review before it).
        if (e.detail.startsWith("Not started")) return e.data?.reply === true ? "needs-review" : "pending";
        break;
      case "queued":
        return "pending";
      case "restored": {
        const status = QueuedTaskStatus.safeParse(e.data?.status);
        if (status.success && (status.data === "pending" || status.data === "needs-review" || status.data === "interrupted")) return status.data;
        break;
      }
    }
  }
  return "pending";
}

/**
 * The mode of a task's last run, from its activity log: the one picked when it was queued or with the reply that run
 * sent. A reply that never ran doesn't count; a task that never ran has the mode it was queued with.
 */
export function lastRunMode(entries: readonly ActivityEntry[]): TaskMode | undefined {
  let picked: TaskMode | undefined;
  let ran: TaskMode | undefined;
  for (const e of entries) {
    const mode = TaskMode.safeParse(e.data?.mode);
    if (mode.success) picked = mode.data;
    if (e.event === "started") ran = picked;
  }
  return ran ?? picked;
}

/** Ends with a full stop, so a note can go on after it. */
function punctuated(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** Why a task waits on a repo whose folder isn't set (or found) on this machine. */
function pathMissingNote(repo: Repo): string {
  return `Waiting for ${repo.name}'s path on ${THIS_MACHINE}: set it on the Repos page.`;
}

/**
 * The task is still the one a scheduler pass picked from its snapshot: pending, with the same queued reply
 * (the same text and the same reply entry, so a cancel followed by a new reply isn't taken for the old one).
 */
function stillAsScheduled(now: Task, picked: Task): boolean {
  if (now.status !== "pending") return false;
  if (now.pendingReply !== picked.pendingReply) return false;
  if ((now.session === null) !== (picked.session === null)) return false;
  if (now.replies.length !== picked.replies.length) return false;
  const a = now.replies.at(-1);
  const b = picked.replies.at(-1);
  return a?.at === b?.at && a?.message === b?.message;
}

type TaskReply = Task["replies"][number];

/**
 * How a reply to a task on the queue goes: "now" = queued to resume its session (waiting for review, or stopped
 * after its session started); "waits" = kept until its pending or running run ends. One reply at a time.
 */
function replyKind(t: Task): "now" | "waits" {
  const busy = t.waitingReply !== undefined || (t.status === "pending" && t.pendingReply !== null);
  if (busy) throw conflict("A reply is already queued for this task. Cancel it to send another.");
  if (t.status === "pending" || t.status === "running") return "waits";
  if ((t.status === "needs-review" || t.status === "interrupted") && t.session) return "now";
  throw conflict("You can reply to a task once it's waiting for review or was stopped after its session started.");
}

/** Queue `reply` to resume the task's session: pending with only the reply to send. */
function sendReply(t: Task, reply: TaskReply): void {
  if (reply.mode) t.mode = reply.mode;
  t.replies.push(reply);
  t.pendingReply = reply.message;
  t.status = "pending";
  delete t.waitingReply;
}

/**
 * A run ended with the task waiting for review or stopped: a reply that waited for it is sent now when there
 * is a session to resume. Returns the reply sent, if any.
 */
function sendWaitingReply(t: Task): TaskReply | null {
  const reply = t.waitingReply;
  if (!reply || !t.session || t.resumeOnStart) return null;
  if (t.status !== "needs-review" && t.status !== "interrupted") return null;
  sendReply(t, reply);
  return reply;
}

/** A pinned task can't be edited, discarded, marked finished or retried until it is unpinned (replies are fine). */
function refuseIfPinned(task: Task): void {
  if (task.pinned) throw conflict("This task is pinned. Unpin it first.");
}
