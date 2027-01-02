import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import { access, readdir, realpath, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, posix, resolve, win32 } from "node:path";
import {
  type FsBrowseResponse,
  formatLocalIso,
  type LabelColor,
  PLATFORM_KEYS,
  type PlatformKey,
  type Repo,
  type RepoAvailability,
  RepoGithubIssues,
  type RepoView,
  type UpdateRepoRequest,
} from "@my-ai-slaves/shared";
import { listRemoteHosts } from "../remote/hosts";
import { assertHost, failureReason, hasSshAlias, runOn, scriptOn, shq, THIS_MACHINE } from "../remote/machine";
import type { DataStores } from "../storage/data-stores";
import { badRequest, conflict, notFound, slugify } from "./common";
import { RepoPromptList } from "./prompt-library";
import { hiddenHere, mergeChain } from "./visibility";

const exists = (p: string) => access(p).then(() => true, () => false);

const AVAILABILITY_TTL_MS = 60_000;

/**
 * Why a repo can't be reached. A host name ssh can't resolve that isn't mapped here and isn't in this
 * computer's ~/.ssh/config is most likely the other computer's alias (the repo was added there): say so.
 */
export async function unreachableReason(host: string | null, error: unknown): Promise<string> {
  const reason = failureReason(error);
  if (!host || hasSshAlias(host) || !/could not resolve hostname/i.test(reason)) return reason;
  const inConfig = (await listRemoteHosts({ editorStorageDirs: [] })).some((h) => h.host === host);
  return inConfig ? reason : `${host} isn't a host in ${THIS_MACHINE}'s ~/.ssh/config: pick its name under Settings → SSH hosts.`;
}

/** Repositories on this Mac or on an SSH host (like VS Code Remote Explorer). */
export class RepoService {
  /** Last reachability check per repo id. Kept in memory; refreshed in the background. */
  private readonly availability = new Map<string, RepoAvailability>();
  private readonly checking = new Map<string, Promise<RepoAvailability>>();
  private readonly availabilityListeners: (() => void)[] = [];
  /** Whether you're signed in to cloud sync (set by CloudSync). Signed out, no repo is `path-missing`. */
  private cloudActive: () => boolean = () => false;

  constructor(
    private readonly stores: DataStores,
    private readonly now: () => Date = () => new Date(),
    private readonly platform: NodeJS.Platform = process.platform,
  ) {}

  setCloudActive(active: () => boolean): void {
    this.cloudActive = active;
  }

  /**
   * repos.json's repos, each with `needsPath` filled in from cloud.json (where sync keeps it, so
   * repos.json keeps its pre-sync shape) or a legacy v0.1.61 value in repos.json. While signed in, a
   * local repo whose path can't be one on this computer (a Mac's `/Users/…` on a PC, `C:\…` on a Mac:
   * a data folder or repo list that came from the other kind of computer) needs its path here too,
   * instead of showing unreachable with the other computer's path as if it were this one's.
   */
  async list(): Promise<Repo[]> {
    const [{ repos }, { needsPath }] = await Promise.all([this.stores.repos.read(), this.stores.cloud.read()]);
    const missing = new Set(needsPath);
    const signedIn = this.cloudActive();
    for (const r of repos) {
      r.needsPath = !r.host && (missing.has(r.id) || r.needsPath === true || (signedIn && localPathProblem(r.path, this.platform) !== null));
    }
    return repos;
  }

  /** Sets or clears a repo's "needs its path here" (cloud.json), clearing a legacy flag in repos.json too. */
  private async setNeedsPath(ids: { add?: string[]; remove?: string[] }): Promise<void> {
    const add = ids.add ?? [];
    const remove = new Set(ids.remove ?? []);
    const { needsPath } = await this.stores.cloud.read();
    const next = [...new Set([...needsPath.filter((id) => !remove.has(id)), ...add])];
    if (next.length !== needsPath.length || next.some((id, i) => id !== needsPath[i])) {
      await this.stores.cloud.update((c) => {
        c.needsPath = next;
      });
    }
    if (remove.size > 0 && (await this.stores.repos.read()).repos.some((r) => remove.has(r.id) && r.needsPath !== undefined)) {
      await this.stores.repos.update((file) => {
        for (const r of file.repos) if (remove.has(r.id)) delete r.needsPath;
      });
    }
  }

