import { type FSWatcher, watch } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import type { Repo } from "@my-ai-slaves/shared";

/** Changes within this long of each other are one refresh (a commit or a rebase writes many files). */
export const REPO_CHANGE_DEBOUNCE_MS = 300;

interface Watch {
  refs: number;
  watchers: FSWatcher[];
  timer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
}

/** Where a checkout keeps its git data: `.git`, or the folder a `.git` file points to (a submodule, a linked worktree). */
export async function gitDirs(path: string): Promise<{ gitDir: string; commonDir: string } | null> {
  const dotGit = join(path, ".git");
  const info = await stat(dotGit).catch(() => null);
  if (!info) return null;
  let gitDir = dotGit;
  if (info.isFile()) {
    const match = /^gitdir:\s*(.+)$/m.exec(await readFile(dotGit, "utf8").catch(() => ""));
    if (!match?.[1]) return null;
    const target = match[1].trim();
    gitDir = isAbsolute(target) ? target : resolve(path, target);
  }
  // A linked worktree keeps its branches in the main repo's git folder.
  const common = (await readFile(join(gitDir, "commondir"), "utf8").catch(() => "")).trim();
  const commonDir = common ? (isAbsolute(common) ? common : resolve(gitDir, common)) : gitDir;
  return { gitDir, commonDir };
}

/** Git's own lock files come and go around every write: the write they guard is what counts. */
const ignored = (name: string | null) => name !== null && (name.endsWith(".lock") || name === "objects");

/**
 * Watches a local repo's git data (HEAD, the index, branches, tags, stashes, a merge or rebase in
 * progress) while its commit graph is open, so a commit, checkout or pull made outside the app (a
 * terminal, another tool, a task's agent) shows without pressing Refresh. Only the git folder is
 * watched, never the working tree (no build output or node_modules churn); one set of watchers per
 * repo however many windows have it open, and none at all while no graph is open. SSH repos aren't
 * watched (the page refreshes them when its window comes to the front).
 */
export class RepoWatcher {
  private readonly watches = new Map<string, Watch>();

  constructor(
    private readonly getRepo: (repoId: string) => Promise<Repo>,
    private readonly onChange: (repoId: string) => void,
    private readonly debounceMs = REPO_CHANGE_DEBOUNCE_MS,
  ) {}

  /** Starts watching (or adds one more viewer). The returned function stops it once every viewer has. */
  async acquire(repoId: string): Promise<() => void> {
    let entry = this.watches.get(repoId);
    if (entry) entry.refs++;
    else {
      entry = { refs: 1, watchers: [], timer: null, closed: false };
      this.watches.set(repoId, entry);
      await this.start(repoId, entry);
    }
    const watched = entry;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--watched.refs > 0) return;
      this.close(watched);
      if (this.watches.get(repoId) === watched) this.watches.delete(repoId);
    };
  }

  /** Whether a repo's git folder is being watched now (tests). */
  watching(repoId: string): boolean {
    return (this.watches.get(repoId)?.watchers.length ?? 0) > 0;
  }

  closeAll(): void {
    for (const entry of this.watches.values()) this.close(entry);
    this.watches.clear();
  }

  private close(entry: Watch): void {
    entry.closed = true;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    for (const w of entry.watchers) w.close();
    entry.watchers = [];
  }

  private async start(repoId: string, entry: Watch): Promise<void> {
    const repo = await this.getRepo(repoId).catch(() => null);
    if (!repo || repo.host) return;
    const dirs = await gitDirs(repo.path);
    if (!dirs || entry.closed) return;
    const changed = (name: string | Buffer | null) => {
      if (entry.closed || ignored(name === null ? null : String(name))) return;
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => {
        entry.timer = null;
        if (!entry.closed) this.onChange(repoId);
      }, this.debounceMs);
    };
    // The git folder's own files (HEAD, index, packed-refs, MERGE_HEAD…), and every ref below refs/.
    const targets: [string, boolean][] = [[dirs.gitDir, false], [join(dirs.commonDir, "refs"), true]];
    if (dirs.commonDir !== dirs.gitDir) targets.push([dirs.commonDir, false]);
    for (const [dir, recursive] of targets) {
      try {
        const w = watch(dir, { recursive, persistent: false }, (_event, name) => changed(name));
        // A folder removed or unreadable: stop that one quietly (Refresh still works).
        w.on("error", () => w.close());
        entry.watchers.push(w);
      } catch {
        // Not watchable here: the graph still refreshes on Refresh and when the window comes back.
      }
    }
  }
}
