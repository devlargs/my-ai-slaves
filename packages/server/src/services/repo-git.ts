import { lstat, readFile, rm } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type {
  CommitDetail,
  CommitFile,
  CompareResult,
  GraphCommit,
  LocalBranch,
  MergeState,
  RebasePlan,
  RemoteBranch,
  Repo,
  RepoGraph,
  StashEntry,
  Task,
  WipSummary,
  WorkingChanges,
} from "@my-ai-slaves/shared";
import { type GitIdentity, gitIdentityEnv } from "../providers/types";
import { runOn } from "../remote/machine";
import { childEnv } from "../security/child-env";
import { avatarId } from "./avatar-proxy";
import { gitRecords } from "./git-records";
import { git, gitOk, run } from "./git";

export type TaskCheckout = NonNullable<Task["checkout"]>;
export type LegacyTaskBranch = NonNullable<Task["branch"]>;

/** At most this many untracked files are shown in a task's diff. */
const UNTRACKED_LIMIT = 200;

/**
 * Every read-only git call leaves the index alone, so it never takes `.git/index.lock` or replaces
 * `.git/index` while a task's agent works in the same checkout (#62). GIT_OPTIONAL_LOCKS=0 stops
 * `status` and `diff` (against the index) refreshing it; `git diff <commit>` refreshes it regardless,
 * which `diff.autoRefreshIndex=false` stops (its output is the same: a stat-only change shows nothing).
 * `core.quotePath=false`: non-ASCII file names as they are (not C-quoted), so a patch names files like
 * `--name-status -z` does.
 */
const READ_ONLY_ENV = { GIT_OPTIONAL_LOCKS: "0" };
const READ_ONLY_CONFIG = ["-c", "core.quotePath=false", "-c", "diff.autoRefreshIndex=false"];
/** An untracked file bigger than this (a log, a dump) is listed as too large to show instead of diffed. */
export const UNTRACKED_FILE_MAX_BYTES = 2 * 1024 * 1024;
/** Each patch sent to the page stops at about this size (whole files kept; the one it stops in is listed as too large). */
export const PATCH_MAX_BYTES = 8 * 1024 * 1024;
/** The `index` revision a too-large placeholder carries; the diff view shows it as "too large to show". */
export const TOO_LARGE_REVISION = "too-large";

export interface RepoGitLimits {
  fileMaxBytes?: number;
  patchMaxBytes?: number;
}

/** A capped patch: `truncated` when something in it was left out for size. */
interface Patch {
  patch: string;
  truncated: boolean;
}
/** Full or abbreviated commit hash: the only thing `commit()` accepts, so it can never be read as an option. */
const HASH = /^[0-9a-f]{4,64}$/i;

/**
 * Tasks run in the repository exactly as it's checked out. The app never creates, switches, resets,
 * commits or deletes branches: the repo's prompts tell the agent how to handle changes. This only
 * reads where the checkout is and what changed, so you can review it.
 */
export class RepoGit {
  private readonly fileMax: number;
  private readonly patchMax: number;

  constructor(limits: RepoGitLimits = {}) {
    this.fileMax = limits.fileMaxBytes ?? UNTRACKED_FILE_MAX_BYTES;
    this.patchMax = limits.patchMaxBytes ?? PATCH_MAX_BYTES;
  }

  private async git(repo: Repo, args: string[], okExitCodes?: number[]): Promise<string> {
    return (await runOn(repo.host, "git", [...READ_ONLY_CONFIG, ...args], repo.path, { okExitCodes, extraEnv: READ_ONLY_ENV })).stdout;
  }

  /** A diff read with a byte cap: past `max` git is stopped and the patch ends at a whole file (see `capPatch`). */
  private async patch(repo: Repo, args: string[], max = this.patchMax): Promise<Patch> {
    const out = await runOn(repo.host, "git", [...READ_ONLY_CONFIG, ...args], repo.path, { capBytes: max + 1, extraEnv: READ_ONLY_ENV });
    return capPatch(out.stdout, max, out.truncated === true);
  }