  /**
   * `path-missing` only exists while signed in to cloud sync: signed out, a repo sync brought without
   * a path here shows unreachable, like any repo whose folder can't be used.
   */
  private shown(availability: RepoAvailability): RepoAvailability {
    return availability.state === "path-missing" && !this.cloudActive() ? { ...availability, state: "unreachable" } : availability;
  }

  async get(id: string): Promise<Repo> {
    const repo = (await this.list()).find((r) => r.id === id);
    if (!repo) throw notFound(`No repo "${id}".`);
    return repo;
  }

  /** A repo the app may show: a hidden one (Settings → Security) answers like one that doesn't exist. */
  async getShown(id: string): Promise<Repo> {
    const repo = await this.get(id);
    if (hiddenHere(repo)) throw notFound(`No repo "${id}".`);
    return repo;
  }

  /**
   * The other repos of a cross-repo task: registered, not the main one, and on the same machine
   * (one CLI run reaches them all). Returned in the order given, duplicates dropped. A hidden one
   * (Settings → Security) answers like one that doesn't exist.
   */
  async extras(main: Repo, ids: string[] | undefined): Promise<Repo[]> {
    const wanted = [...new Set(ids ?? [])].filter((id) => id !== main.id);
    const extras: Repo[] = [];
    for (const id of wanted) {
      const repo = await this.getShown(id);
      if ((repo.host ?? null) !== (main.host ?? null)) {
        const where = (r: Repo) => (r.host ? `on ${r.host}` : `on ${THIS_MACHINE}`);
        throw badRequest(`${repo.name} is ${where(repo)} but ${main.name} is ${where(main)}. A task's repos must be on the same machine.`);
      }
      extras.push(repo);
    }
    return extras;
  }

  /** Repos with their last known reachability; stale ones are re-checked in the background. */
  async listViews(): Promise<RepoView[]> {
    // Hidden repos (Settings → Security) are left out, and so are hidden accounts in a chain.
    const repos = (await this.list()).filter((r) => !hiddenHere(r));
    const hiddenAccounts = await this.hiddenAccounts();
    for (const repo of repos) {
      const known = this.availability.get(repo.id);
      const stale = !known?.checkedAt || this.now().getTime() - new Date(known.checkedAt).getTime() > AVAILABILITY_TTL_MS;
      if (stale) void this.checkAvailability(repo);
    }
    return repos.map((r) => this.toView(r, hiddenAccounts));
  }

  private async hiddenAccounts(): Promise<Set<string>> {
    return new Set((await this.stores.accounts.read()).accounts.filter((a) => a.hidden).map((a) => a.id));
  }

  /** The repo as the app shows it: hidden accounts aren't in its chain. */
  async view(repo: Repo): Promise<RepoView> {
    return this.toView(repo, await this.hiddenAccounts());
  }

  /**
   * Hide or show a repo, everywhere or (`platform`) on that kind of computer only. While hidden here,
   * its queued tasks wait.
   */
  async setHidden(id: string, hidden: boolean, platform?: PlatformKey): Promise<void> {
    await this.stores.repos.update((file) => {
      const repo = file.repos.find((r) => r.id === id);
      if (!repo) throw notFound(`No repo "${id}".`);
      if (!platform) repo.hidden = hidden;
      else {
        const on = new Set(repo.hiddenOn ?? []);
        if (hidden) on.add(platform);
        else on.delete(platform);
        if (on.size > 0) repo.hiddenOn = PLATFORM_KEYS.filter((k) => on.has(k));
        else delete repo.hiddenOn;
      }
      repo.updatedAt = formatLocalIso(this.now());
    });
  }

  toView(repo: Repo, hiddenAccounts: ReadonlySet<string> = new Set()): RepoView {
    const accountChain = hiddenAccounts.size > 0 ? repo.accountChain.filter((a) => !hiddenAccounts.has(a)) : repo.accountChain;
    const known = this.availability.get(repo.id);
    const availability = known ? this.shown(known) : { state: "checking" as const, message: null, checkedAt: null };
    return { ...repo, needsPath: repo.needsPath === true && this.cloudActive(), accountChain, availability };
  }

