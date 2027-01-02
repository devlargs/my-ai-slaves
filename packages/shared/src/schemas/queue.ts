import { z } from "zod";
import { ActivityEvent } from "./activity";
import { Attachment } from "./attachment";
import { ProviderId, Timestamp, timestampNow } from "./common";
import { SkillName } from "../skills";
import { PlatformKey } from "./platform";

/** `draft`: saved from the composer to finish later; never runs (clicking it loads it back into the composer). */
/** A model name as a CLI takes it; never starts with "-", so it can't be read as a flag. */
export const TaskModel = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:@/[\]=,-]{0,99}$/);
/** Claude Code's `--effort` levels. */
export const TASK_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export const TaskEffort = z.enum(TASK_EFFORTS);
export type TaskEffort = z.infer<typeof TaskEffort>;
/**
 * How a task's runs may act: `ask` answers without changing anything (read-only),
 * `plan` researches and proposes a plan without editing (Claude `--permission-mode plan`, Cursor `--mode plan`),
 * `auto` works with the provider's Settings permission mode (the default).
 */
export const TASK_MODES = ["ask", "plan", "auto"] as const;
export const TaskMode = z.enum(TASK_MODES);
export type TaskMode = z.infer<typeof TaskMode>;
/** Claude Code's model aliases (each means the latest model of that name). */
export const CLAUDE_MODEL_ALIASES = ["fable", "opus", "sonnet", "haiku"] as const;

export const QueuedTaskStatus = z.enum(["draft", "pending", "running", "needs-review", "interrupted"]);
export type QueuedTaskStatus = z.infer<typeof QueuedTaskStatus>;

/** Statuses a task can have anywhere (done/failed only exist in activity history). */
export const TaskStatus = z.enum([...QueuedTaskStatus.options, "done", "failed"]);
export type TaskStatus = z.infer<typeof TaskStatus>;

/**
 * Where the repo's checkout was when the task started (read-only: the app never switches branches).
 * Its diff shows what changed since.
 */
export const TaskCheckout = z.object({
  /** The branch that was checked out (or the commit, when detached). */
  ref: z.string().min(1),
  commit: z.string().min(1),
});

/** Legacy: the `ai/<task-id>` branch older versions created. Only read (diff); never touched. */
export const TaskBranch = z.object({
  /** `ai/<task-id>` */
  name: z.string().min(1),
  /** The repo's base branch it was created from. */
  base: z.string().min(1),
  baseCommit: z.string().min(1),
  /** The branch (or commit) that was checked out before the last run; checked out again after it. */
  returnTo: z.string().nullable().default(null),
});

/** Old worktree record, only read once on startup to move the task onto its branch. */
export const LegacyTaskWorktree = z.object({
  path: z.string(),
  branch: z.string(),
  baseBranch: z.string(),
  baseCommit: z.string(),
});

export const TaskSession = z.object({
  provider: ProviderId,
  account: z.string(),
  sessionId: z.string(),
});

/**
 * Another repo opened in the same run (cross-repo work), as it is: the app never creates, switches or
 * commits branches there. Its ticked prompts are sent and say how to handle changes in it.
 */
export const TaskExtraRepo = z.object({
  repo: z.string(),
  /** That repo's prompts ticked for this task (ids from knowledge/<repo>.json), sent in its order. */
  promptIds: z.array(z.string()).default([]),
});

export const TaskReply = z.object({
  at: Timestamp,
  message: z.string(),
  attachments: z.array(Attachment).default([]),
  /** Saved prompts bound to this reply (ids from prompts.json). */
  promptIds: z.array(z.string()).default([]),
  /** The mode picked with this reply (the task's mode from then on). Absent on older replies. */
  mode: TaskMode.optional(),
  /** The repo's skills / commands the reply invokes (`/<name>` in its text). Absent = none. */
  skills: z.array(SkillName).optional(),
});

/** Where a task came from when the app queued it itself (a GitHub issue). */
export const TaskSource = z.object({
  kind: z.literal("github-issue"),
  /** owner/name */
  repo: z.string(),
  number: z.int().min(1),
  url: z.string(),
});
export type TaskSource = z.infer<typeof TaskSource>;