  /**
   * New untracked files (up to UNTRACKED_LIMIT) as one "new file" patch, in at most `max` bytes. A file
   * over the size limit, or past the patch's budget, gets a "too large to show" entry instead of its
   * contents, and a file that can't be read is left out, so one file never hides the others. On an SSH
   * host that's a single remote command (a shell loop) instead of one connection per file; on this
   * machine (which may be Windows, without `sh`) the per-file diffs run a few at a time.
   */
  private async untrackedPatch(repo: Repo, max = this.patchMax): Promise<Patch> {
    const files = (await this.git(repo, ["ls-files", "--others", "--exclude-standard", "-z"]))
      .split("\0")
      .filter(Boolean)
      .slice(0, UNTRACKED_LIMIT);
    if (files.length === 0) return { patch: "", truncated: false };
    const diffArgs = ["diff", "--no-color", "--no-ext-diff", "--no-index", "--", "/dev/null"];
    if (repo.host) {
      // Exit code 1 = "the files differ", the normal answer here; a file git can't diff is skipped.
      // A big regular file prints a NUL-framed marker instead (NUL never appears in a text patch).
      const script =
        `for f do if [ -f "$f" ] && [ ! -L "$f" ]; then n=$(wc -c < "$f" 2>/dev/null | tr -d ' '); ` +
        `if [ "\${n:-0}" -gt ${this.fileMax} ]; then printf '\\000${MARKER}\\000%s\\000' "$f"; continue; fi; fi; ` +
        `git -c core.quotePath=false ${diffArgs.join(" ")} "$f"; done; exit 0`;
      const out = await runOn(repo.host, "sh", ["-c", script, "sh", ...files], repo.path, { capBytes: max + 1, extraEnv: READ_ONLY_ENV });
      const patch = out.stdout.replace(new RegExp(`\0${MARKER}\0([^\0]*)\0`, "g"), (_, path: string) => tooLargeEntry(path));
      return capPatch(patch, max, out.truncated === true);
    }
    const patches = new Array<string>(files.length).fill("");
    let next = 0;
    let used = 0;
    let truncated = false;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        const file = files[i]!;
        const stat = await lstat(join(repo.path, file)).catch(() => null);
        if (!stat) continue;
        if (stat.isFile() && (stat.size > this.fileMax || used + stat.size > max)) {
          if (stat.size <= this.fileMax) truncated = true;
          patches[i] = tooLargeEntry(file);
          continue;
        }
        used += stat.size;
        const part = await runOn(repo.host, "git", [...READ_ONLY_CONFIG, ...diffArgs, file], repo.path, {
          okExitCodes: [1],
          capBytes: this.fileMax * 4,
          extraEnv: READ_ONLY_ENV,
        }).catch(() => null);
        if (part) patches[i] = part.truncated ? tooLargeEntry(file) : part.stdout;
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, files.length) }, worker));
    const capped = capPatch(patches.join(""), max, false);
    return { patch: capped.patch, truncated: truncated || capped.truncated };
  }

  /** The checked-out branch name, or the commit when HEAD is detached. */
  async currentRef(repo: Repo): Promise<string> {
    try {
      return (await this.git(repo, ["symbolic-ref", "--short", "-q", "HEAD"])).trim();
    } catch {
      return (await this.git(repo, ["rev-parse", "HEAD"])).trim();
    }
  }

  /** Where the checkout is right now (null for a repo without commits). Read-only. */
  async where(repo: Repo): Promise<TaskCheckout | null> {
    try {
      const commit = (await this.git(repo, ["rev-parse", "HEAD"])).trim();
      return { ref: await this.currentRef(repo), commit };
    } catch {
      return null;
    }
  }

  /**
   * What changed in the checkout since the task started: committed and uncommitted changes, plus new
   * untracked files. Compared to the commit it started on; if the agent moved to a branch that doesn't
   * contain that commit, to where that branch forked from the repo's base branch.
   */
  async changesSince(repo: Repo, start: TaskCheckout): Promise<{ patch: string; ref: string; from: string; truncated?: boolean }> {
    const ref = await this.currentRef(repo);
    let from = start.commit;
    const descends = await this.git(repo, ["merge-base", "--is-ancestor", start.commit, "HEAD"]).then(
      () => true,
      () => false,
    );
    if (!descends) {
      const fork = await this.git(repo, ["merge-base", "HEAD", repo.defaultBranch]).catch(() => "");
      if (fork.trim()) from = fork.trim();
    }
    const tracked = await this.patch(repo, ["diff", "--no-color", "--no-ext-diff", from, "--"]);
    // New files get what the tracked changes left of the budget.
    const added = await this.untrackedPatch(repo, Math.max(0, this.patchMax - Buffer.byteLength(tracked.patch)));
    const truncated = tracked.truncated || added.truncated;
    return { patch: [tracked.patch, added.patch].filter((p) => p.trim()).join(""), ref, from, ...(truncated ? { truncated } : {}) };
  }

  /**
   * The commit graph of every branch, tag and remote branch (newest first), for the repo's graph view.
   * Read-only: `git log --all`.
   */
  async graph(repo: Repo, limit: number): Promise<Omit<RepoGraph, "history">> {
    const head = await this.currentRef(repo).catch(() => null);
    // Per-call random separators: a commit message can contain any fixed one (gitRecords).
    const records = gitRecords(["%H", "%P", "%an", "%ae", "%aI", "%s", "%D"]);
    const out = await this.git(repo, [
      "log",
      // Stashes come from `git stash list` (the web app draws each above its commit); their index / untracked commits aren't drawn.
      "--exclude=refs/stash",
      "--all",
      "--date-order",
      "--no-color",
      `--max-count=${limit + 1}`,
      `--format=${records.format}`,
    ]).catch((error: unknown) => {
      // A repo without commits has nothing to draw.
      if (head === null) return "";
      throw error;
    });
    const commits: GraphCommit[] = [];
    for (const fields of records.parse(out)) {
      const [hash, parents, author, email, date, subject, refs] = fields as [string, string, string, string, string, string, string];
      if (!HASH.test(hash)) continue;
      commits.push({
        hash,
        parents: parents.split(" ").filter(Boolean),
        author,
        email,
        avatar: avatarId(email),
        date,
        subject,
        refs: refs.split(", ").map((r) => r.trim()).filter(Boolean),
      });
    }
    const more = commits.length > limit;
    const [{ local, remote }, status, stashes, merging] = await Promise.all([
      this.branches(repo).catch(() => ({ local: [], remote: [] })),
      this.status(repo).catch(() => ({ staged: [], unstaged: [], conflicted: [] })),
      this.stashes(repo).catch(() => []),
      this.merging(repo).catch(() => false),
    ]);
    return { commits: commits.slice(0, limit), head, more, local, remote, wip: summarize(status, merging), stashes };
  }

  /** Whether a merge is in progress (it stopped on conflicts and hasn't been committed or aborted). */
  private async merging(repo: Repo): Promise<boolean> {
    return (await this.git(repo, ["rev-parse", "-q", "--verify", "MERGE_HEAD"], [1])).trim() !== "";
  }

  /** The merge in progress: what's being merged in, and the message git prepared for its commit. Read-only. */
  private async mergeState(repo: Repo): Promise<MergeState | null> {
    const theirs = (await this.git(repo, ["rev-parse", "-q", "--verify", "MERGE_HEAD"], [1])).trim();
    if (!theirs) return null;
    const path = (await this.git(repo, ["rev-parse", "--git-path", "MERGE_MSG"])).trim();
    const text = await (repo.host
      ? runOn(repo.host, "cat", [path], repo.path).then((r) => r.stdout)
      : readFile(isAbsolute(path) ? path : join(repo.path, path), "utf8")
    ).catch(() => "");
    return { ref: /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(text)?.[1] ?? theirs.slice(0, 7), ...parseMergeMessage(text) };
  }

  /** `git stash list`, newest first. Read-only. */
  async stashes(repo: Repo): Promise<StashEntry[]> {
    const query = stashListQuery();
    return query.parse(await this.git(repo, query.args));
  }

  /** Staged and unstaged (incl. untracked) files, from `git status`. Read-only. */
  async status(repo: Repo): Promise<ReturnType<typeof parseStatus>> {
    const out = await this.git(repo, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
    return parseStatus(out);
  }

  /** What isn't committed yet: staged and unstaged files with their diffs, for the graph's WIP row. Read-only. */
  async workingChanges(repo: Repo): Promise<WorkingChanges> {
    const diffArgs = ["--no-color", "--no-ext-diff", "-M"];
    const [head, { staged, unstaged, conflicted }, stagedPatch, trackedPatch, merge] = await Promise.all([
      this.currentRef(repo).catch(() => null),
      this.status(repo),
      this.patch(repo, ["diff", "--cached", ...diffArgs, "--"]),
      this.patch(repo, ["diff", ...diffArgs, "--"]),
      this.mergeState(repo).catch(() => null),
    ]);
    const added = await this.untrackedPatch(repo, Math.max(0, this.patchMax - Buffer.byteLength(trackedPatch.patch)));
    // A conflicted file's plain diff is a three-way one ("diff --cc"); against HEAD it reads like any other.
    const conflictedPatch =
      conflicted.length > 0 ? await this.patch(repo, ["diff", "HEAD", ...diffArgs, "--"]).catch(() => ({ patch: "", truncated: false })) : { patch: "", truncated: false };
    const truncated = stagedPatch.truncated || trackedPatch.truncated || added.truncated || conflictedPatch.truncated;
    return {
      head,
      staged,
      unstaged,
      conflicted,
      stagedPatch: stagedPatch.patch,
      unstagedPatch: [withoutUnmerged(trackedPatch.patch), added.patch].filter((p) => p.trim()).join(""),
      conflictedPatch: conflictedPatch.patch,
      merge,
      ...(truncated ? { truncated } : {}),
    };
  }

  /** Local and remote-tracking branches, with how far each local one is ahead of / behind its upstream. Read-only. */
  async branches(repo: Repo): Promise<{ local: LocalBranch[]; remote: RemoteBranch[] }> {
    const format = ["%(refname)", "%(objectname)", "%(HEAD)", "%(upstream:short)", "%(upstream:track,nobracket)", "%(symref)"].join("%1f");
    const [refs, remotesOut] = await Promise.all([
      this.git(repo, ["for-each-ref", `--format=${format}`, "refs/heads", "refs/remotes"]),
      this.git(repo, ["remote"]).catch(() => ""),
    ]);
    // Longest first, so a remote named "a/b" wins over "a".
    const remotes = remotesOut.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
    const local: LocalBranch[] = [];
    const remote: RemoteBranch[] = [];
    for (const line of refs.split(/\r?\n/)) {
      const [refname, commit, head, upstream, track, symref] = line.split("\x1f");
      if (!refname || !commit) continue;
      if (refname.startsWith("refs/heads/")) {
        const ahead = /ahead (\d+)/.exec(track ?? "");
        const behind = /behind (\d+)/.exec(track ?? "");
        local.push({
          name: refname.slice("refs/heads/".length),
          commit,
          current: head === "*",
          upstream: upstream || null,
          ahead: ahead ? Number(ahead[1]) : 0,
          behind: behind ? Number(behind[1]) : 0,
          gone: track === "gone",
        });
      } else if (refname.startsWith("refs/remotes/")) {
        // `origin/HEAD` only points at another remote branch.
        if (symref) continue;
        const ref = refname.slice("refs/remotes/".length);
        const name = remotes.find((r) => ref.startsWith(`${r}/`)) ?? ref.split("/")[0]!;
        remote.push({ remote: name, name: ref.slice(name.length + 1), ref, commit });
      }
    }
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    local.sort(byName);
    remote.sort((a, b) => a.remote.localeCompare(b.remote) || byName(a, b));
    return { local, remote };
  }

  /**
   * One commit: its full message, the files it touched and its diff against the first parent
   * (a merge shows what it brought into the branch). Read-only.
   */
  async commit(repo: Repo, hash: string): Promise<CommitDetail> {
    if (!HASH.test(hash)) throw new Error(`Not a commit hash: ${hash}`);
    const records = gitRecords(["%H", "%P", "%an", "%ae", "%aI", "%s", "%D", "%cn", "%cI", "%b"]);
    const info = await this.git(repo, ["show", "-s", "--no-color", `--format=${records.format}`, hash, "--"]);
    const [full, parents, author, email, date, subject, refs, committer, committerDate, body] = records.parse(info)[0] ?? [];
    if (!full) throw new Error(`Commit not found: ${hash}`);
    const parentList = (parents ?? "").split(" ").filter(Boolean);
    const first = parentList[0];
    // Against the first parent, or the empty tree for a root commit.
    const base = first ? [first, full] : ["--root", full];
    const diffArgs = ["--no-color", "--no-ext-diff", "-M"];
    const [names, { patch: tracked, truncated: trackedCut }, untracked] = await Promise.all([
      this.git(repo, first ? ["diff", ...diffArgs, "--name-status", "-z", ...base, "--"] : ["diff-tree", "-r", ...diffArgs, "--name-status", "-z", ...base, "--"]),
      this.patch(repo, first ? ["diff", ...diffArgs, ...base, "--"] : ["diff-tree", "-r", "-p", ...diffArgs, ...base, "--"]),
      this.stashUntracked(repo, parentList),
    ]);
    // A `git stash -u` keeps its untracked files in a third parent: shown as added files, as GitKraken does.
    const files = parseNameStatus(names, full);
    let patch = first ? tracked : tracked.slice(Math.max(0, tracked.indexOf("diff --git")));
    let truncated = trackedCut;
    if (untracked) {
      const seen = new Set(files.map((f) => f.path));
      files.push(...untracked.files.filter((f) => !seen.has(f.path)));
      if (!truncated && untracked.patch) {
        const sep = patch && !patch.endsWith("\n") ? "\n" : "";
        const joined = capPatch(patch + sep + untracked.patch, this.patchMax, untracked.truncated);
        patch = joined.patch;
        truncated = joined.truncated;
      }
    }
    return {
      hash: full,
      parents: parentList,
      author: author ?? "",
      email: email ?? "",
      avatar: avatarId(email ?? ""),
      date: date ?? "",
      subject: subject ?? "",
      refs: (refs ?? "").split(", ").map((r) => r.trim()).filter(Boolean),
      committer: committer ?? "",
      committerDate: committerDate ?? "",
      body: (body ?? "").trim(),
      coAuthors: parseCoAuthors(body ?? ""),
      files,
      // diff-tree prints the commit hash first; the patch starts at the first "diff --git".
      patch,
      ...(truncated ? { truncated } : {}),
    };
  }

  /**
   * The untracked files a `git stash -u` saved: its third parent, a root commit git names
   * "untracked files on …". Null for anything else (an octopus merge's third parent has its own history).
   */
  private async stashUntracked(repo: Repo, parents: string[]): Promise<(Patch & { files: CommitFile[] }) | null> {
    const third = parents[2];
    if (parents.length !== 3 || !third || !HASH.test(third)) return null;
    const records = gitRecords(["%P", "%s"]);
    const [own, subject] = records.parse(await this.git(repo, ["show", "-s", "--no-color", `--format=${records.format}`, third, "--"]))[0] ?? [];
    if ((own ?? "").trim() || !(subject ?? "").startsWith("untracked files on ")) return null;
    const diffArgs = ["--no-color", "--no-ext-diff"];
    const [names, { patch, truncated }] = await Promise.all([
      this.git(repo, ["diff-tree", "-r", "--root", ...diffArgs, "--name-status", "-z", third, "--"]),
      this.patch(repo, ["diff-tree", "-r", "-p", "--root", ...diffArgs, third, "--"]),
    ]);
    return { files: parseNameStatus(names, third), patch: patch.slice(Math.max(0, patch.indexOf("diff --git"))), truncated };
  }

  /** A commit compared to the working directory (`git diff <commit>`, tracked files), for "Compare commit against working directory". Read-only. */
  async compare(repo: Repo, hash: string): Promise<CompareResult> {
    if (!HASH.test(hash)) throw new Error(`Not a commit hash: ${hash}`);
    const diffArgs = ["--no-color", "--no-ext-diff", "-M"];
    const [names, { patch, truncated }] = await Promise.all([
      this.git(repo, ["diff", ...diffArgs, "--name-status", "-z", hash, "--"]),
      this.patch(repo, ["diff", ...diffArgs, hash, "--"]),
    ]);
    return { hash, files: parseNameStatus(names, hash), patch, ...(truncated ? { truncated } : {}) };
  }

  /**
   * The commits an interactive rebase of the checked-out branch onto `onto` would replay, oldest first
   * (what git itself lists: no merges, nothing already upstream). Read-only.
   */
  async rebasePlan(repo: Repo, onto: string): Promise<RebasePlan> {
    if (!onto || onto.startsWith("-") || /[\s\0]/.test(onto)) throw new Error(`Not a branch or commit: ${onto}`);
    const query = rebasePlanQuery(await this.branchRef(repo, onto));
    return { onto, commits: query.parse(await this.git(repo, query.args)) };
  }

  /** A branch's full ref (`refs/heads/x`, else `refs/remotes/x`), so a same-named tag isn't used; else `name` as is. */
  private async branchRef(repo: Repo, name: string): Promise<string> {
    for (const full of [`refs/heads/${name}`, `refs/remotes/${name}`]) {
      if ((await this.git(repo, ["rev-parse", "-q", "--verify", full], [1])).trim()) return full;
    }
    return name;
  }

  /** Read-only diff of a branch made by an older version of the app (`ai/<task-id>`), for tasks still queued. */
  async legacyDiff(repo: Repo, br: LegacyTaskBranch): Promise<Patch> {
    return this.patch(repo, ["diff", "--no-color", "--no-ext-diff", br.baseCommit, br.name, "--"]);
  }

  /**
   * Migration from the old worktree setup: commit what the worktree held onto its branch, then
   * remove the worktree folder. The branch stays in the repo.
   */
  async removeLegacyWorktree(repo: Repo, path: string, message: string, identity?: GitIdentity | null): Promise<void> {
    const status = await git(["status", "--porcelain"], path).catch(() => null);
    if (status?.trim()) {
      // Commit first; if this fails we throw and leave the folder alone, so no work is lost.
      await git(["add", "--all"], path);
      await run("git", ["commit", "--no-verify", "-m", message], path, {
        env: childEnv(gitIdentityEnv(identity)),
      });
    }
    await gitOk(["worktree", "remove", "--force", path], repo.path);
    await rm(path, { recursive: true, force: true });
    await gitOk(["worktree", "prune"], repo.path);
  }
}