  availabilityOf(id: string): RepoAvailability | null {
    const known = this.availability.get(id);
    return known ? this.shown(known) : null;
  }

  /** Called whenever a repo's availability changes state (to wake the queue, update the path alert). */
  onChange(listener: () => void): void {
    this.availabilityListeners.push(listener);
  }

  /** Can we reach the repo right now? (SSH up, folder there, still a git repo.) */
  checkAvailability(repo: Repo): Promise<RepoAvailability> {
    const running = this.checking.get(repo.id);
    if (running) return running;
    const check = (async (): Promise<RepoAvailability> => {
      const before = this.availability.get(repo.id)?.state;
      let result: RepoAvailability;
      const at = () => formatLocalIso(this.now());
      // Only a repo cloud sync brought without a folder here is path-missing (see shown()).
      if (!repo.host && repo.needsPath) {
        result = { state: "path-missing", message: `Not set on ${THIS_MACHINE} yet.`, checkedAt: at() };
      } else {
        try {
          // Local checkouts: seeing their .git is enough, and costs no process every minute per repo.
          // Anything else (remote, or a layout without .git at the top) asks git.
          const quick = !repo.host && (await stat(join(repo.path, ".git")).then(() => true, () => false));
          // A folder that is gone is named as such (git would only say ENOENT).
          if (!quick && !repo.host && !(await stat(repo.path).then(() => true, () => false))) {
            throw new Error(`Folder not found: ${repo.path}`);
          }
          if (!quick) await runOn(repo.host, "git", ["rev-parse", "--git-dir"], repo.path, { timeoutMs: 20_000 });
          result = { state: "ok", message: null, checkedAt: at() };
        } catch (error) {
          result = { state: "unreachable", message: await unreachableReason(repo.host ?? null, error), checkedAt: at() };
        }
      }
      this.availability.set(repo.id, result);
      if (before !== result.state && before !== undefined) for (const listener of this.availabilityListeners) listener();
      return this.shown(result);
    })().finally(() => this.checking.delete(repo.id));
    this.checking.set(repo.id, check);
    return check;
  }

  /** Something failed while using the repo (e.g. ssh dropped): show it as unreachable right away. */
  markUnreachable(repo: Repo, error: unknown): void {
    this.availability.set(repo.id, { state: "unreachable", message: failureReason(error), checkedAt: formatLocalIso(this.now()) });
  }

  /** Check every repo shown on this computer (hidden ones aren't contacted); true when one is unreachable. */
  async checkAll(): Promise<boolean> {
    const shown = (await this.list()).filter((r) => !hiddenHere(r));
    const results = await Promise.all(shown.map((r) => this.checkAvailability(r)));
    return results.some((r) => r.state === "unreachable");
  }

  async register(inputPath: string, host: string | null = null): Promise<RepoView> {
    const { top, name } = host ? await this.resolveRemote(host, inputPath) : await this.resolveLocal(inputPath);

    const repos = await this.list();
    const existing = repos.find((r) => r.path === top && (r.host ?? null) === host);
    // A hidden repo (Settings → Security) is never named: the conflict doesn't say which one it is.
    if (existing) throw conflict(hiddenHere(existing) ? "That folder is already registered." : `Already registered as "${existing.id}".`);

    const base = slugify(name, 60) || "repo";
    let id = base;
    for (let n = 2; repos.some((r) => r.id === id); n++) id = `${base}-${n}`;

    const stamp = formatLocalIso(this.now());
    const repo: Repo = {
      id,
      name,
      host,
      path: top,
      defaultBranch: await this.detectDefaultBranch(host, top),
      // Pre-fill with the accounts that run on the same machine as the repo.
      accountChain: (await this.stores.accounts.read()).accounts.filter((a) => (a.host ?? null) === host).map((a) => a.id),
      committerId: null,
      committerName: null,
      committerEmail: null,
      labels: [],
      hidden: false,
      githubIssues: RepoGithubIssues.parse({}),
      createdAt: stamp,
      updatedAt: stamp,
    };
    await this.setNeedsPath({ remove: [id] }); // a deleted repo's id left in cloud.json (none, normally)
    await this.stores.repos.update((file) => {
      file.repos.push(repo);
    });
    await this.stores.knowledge(id).load(); // blank knowledge file
    this.availability.set(id, { state: "ok", message: null, checkedAt: stamp });
    return this.view(repo);
  }

