import type { Account, ComposeStatus, Repo } from "@my-ai-slaves/shared";
import type { AdapterRegistry } from "../providers";
import type { RunHandle, RunResult } from "../providers/types";
import type { DataStores } from "../storage/data-stores";
import type { AccountService } from "./account-service";
import { pickAccount } from "./account-router";
import { badRequest, conflict } from "./common";
import { identityOf } from "./queue-service";
import type { RepoActions } from "./repo-actions";
import { readHidden } from "./visibility";

/** All the CLI gets: nothing else is added to it. */
export const COMPOSE_COMMITS_MESSAGE = [
  "Compose the staged changes into commits",
  "",
  "Split what is staged (`git diff --cached`) into small, logical commits, in a sensible order, each with a clear " +
    "message that follows this repo's commit conventions (a one-line summary, and a body when it helps).",
  "Commit only the staged changes: keep the unstaged and untracked changes uncommitted, as they are.",
  "Don't push, switch branches, or amend or rewrite existing commits.",
].join("\n");

export interface ComposeDeps {
  stores: DataStores;
  accounts: AccountService;
  adapters: AdapterRegistry;
  actions: RepoActions;
  /** Whether a task is running in the repo (it's refused then). */
  busy: (repoId: string) => boolean;
  now?: () => Date;
}

/** Why a run on one subscription didn't compose the commits, and whether the next one may try. */
function outcomeOf(account: Account, result: RunResult): { next: boolean; reason: string } | null {
  switch (result.outcome) {
    case "success":
      return null;
    case "limit":
      return { next: true, reason: `${account.id} hit a usage limit (${result.limit.reason})` };
    case "logged-out":
      return { next: true, reason: `${account.id}'s login was refused (${result.message})` };
    case "not-started":
      return { next: true, reason: `${account.id}'s CLI couldn't start (${result.message})` };
    case "cancelled":
      return { next: false, reason: "Stopped before the commits were composed." };
    case "failed":
      return { next: false, reason: result.message || `The CLI failed (exit code ${result.exitCode ?? "?"}).` };
  }
}

/**
 * "Compose commits with AI": runs the CLI in the repo in the background, outside the queue (no task, no History),
 * on the repo's account chain, moving on when a subscription is limited or its login refused. The repo is held like
 * a graph action while it runs (RepoActions.compose), so tasks wait and other graph actions are refused.
 */
export class ComposeCommits {
  private readonly errors = new Map<string, string | null>();
  private readonly live = new Map<string, RunHandle>();
  private stopping = false;
  private readonly now: () => Date;

  constructor(private readonly deps: ComposeDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  status(repoId: string): ComposeStatus {
    return { composing: this.deps.actions.composing(repoId), error: this.errors.get(repoId) ?? null };
  }

  /** Starts composing (checks first, so a refusal is the request's answer); the run goes on in the background. */
  async start(repo: Repo): Promise<ComposeStatus> {
    if (this.deps.actions.composing(repo.id)) throw conflict("The AI is already composing commits in this repo.");
    if (this.deps.busy(repo.id)) throw conflict("A task is running in this repo. Wait for it to finish first.");
    const first = await this.pick(repo, new Set());
    if (typeof first === "string") throw badRequest(first);
    this.errors.set(repo.id, null);
    const run = this.deps.actions.compose(repo, () => this.run(repo, first));
    run.then(
      () => this.errors.set(repo.id, null),
      (e: unknown) => this.errors.set(repo.id, e instanceof Error ? e.message : String(e)),
    );
    return this.status(repo.id);
  }

  /** The app is quitting: stop every compose run. */
  async stopAll(): Promise<void> {
    this.stopping = true;
    await Promise.all([...this.live.values()].map((h) => h.cancel().catch(() => {})));
  }

  /** The chain's first usable subscription on the repo's machine (hidden ones left out), or why there's none. */
  private async pick(repo: Repo, tried: ReadonlySet<string>): Promise<Account | string> {
    const hidden = await readHidden(this.deps.stores);
    const candidates = repo.accountChain.filter((id) => !hidden.accounts.has(id));
    const pick = pickAccount({
      candidates,
      accounts: await this.deps.accounts.listRaw(),
      now: this.now(),
      host: repo.host ?? null,
      exclude: tried,
    });
    return pick.kind === "account" ? pick.account : pick.reason;
  }

  private async run(repo: Repo, first: Account): Promise<void> {
    const tried = new Set<string>();
    const reasons: string[] = [];
    let account: Account | string = first;
    while (typeof account !== "string") {
      if (this.stopping) throw new Error("The app was quitting.");
      tried.add(account.id);
      const result = await this.runOn(repo, account);
      const failed = outcomeOf(account, result);
      if (!failed) return;
      if (result.outcome === "limit") await this.deps.accounts.markLimited(account.id, result.limit.resetsAt, result.limit.reason);
      if (!failed.next) throw new Error(failed.reason);
      reasons.push(failed.reason);
      account = await this.pick(repo, tried);
    }
    throw new Error(`${reasons.join("; ")}. ${account}`);
  }

  private async runOn(repo: Repo, account: Account): Promise<RunResult> {
    const settings = await this.deps.stores.settings.read();
    const adapter = this.deps.adapters[account.provider];
    const context = await this.deps.accounts.context(account);
    await adapter.prepare?.(context, settings);
    const handle = adapter.run(
      { ...context, prompt: COMPOSE_COMMITS_MESSAGE, cwd: repo.path, resume: null, gitIdentity: identityOf(repo, settings) },
      settings,
    );
    this.live.set(repo.id, handle);
    try {
      return await handle.done;
    } finally {
      this.live.delete(repo.id);
    }
  }
}