/** Frames a too-large file's name in the remote untracked loop's output. */
const MARKER = "SLAVES_TOO_LARGE";

/** A name as git writes it in a `diff --git` header: C-quoted (UTF-8 octal escapes) when it holds a quote, backslash or control character. */
function headerName(name: string): string {
  const special = (c: string) => c === '"' || c === "\\" || c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f;
  if (![...name].some(special)) return `"${name}"`;
  const named: Record<number, string> = { 7: "a", 8: "b", 9: "t", 10: "n", 11: "v", 12: "f", 13: "r", 34: '"', 92: "\\" };
  let out = "";
  for (const byte of Buffer.from(name, "utf8")) {
    if (named[byte]) out += `\\${named[byte]}`;
    else if (byte < 0x20 || byte >= 0x7f) out += `\\${byte.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(byte);
  }
  return `"${out}"`;
}

/** A new file listed without its contents: the diff view shows it as too large to show. */
export function tooLargeEntry(path: string): string {
  const name = path.replaceAll("\\", "/");
  const b = headerName(`b/${name}`);
  return `diff --git ${headerName(`a/${name}`)} ${b}\nnew file mode 100644\nindex 0000000..${TOO_LARGE_REVISION}\n--- /dev/null\n+++ ${b}\n`;
}

/**
 * A patch cut to at most `max` bytes at a file boundary: the files before the cut stay whole, the one
 * the cut falls in keeps its header as a "too large to show" entry, and the rest are left out
 * (`truncated`). `cut` = the reader already stopped early, so the last file is incomplete. Pure.
 */
export function capPatch(patch: string, max: number, cut: boolean): Patch {
  if (!cut && Buffer.byteLength(patch) <= max) return { patch, truncated: false };
  const bytes = Buffer.from(patch, "utf8");
  // Whole characters only: back off to the last line end within the limit.
  const head = bytes.subarray(0, Math.min(bytes.length, max)).toString("utf8");
  const starts = [...head.matchAll(/^diff --git /gm)].map((m) => m.index);
  const last = starts.at(-1);
  if (last === undefined) return { patch: "", truncated: true };
  const kept = head.slice(0, last);
  // The file the cut fell in: its header (up to its first hunk), marked too large.
  const rest = patch.slice(last);
  const firstLine = rest.slice(0, rest.indexOf("\n") + 1 || rest.length);
  const header = rest.slice(firstLine.length).split(/^(?=@@ |diff --git |Binary files )/m)[0] ?? "";
  const info = header
    .split("\n")
    .filter((l) => /^(new|deleted|old|similarity|rename|copy) /.test(l))
    .join("\n");
  const entry = `${firstLine.endsWith("\n") ? firstLine : `${firstLine}\n`}index 0000000..${TOO_LARGE_REVISION}\n${info ? `${info}\n` : ""}`;
  return { patch: kept + entry, truncated: true };
}

/** `git stash list` and its parser: one record per stash. */
export function stashListQuery(): { args: string[]; parse(out: string): StashEntry[] } {
  const records = gitRecords(["%gd", "%H", "%P", "%gs", "%aI", "%an", "%ae"]);
  return {
    args: ["stash", "list", "--no-color", `--format=${records.format}`],
    parse(out) {
      const list: StashEntry[] = [];
      for (const [selector, hash, parents, message, date, author, email] of records.parse(out)) {
        const index = /^stash@\{(\d+)\}$/.exec(selector ?? "");
        if (!index || !hash) continue;
        list.push({
          index: Number(index[1]),
          hash,
          base: (parents ?? "").split(" ")[0] ?? "",
          message: message ?? "",
          date: date ?? "",
          author: author ?? "",
          email: email ?? "",
          avatar: avatarId(email ?? ""),
        });
      }
      return list;
    },
  };
}

/** `git log` of the commits `git rebase -i <onto>` lists for the checked-out branch (oldest first), and its parser. */
export function rebasePlanQuery(onto: string): { args: string[]; parse(out: string): RebasePlan["commits"] } {
  const records = gitRecords(["%H", "%s"]);
  return {
    args: [
      "log", "--no-color", "--reverse", "--right-only", "--topo-order", "--cherry-pick", "--no-merges",
      `--format=${records.format}`, `${onto}...HEAD`, "--",
    ],
    parse: (out) => records.parse(out).filter(([hash]) => hash).map(([hash, subject]) => ({ hash: hash!, subject: subject ?? "" })),
  };
}

/** `git diff --name-status -z` output → files. `diff-tree` (root commits) prints the commit hash first. */
function parseNameStatus(out: string, hash: string): CommitFile[] {
  const parts = out.split("\0").filter(Boolean);
  if (parts[0] === hash) parts.shift();
  const files: CommitFile[] = [];
  for (let i = 0; i < parts.length; ) {
    const code = parts[i++]!;
    const status = code[0] as CommitFile["status"];
    if (status === "R" || status === "C") {
      const oldPath = parts[i++] ?? "";
      files.push({ status, oldPath, path: parts[i++] ?? "" });
    } else {
      files.push({ status: "MADT".includes(status) ? status : "M", oldPath: null, path: parts[i++] ?? "" });
    }
  }
  return files;
}

/** One `git status --porcelain=v1 -z` letter → a file status. */
function statusLetter(c: string): CommitFile["status"] {
  return c === "A" || c === "D" || c === "R" || c === "C" || c === "T" ? c : "M";
}

/**
 * `git status --porcelain=v1 -z` → staged (index) and unstaged (working tree + untracked) files.
 * Renames print the new path, then the old one. Files with unresolved conflicts are listed on their own.
 */
export function parseStatus(out: string): { staged: CommitFile[]; unstaged: CommitFile[]; conflicted: CommitFile[] } {
  const parts = out.split("\0");
  const staged: CommitFile[] = [];
  const unstaged: CommitFile[] = [];
  const conflicted: CommitFile[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    if (entry.length < 4) continue;
    const [x, y, path] = [entry[0]!, entry[1]!, entry.slice(3)];
    // A rename or copy prints its old path next, staged (X) or in the working tree (Y, after `git add -N`).
    const renamed = x === "R" || x === "C" || y === "R" || y === "C";
    const oldPath = renamed ? (parts[++i] ?? null) : null;
    if (x === "!") continue;
    if (x === "?") {
      unstaged.push({ status: "A", path, oldPath: null });
      continue;
    }
    if (x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D")) {
      conflicted.push({ status: "M", path, oldPath: null });
      continue;
    }
    if (x !== " ") staged.push({ status: statusLetter(x), path, oldPath: x === "R" || x === "C" ? oldPath : null });
    if (y !== " ") unstaged.push({ status: statusLetter(y), path, oldPath: y === "R" || y === "C" ? oldPath : null });
  }
  return { staged, unstaged, conflicted };
}

/** `git diff` without its three-way parts ("diff --cc", "* Unmerged path"), which the diff view can't read. */
export function withoutUnmerged(patch: string): string {
  if (!/^(diff --cc |\* Unmerged path )/m.test(patch)) return patch;
  return patch
    .split(/^(?=diff )/m)
    .filter((part) => !part.startsWith("diff --cc "))
    .join("")
    .replace(/^\* Unmerged path .*\r?\n?/gm, "");
}

/** MERGE_MSG → the commit box's summary and description (git's "# Conflicts:" comment lines left out). */
export function parseMergeMessage(text: string): { summary: string; description: string } {
  const lines = text.split(/\r?\n/).filter((l) => !l.startsWith("#"));
  return { summary: (lines[0] ?? "").trim(), description: lines.slice(1).join("\n").trim() };
}

/** The WIP row's counts: each path once, by what it looks like overall. Null when there's nothing to show. */
function summarize({ staged, unstaged, conflicted }: ReturnType<typeof parseStatus>, merging: boolean): WipSummary | null {
  const by = new Map<string, CommitFile["status"]>();
  for (const f of [...staged, ...unstaged, ...conflicted]) {
    const before = by.get(f.path);
    // Staged as new, then edited: still a new file. Deleted anywhere: deleted.
    by.set(f.path, f.status === "D" ? "D" : before === "A" || before === "D" ? before : f.status);
  }
  // A merge with nothing left to commit still shows the row: that's where it's finished or aborted.
  if (by.size === 0 && !merging) return null;
  const all = [...by.values()];
  const added = all.filter((s) => s === "A" || s === "C").length;
  const deleted = all.filter((s) => s === "D").length;
  return { files: by.size, added, deleted, modified: by.size - added - deleted, conflicts: conflicted.length, merging };
}

/** `Co-authored-by: Name <email>` trailers in a commit message, each email once, in message order. */
export function parseCoAuthors(message: string): CommitDetail["coAuthors"] {
  const seen = new Set<string>();
  const list: CommitDetail["coAuthors"] = [];
  for (const m of message.matchAll(/^[ \t]*co-authored-by:[ \t]*(.*?)[ \t]*<([^<>\s]+)>[ \t]*$/gim)) {
    const name = (m[1] ?? "").trim();
    const email = (m[2] ?? "").trim();
    if (!email || seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    list.push({ name: name || email, email, avatar: avatarId(email) });
  }
  return list;
}