  private async resolveLocal(inputPath: string): Promise<{ top: string; name: string }> {
    const trimmed = expandHome(inputPath.trim());
    if (!isAbsolute(trimmed)) {
      const example = process.platform === "win32" ? "C:\\Users\\you\\code\\my-repo" : "/Users/you/code/my-repo";
      throw badRequest(`Paste an absolute path (e.g. ${example}).`);
    }
    let path: string;
    try {
      path = await realpath(trimmed);
      if (!(await stat(path)).isDirectory()) throw new Error();
    } catch {
      throw badRequest(`Folder not found: ${trimmed}`);
    }
    let top: string;
    try {
      top = (await runOn(null, "git", ["rev-parse", "--show-toplevel"], path)).stdout.trim();
    } catch {
      throw badRequest(`Not a git repository: ${path}`);
    }
    top = await realpath(top);
    return { top, name: basename(top) };
  }

  private async resolveRemote(host: string, inputPath: string): Promise<{ top: string; name: string }> {
    try {
      assertHost(host);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
    const path = inputPath.trim();
    if (!path.startsWith("/") && !path.startsWith("~")) {
      throw badRequest("Paste an absolute path on the server (e.g. /home/you/projects/my-repo or ~/projects/my-repo).");
    }
    let top: string;
    try {
      top = (await runOn(host, "git", ["rev-parse", "--show-toplevel"], path, { timeoutMs: 30_000 })).stdout.trim();
    } catch (error) {
      const reason = failureReason(error);
      if (/ssh|connect|resolve|permission denied \(publickey|timed out|host key/i.test(reason)) {
        throw badRequest(`Unable to reach ${host}: ${reason}`);
      }
      throw badRequest(`Not a git repository on ${host}: ${path} (${reason})`);
    }
    return { top, name: posix.basename(top) };
  }

  private async detectDefaultBranch(host: string | null, path: string): Promise<string> {
    const git = async (args: string[]) => (await runOn(host, "git", args, path, { timeoutMs: 30_000 })).stdout.trim();
    try {
      const ref = await git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
      if (ref) return ref.replace(/^origin\//, "");
    } catch {
      // no origin HEAD
    }
    for (const candidate of ["main", "master"]) {
      try {
        await git(["rev-parse", "--verify", "--quiet", `refs/heads/${candidate}`]);
        return candidate;
      } catch {
        // not this one
      }
    }
    try {
      const current = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
      if (current && current !== "HEAD") return current;
    } catch {
      // empty repo
    }
    return "main";
  }

  async update(id: string, patch: UpdateRepoRequest): Promise<Repo> {
    const repo = await this.get(id);
    const hiddenAccounts = await this.hiddenAccounts();
    if (patch.accountChain) {
      const accounts = (await this.stores.accounts.read()).accounts;
      // A hidden account is unknown to the page; the ones already in the chain keep their place below.
      const unknown = patch.accountChain.filter((a) => !accounts.some((x) => x.id === a && !x.hidden));
      if (unknown.length) throw badRequest(`Unknown accounts: ${unknown.join(", ")}`);
      const elsewhere = patch.accountChain.filter((a) => (accounts.find((x) => x.id === a)?.host ?? null) !== (repo.host ?? null));
      if (elsewhere.length) {
        throw badRequest(
          `${elsewhere.join(", ")} run${elsewhere.length === 1 ? "s" : ""} on a different machine than ${repo.name} (${repo.host ?? THIS_MACHINE}).`,
        );
      }
    }
    if (patch.committerId) {
      const { committers } = await this.stores.settings.read();
      if (!committers.some((c) => c.id === patch.committerId)) throw badRequest("That committer no longer exists. Pick another one.");
    }
    if (patch.defaultBranch !== undefined) {
      try {
        await runOn(repo.host, "git", ["rev-parse", "--verify", "--quiet", `${patch.defaultBranch}^{commit}`], repo.path);
      } catch {
        throw badRequest(`Branch "${patch.defaultBranch}" not found in ${repo.path}.`);
      }
    }
    if (patch.githubIssues) {
      const next = { ...repo.githubIssues, ...patch.githubIssues };
      if (next.mode === "label" && !next.label?.trim()) throw badRequest("Pick a label for issue import");
    }
    let updated: Repo | undefined;
    await this.stores.repos.update((file) => {
      updated = file.repos.find((r) => r.id === id);
      if (!updated) throw notFound(`No repo "${id}".`);
      // Display name in the app only; the folder on disk keeps its name. Blank = back to the folder name.
      if (patch.name !== undefined) {
        updated.name = patch.name.trim() || (updated.host ? posix.basename(updated.path) : basename(updated.path)) || updated.id;
      }
      if (patch.defaultBranch !== undefined) updated.defaultBranch = patch.defaultBranch;
      if (patch.accountChain !== undefined) updated.accountChain = mergeChain(updated.accountChain, patch.accountChain, hiddenAccounts);
      if (patch.committerId !== undefined) {
        updated.committerId = patch.committerId || null;
        updated.committerName = null;
        updated.committerEmail = null;
      }
      if (patch.labels !== undefined) updated.labels = normalizeLabels(patch.labels);
      if (patch.githubIssues) {
        const before = updated.githubIssues;
        const next = { ...before, ...patch.githubIssues };
        next.label = next.label?.trim() || null;
        // Issues opened before import was turned on are never imported.
        if (next.mode === "off") next.since = null;
        else if (before.mode === "off" || !next.since) next.since = formatLocalIso(this.now());
        updated.githubIssues = next;
      }
      updated.updatedAt = formatLocalIso(this.now());
    });
    const saved = updated as Repo;
    return hiddenAccounts.size > 0 ? { ...saved, accountChain: saved.accountChain.filter((a) => !hiddenAccounts.has(a)) } : saved;
  }

  /**
   * This machine's folder for a repo on this machine: one cloud sync brought without a path here, or
   * whose folder moved. Checked like a new repo (absolute, exists, a git repo); the repo's top folder is saved.
   */
  async setPath(id: string, inputPath: string): Promise<RepoView> {
    const repo = await this.get(id);
    if (repo.host) throw badRequest(`${repo.name} is on ${repo.host}: its path is the same on every machine.`);
    const { top, name: folderName } = await this.resolveLocal(inputPath);
    const taken = (await this.list()).find((r) => r.id !== id && !r.host && r.path === top && !r.needsPath);
    // A hidden repo (Settings → Security) is never named: the conflict doesn't say which one it is.
    if (taken) throw conflict(hiddenHere(taken) ? "That folder is already registered." : `${top} is already registered as "${taken.name}".`);
    // Moving a repo that had a folder here (one registered from the wrong folder): a name that was just
    // the old folder's follows the new one, and a base branch the new folder lacks is detected again.
    // A path set for the first time (cloud sync) keeps the synced name and branch.
    const hadPath = !repo.needsPath && repo.path !== top;
    const followName = hadPath && repo.name === basename(repo.path);
    let branch: string | null = null;
    if (hadPath) {
      try {
        await runOn(null, "git", ["rev-parse", "--verify", "--quiet", `${repo.defaultBranch}^{commit}`], top, { timeoutMs: 30_000 });
      } catch {
        branch = await this.detectDefaultBranch(null, top);
      }
    }
    let saved: Repo | undefined;
    await this.stores.repos.update((file) => {
      saved = file.repos.find((r) => r.id === id);
      if (!saved) throw notFound(`No repo "${id}".`);
      saved.path = top;
      if (followName) saved.name = folderName;
      if (branch) saved.defaultBranch = branch;
      saved.updatedAt = formatLocalIso(this.now());
    });
    await this.setNeedsPath({ remove: [id] });
    (saved as Repo).needsPath = false;
    const before = this.availability.get(id)?.state;
    this.availability.set(id, { state: "ok", message: null, checkedAt: formatLocalIso(this.now()) });
    if (before !== "ok") for (const listener of this.availabilityListeners) listener();
    return this.view(saved as Repo);
  }

  /**
   * Cloud sync: create or update a repo from the cloud's copy. `path` is this machine's path (null =
   * none set here yet; an existing repo keeps its own, a new one gets `hint` and needs its path set).
   * Labels are normalised and issue import's `since` set the same way the Repos page does.
   * Only `path` changes what a running task uses, and the caller never passes one for a busy repo.
   */
  async applySynced(incoming: SyncedRepoFields, path: string | null, hint: string | null): Promise<void> {
    const stamp = formatLocalIso(this.now());
    let changedPath = false;
    // A path for this machine that can't be one here (a Windows path on a Mac…) counts as none.
    const mine = path && !localPathProblem(path, this.platform) ? path : null;
    const wasMissing = (await this.list()).find((r) => r.id === incoming.id)?.needsPath === true;
    let needsPath = wasMissing;
    await this.stores.repos.update((file) => {
      let repo = file.repos.find((r) => r.id === incoming.id);
      if (!repo) {
        const usable = incoming.host ? incoming.path : mine;
        needsPath = !usable;
        repo = {
          id: incoming.id,
          name: incoming.name,
          host: incoming.host,
          path: usable || hint || incoming.path || incoming.id,
          defaultBranch: incoming.defaultBranch,
          accountChain: [],
          committerId: null,
          committerName: null,
          committerEmail: null,
          labels: [],
          hidden: false,
          githubIssues: RepoGithubIssues.parse({}),
          createdAt: incoming.createdAt ?? stamp,
          updatedAt: stamp,
        };
        file.repos.push(repo);
        changedPath = true;
      } else {
        const next = incoming.host ? incoming.path : mine;
        if (next && (next !== repo.path || wasMissing)) {
          repo.path = next;
          needsPath = false;
          changedPath = true;
        }
        if (incoming.host) needsPath = false;
      }
      repo.name = incoming.name || repo.name;
      repo.host = incoming.host;
      repo.defaultBranch = incoming.defaultBranch;
      repo.accountChain = [...new Set(incoming.accountChain)];
      repo.committerId = incoming.committerId;
      repo.labels = normalizeLabels(incoming.labels);
      repo.hidden = incoming.hidden;
      // An older build's document doesn't say: keep ours.
      if (incoming.hiddenOn !== undefined) {
        if (incoming.hiddenOn.length > 0) repo.hiddenOn = PLATFORM_KEYS.filter((k) => incoming.hiddenOn?.includes(k));
        else delete repo.hiddenOn;
      }
      const before = repo.githubIssues;
      const next = { ...before, ...incoming.githubIssues, label: incoming.githubIssues.label?.trim() || null };
      if (next.mode === "off") next.since = null;
      else if (before.mode === "off" || !next.since) next.since = stamp;
      repo.githubIssues = next;
      repo.updatedAt = stamp;
    });
    if (needsPath !== wasMissing || needsPath) {
      await this.setNeedsPath(needsPath ? { add: [incoming.id] } : { remove: [incoming.id] });
    }
    await this.stores.knowledge(incoming.id).load(); // its prompts file exists, blank until they arrive
    if (changedPath) {
      this.availability.delete(incoming.id);
      void this.checkAvailability(await this.get(incoming.id));
    }
  }

  /** Label colours (keyed by lowercased label). */
  async labelColors(): Promise<Record<string, LabelColor>> {
    return (await this.stores.repos.read()).labelColors;
  }

  /** Sets one label's colour for every repo that has it; "gray" / null = back to the plain pill. */
  async setLabelColor(label: string, color: LabelColor | null): Promise<Record<string, LabelColor>> {
    const key = normalizeLabels([label])[0]?.toLowerCase();
    if (!key) throw badRequest("Label is empty.");
    const saved = await this.stores.repos.update((file) => {
      if (!color || color === "gray") delete file.labelColors[key];
      else file.labelColors[key] = color;
    });
    return saved.labelColors;
  }

  /**
   * One-time move off per-repo "Commit as" fields: each distinct name/email becomes a saved
   * committer in Settings and the repo picks it. Fields set only partly are left to your git config.
   */
  async migrateCommitters(): Promise<void> {
    const legacy = (await this.list()).filter((r) => r.committerName || r.committerEmail);
    if (legacy.length === 0) return;
    const picked = new Map<string, string>();
    await this.stores.settings.update((settings) => {
      for (const repo of legacy) {
        if (!repo.committerName || !repo.committerEmail) continue;
        const name = repo.committerName.trim();
        const email = repo.committerEmail.trim();
        let committer = settings.committers.find((c) => c.name === name && c.email.toLowerCase() === email.toLowerCase());
        if (!committer) {
          committer = { id: randomUUID(), name, email, label: null };
          settings.committers.push(committer);
        }
        picked.set(repo.id, committer.id);
      }
    });
    await this.stores.repos.update((file) => {
      for (const repo of file.repos) {
        if (!repo.committerName && !repo.committerEmail) continue;
        if (!repo.committerId) repo.committerId = picked.get(repo.id) ?? null;
        repo.committerName = null;
        repo.committerEmail = null;
      }
    });
  }

  /** Throws (404 / 409) unless the repo exists and no queued task uses it. Check before stopping its scripts. */
  async assertRemovable(id: string): Promise<void> {
    await this.get(id);
    const tasks = (await this.stores.queue.read()).tasks.filter((t) => t.repo === id || t.extraRepos.some((x) => x.repo === id));
    if (tasks.length) {
      const names = tasks.map((t) => `"${t.title}" (${t.backlog ? "backlog" : t.status})`).join(", ");
      const where = tasks.some((t) => t.backlog) ? "on the Queue page or in the Backlogs tab" : "on the Queue page";
      throw conflict(
        `"${id}" still has ${tasks.length} task(s) in the queue: ${names}. Mark them finished or discard them ${where} first.`,
      );
    }
  }

  async remove(id: string): Promise<void> {
    await this.assertRemovable(id);
    await this.stores.repos.update((file) => {
      file.repos = file.repos.filter((r) => r.id !== id);
    });
    this.availability.delete(id);
    await this.setNeedsPath({ remove: [id] });
    await rm(join(this.stores.paths.knowledgeDir, `${id}.json`), { force: true });
  }

  // ── knowledge ────────────────────────────────────────────────────────────
  /** This repo's prompts (you tick which ones each task sends). */
  async prompts(id: string): Promise<RepoPromptList> {
    await this.get(id);
    return new RepoPromptList(this.stores, id, this.now);
  }

  // ── folder browser ───────────────────────────────────────────────────────
  async browse(inputPath?: string, host: string | null = null): Promise<FsBrowseResponse> {
    return host ? this.browseRemote(host, inputPath) : this.browseLocal(inputPath);
  }

  private async browseLocal(inputPath?: string): Promise<FsBrowseResponse> {
    const wanted = expandHome(inputPath?.trim() ?? "");
    if (process.platform === "win32" && wanted === THIS_PC) {
      return { path: THIS_PC, parent: null, isGitRepo: false, dirs: await windowsDrives() };
    }
    const path = resolve(wanted || homedir());
    let entries: Dirent[];
    try {
      entries = await readdir(path, { withFileTypes: true });
    } catch {
      throw badRequest(`Can't open ${path}`);
    }
    const dirs = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
    return {
      path,
      parent: localParent(path),
      isGitRepo: await exists(join(path, ".git")),
      dirs: await Promise.all(
        dirs.map(async (name) => ({ name, path: join(path, name), isGitRepo: await exists(join(path, name, ".git")) })),
      ),
    };
  }

  /** One ssh round trip: resolve the folder, list its sub-folders and which of them are git repos. */
  private async browseRemote(host: string, inputPath?: string): Promise<FsBrowseResponse> {
    try {
      assertHost(host);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
    const wanted = inputPath?.trim() ?? "";
    const target = wanted === "" ? '"$HOME"' : wanted.startsWith("~/") ? `"$HOME"/${shq(wanted.slice(2))}` : shq(wanted);
    const script = [
      `cd ${target} || exit 3`,
      "pwd",
      'if [ -e .git ]; then echo "G ."; else echo "D ."; fi',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a shell parameter expansion, not a template
      'for d in */; do [ -d "$d" ] || continue; n="${d%/}"; if [ -e "$n/.git" ]; then echo "G $n"; else echo "D $n"; fi; done',
    ].join("; ");
    let out: string;
    try {
      out = (await scriptOn(host, script)).stdout;
    } catch (error) {
      throw badRequest(`Can't open ${wanted || "~"} on ${host}: ${failureReason(error)}`);
    }
    const [pwd = "/", self = "D .", ...rest] = out.split("\n").filter(Boolean);
    const dirs = rest
      .map((line) => ({ isGitRepo: line.startsWith("G "), name: line.slice(2) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      path: pwd,
      parent: pwd === "/" ? null : posix.dirname(pwd),
      isGitRepo: self.startsWith("G "),
      dirs: dirs.map((d) => ({ name: d.name, path: posix.join(pwd, d.name), isGitRepo: d.isGitRepo })),
    };
  }
}

/** What cloud sync carries for a repo (everything but this machine's path and per-machine state). */
export interface SyncedRepoFields {
  id: string;
  name: string;
  host: string | null;
  /** SSH repos only: the path on the server (the same from every machine). */
  path: string | null;
  defaultBranch: string;
  accountChain: string[];
  committerId: string | null;
  labels: string[];
  hidden: boolean;
  /** Absent = an older build that doesn't sync it (ours are kept). */
  hiddenOn?: PlatformKey[];
  githubIssues: Pick<Repo["githubIssues"], "mode" | "label" | "template" | "closeOnFinish">;
  createdAt?: string;
}

/**
 * Why `path` can't be a folder on this machine, judged by its shape alone (no disk access): not
 * absolute here, e.g. a Windows path (`C:\\…`) on a Mac or a Mac path on Windows. null = looks fine.
 */
export function localPathProblem(path: string, platform: NodeJS.Platform = process.platform): string | null {
  const api = platform === "win32" ? win32 : posix;
  if (!path.trim()) return "No path set.";
  if (!api.isAbsolute(path)) return `Not a path on this ${platform === "win32" ? "PC" : platform === "darwin" ? "Mac" : "computer"}: ${path}`;
  // win32.isAbsolute accepts "/Users/x" (the current drive's root): a Mac path pulled onto a PC.
  if (platform === "win32" && !/^([a-z]:[\\/]|[\\/]{2})/i.test(path)) return `Not a path on this PC: ${path}`;
  return null;
}

/** Trimmed, inner whitespace collapsed, blanks dropped, deduped ignoring case (first spelling wins). */
export function normalizeLabels(labels: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of labels) {
    const label = raw.trim().replace(/\s+/g, " ").slice(0, 40);
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** The folder browser's top level on Windows, above the drive roots. */
export const THIS_PC = "This PC";

/** `~`, `~/…` and `~\…` → the home folder. */
export function expandHome(path: string): string {
  return path.replace(/^~(?=$|[\\/])/, homedir());
}

/** The folder above `path`; at a root: none on macOS/Linux, the drive list on Windows. */
export function localParent(path: string, platform: NodeJS.Platform = process.platform): string | null {
  const api = platform === "win32" ? win32 : posix;
  const parent = api.dirname(path);
  if (parent !== path) return parent;
  return platform === "win32" ? THIS_PC : null;
}

/** The drives that exist (C:\, D:\, …; A: and B: skipped). */
async function windowsDrives(): Promise<FsBrowseResponse["dirs"]> {
  const letters = "CDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const found = await Promise.all(letters.map(async (l) => ((await exists(`${l}:\\`)) ? l : null)));
  return found.filter((l): l is string => l !== null).map((l) => ({ name: `${l}:`, path: `${l}:\\`, isGitRepo: false }));
}