export const Task = z.object({
  id: z.string().regex(/^task_\d{4,}_[a-z0-9-]*$/),
  title: z.string(),
  /** The main repo: the CLI runs in it, with its account chain and repo prompts. */
  repo: z.string(),
  /** Other repos on the same machine the run can reach, opened as they are (no branch handling). */
  extraRepos: z.array(TaskExtraRepo).default([]),
  status: QueuedTaskStatus,
  message: z.string(),
  /** Files attached to the task message. */
  attachments: z.array(Attachment).default([]),
  /** Saved prompts bound to the task message (ids from prompts.json), sent in library order. */
  promptIds: z.array(z.string()).default([]),
  /**
   * The repo's prompts ticked for this task (ids from knowledge/<repo>.json), sent in the repo's order.
   * null = queued before repos had several prompts: the repo's default prompts are sent.
   */
  repoPromptIds: z.array(z.string()).nullable().default(null),
  accountOverride: z.string().nullable().default(null),
  /** Model picked for this task (Claude Code's `--model`: an alias or a full name). null = the Settings one. */
  model: TaskModel.nullable().default(null),
  /** Effort picked for this task (Claude Code's `--effort`). null = the CLI's own. */
  effort: TaskEffort.nullable().default(null),
  /** Ask / Plan / Auto for every run of this task (replies too). */
  mode: TaskMode.default("auto"),
  /**
   * The repo's Claude Code skills / custom commands the message invokes (`/<name>` in its text, which
   * is what the CLI expands). Shown as an indicator; absent = none.
   */
  skills: z.array(SkillName).optional(),
  currentAccount: z.string().nullable().default(null),
  /** Where the checkout was when the task's first run started. */
  checkout: TaskCheckout.nullable().default(null),
  /** Legacy (older versions created an ai/ branch per task); kept only so its diff can be shown. */
  branch: TaskBranch.nullable().default(null),
  /** Legacy (pre-branch) field; migrated and removed on startup. */
  worktree: LegacyTaskWorktree.nullable().optional(),
  session: TaskSession.nullable().default(null),
  replies: z.array(TaskReply).default([]),
  /** A reply waiting to be sent to the existing CLI session (status is pending while set). */
  pendingReply: z.string().nullable().default(null),
  /**
   * A reply sent while the task was pending or running: sent (moved to `replies` + `pendingReply`) once its run
   * ends waiting for review or stopped with a session. Absent = none.
   */
  waitingReply: TaskReply.optional(),
  /**
   * Usage-limit / logged-out fallbacks since the task last finished a run. Capped (see QueueService)
   * so a run whose failure only looks like a limit can't be re-run on every account forever.
   */
  fallbacks: z.int().min(0).default(0),
  /** Set when the app quit for an update mid-run: the run starts again when the app is back. */
  resumeOnStart: z.boolean().default(false),
  /**
   * The platform the task's run was started on (one data folder shared by a Mac and a PC): only that
   * platform's app marks it interrupted when it starts again. Missing = the folder's own platform.
   */
  runningOn: PlatformKey.optional(),
  /** Set when the task was queued from a GitHub issue; null = queued by you. */
  source: TaskSource.nullable().default(null),
  /**
   * Set while a reply sent from History waits to run: how the task had ended there (its terminal
   * activity event). Cancelling that reply sends the task back to History with that ending.
   * Absent = none (cleared once a run starts).
   */
  historyEnding: ActivityEvent.optional(),
  /**
   * Set while a run has gone 20 minutes (or 20 more after you kept it running) and asks whether to keep it
   * running or pause it. Absent = not asking (cleared when the run ends and on startup).
   */
  askContinue: z.literal(true).optional(),
  /** Paused by you (one task, not the queue): stays pending and doesn't start until resumed. Absent = not paused. */
  paused: z.literal(true).optional(),
  /** Pinned by you (needs-review only): listed first and locked until unpinned. Absent = not pinned. */
  pinned: z.boolean().optional(),
  /** A draft kept for later in its main repo's backlog, off the Queue page (drafts only). Absent = on the queue. */
  backlog: z.literal(true).optional(),
  createdAt: timestampNow(),
  updatedAt: timestampNow(),
});
export type Task = z.infer<typeof Task>;

export const QueueFile = z.object({
  nextTaskNumber: z.int().min(1).default(1),
  tasks: z.array(Task).default([]),
  /** Paused by you: nothing starts and runs are stopped until resumed. Absent = running. */
  paused: z.boolean().optional(),
  /**
   * Cloud sync: how many times each machine (by its cloud machine id) has written this file. Lets the machine
   * that becomes the active one see whether a shared folder's cloud drive has delivered the other's last write.
   * Absent until a signed-in machine writes the queue.
   */
  writes: z.record(z.string(), z.int().min(0)).optional(),
});
export type QueueFile = z.infer<typeof QueueFile>;
