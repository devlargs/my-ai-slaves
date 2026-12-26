import { createHash, randomUUID } from "node:crypto";
import { copyFile, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { RecordedRun, Repo } from "@my-ai-slaves/shared";
import { runOn, scriptOn, shq } from "../remote/machine";
import { capPatch, PATCH_MAX_BYTES, tooLargeEntry, UNTRACKED_FILE_MAX_BYTES } from "./repo-git";

/** Untracked files snapshotted with their contents; any past this many are only compared by size (and date, here). */
const UNTRACKED_MAX = 2000;
/** Changed files that are too large (or too many) to diff: at most this many are listed. */
const LARGE_LISTED_MAX = 200;
/** Neither a run's start nor its end waits longer than this for a snapshot. */
const SNAPSHOT_TIMEOUT_MS = 30_000;
const START_FILE = "start.json";
/** Snapshot folders on an SSH host, relative to its $HOME. */
const REMOTE_DIR = ".my-ai-slaves/runs";

const CONFIG = ["core.quotePath=false", "core.splitIndex=false", "core.safecrlf=false", "core.fsmonitor=false", "advice.addEmbeddedRepo=false"].flatMap(
  (c) => ["-c", c],
);

/** The working tree at one moment. */
interface Snapshot {
  /** A git tree of every tracked and untracked file (in the snapshot folder's own object store). */
  tree: string;
  /** null in a repo without commits. */
  head: string | null;
  ref: string;
  /** Untracked files left out of the tree, with a signature that changes when they do. */
  large: Record<string, string>;
}

/** A run being recorded: written to the temp folder too, so a crash doesn't lose where it started. */
export interface RunStart extends Snapshot {
  taskId: string;
  repo: string;
  prompt: number;
  text: string;
  at: string;
  /** Epoch seconds, by the clock of the repo's machine. */
  seconds: number;
  /** The folder on this computer that holds `start.json` (and, for a local repo, the index and objects). */
  dir: string;
  /** The folder with the index and objects, on the repo's machine. */
  gitDir: string;
}

export type RunInfo = Pick<RunStart, "taskId" | "prompt" | "text" | "at">;

/**
 * Records what one run changed in a repo: the working tree is written as a git tree when the run starts
 * and when it ends, and the patch is the difference. Both trees go to a temp folder (its own index and
 * object store, which only borrows the repo's objects), so nothing in the repo is written.
 */
export class RunChanges {
  /** Per data folder, so a second copy of the app never picks up this one's runs. */
  private readonly root: string;

  constructor(dataDir: string) {
    this.root = join(tmpdir(), "my-ai-slaves-runs", createHash("sha256").update(resolve(dataDir)).digest("hex").slice(0, 16));
  }

  /** The repo as it is now, before the CLI starts; null (logged) when it can't be recorded. */
  async start(repo: Repo, info: RunInfo): Promise<RunStart | null> {
    return within(this.begin(repo, info), (late) => this.discard(repo.host, late)).catch((error: unknown) => {
      console.error(`[diff] ${info.taskId}: couldn't record its start: ${(error as Error).message}`);
      return null;
    });
  }

  /** What changed since `start`; null (logged) when it can't be worked out. The snapshot is deleted. */
  async finish(repo: Repo, start: RunStart): Promise<RecordedRun | null> {
    const work = this.compare(repo, start).finally(() => this.discard(repo.host, start));
    return within(work).catch((error: unknown) => {
      console.error(`[diff] ${start.taskId}: couldn't record its changes: ${(error as Error).message}`);
      return null;
    });
  }

  async discard(host: string | null, start: RunStart): Promise<void> {
    await rm(start.dir, { recursive: true, force: true }).catch(() => {});
    if (host) await scriptOn(host, `rm -rf ${shq(start.gitDir)}`).catch(() => {});
  }

  /** Runs whose end was never recorded: the app quit or crashed while they ran. */
  async leftovers(): Promise<RunStart[]> {
    const names = await readdir(this.root).catch(() => [] as string[]);
    const found = await Promise.all(
      names.map((name) =>
        readFile(join(this.root, name, START_FILE), "utf8").then(
          (text) => JSON.parse(text) as RunStart,
          () => null,
        ).catch(() => null),
      ),
    );
    return found.filter((s) => s !== null);
  }

  private async begin(repo: Repo, info: RunInfo): Promise<RunStart> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const dir = await mkdtemp(join(this.root, "run-"));
    let gitDir = dir;
    try {
      let seconds = Math.floor(Date.now() / 1000);
      if (repo.host) {
        const name = `run-${randomUUID()}`;
        // Folders a crash left behind go after two weeks.
        const out = await scriptOn(
          repo.host,
          `umask 077; mkdir -p "$HOME/${REMOTE_DIR}" && cd "$HOME/${REMOTE_DIR}" && ` +
            `{ find . -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} + 2>/dev/null; mkdir ${name} && cd ${name} && pwd && date +%s; }`,
        );
        const [path, now] = out.stdout.trim().split("\n");
        if (!path?.startsWith("/")) throw new Error("no snapshot folder on the host");
        gitDir = path;
        seconds = Number(now) || seconds;
      }
      const start: RunStart = { ...info, repo: repo.id, seconds, dir, gitDir, ...(await this.snapshot(repo, gitDir)) };
      await writeFile(join(dir, START_FILE), JSON.stringify(start), { mode: 0o600 });
      return start;
    } catch (error) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      if (gitDir !== dir && repo.host) await scriptOn(repo.host, `rm -rf ${shq(gitDir)}`).catch(() => {});
      throw error;
    }
  }

  /** git in the repo, writing only to the snapshot folder. */
  private async git(repo: Repo, gitDir: string, args: string[], opts: { input?: string; ok?: number[]; index?: string; capBytes?: number } = {}) {
    return runOn(repo.host, "git", [...CONFIG, ...args], repo.path, {
      extraEnv: snapshotEnv(gitDir, opts.index),
      okExitCodes: opts.ok,
      input: opts.input,
      capBytes: opts.capBytes,
    });
  }

  private async snapshot(repo: Repo, gitDir: string): Promise<Snapshot> {
    await this.borrow(repo, gitDir);
    const read = (args: string[]) => this.git(repo, gitDir, args).then((r) => r.stdout.trim(), () => "");
    const head = (await read(["rev-parse", "-q", "--verify", "HEAD"])) || null;
    const ref = (await read(["symbolic-ref", "--short", "-q", "HEAD"])) || head || "HEAD";
    // Exit code 1: a file that can't be read is left out, the rest is there.
    await this.git(repo, gitDir, ["add", "-u", "--ignore-errors"], { ok: [1] });
    const { small, large } = await this.untracked(repo, gitDir);
    if (small.length > 0) {
      await this.git(repo, gitDir, ["add", "--ignore-errors", "--pathspec-from-file=-", "--pathspec-file-nul"], { input: small.join("\0"), ok: [1] });
    }
    const tree = (await this.git(repo, gitDir, ["write-tree"])).stdout.trim();
    return { tree, head, ref, large };
  }

  /**
   * A fresh copy of the repo's index (so only files changed since git last looked are read) and an object
   * store that borrows the repo's. The copy keeps the index's date, rounded down: git reads files as new
   * as the index again, and a newer date would hide a change made in the same moment.
   */
  private async borrow(repo: Repo, gitDir: string): Promise<void> {
    if (repo.host) {
      const script =
        'd=$1; mkdir -p "$d/objects/info" && o=$(cd "$(git rev-parse --git-path objects)" && pwd) && ' +
        'printf "%s\\n" "$o" > "$d/objects/info/alternates" && i=$(git rev-parse --git-path index) && rm -f "$d/index" && ' +
        'if [ -f "$i" ]; then cp -p "$i" "$d/index"; fi';
      await runOn(repo.host, "sh", ["-c", script, "sh", gitDir], repo.path);
      return;
    }
    const out = await runOn(null, "git", ["rev-parse", "--git-path", "objects", "--git-path", "index"], repo.path);
    const [objects, index] = out.stdout.split(/\r?\n/).map((p) => resolve(repo.path, p)) as [string, string];
    await mkdir(join(gitDir, "objects", "info"), { recursive: true });
    await writeFile(join(gitDir, "objects", "info", "alternates"), `${objects.replaceAll("\\", "/")}\n`);
    const copy = join(gitDir, "index");
    await rm(copy, { force: true });
    const info = await stat(index).catch(() => null);
    if (!info) return; // nothing was ever added
    await copyFile(index, copy);
    const when = Math.floor(info.mtimeMs / 1000);
    await utimes(copy, when, when);
  }

  /** New files: the ones to snapshot, and a signature for each that is too large (or one too many). */
  private async untracked(repo: Repo, gitDir: string): Promise<{ small: string[]; large: Record<string, string> }> {
    const small: string[] = [];
    const large: Record<string, string> = {};
    const add = (path: string, size: number, signature: string) => {
      if (size > UNTRACKED_FILE_MAX_BYTES || small.length >= UNTRACKED_MAX) large[path] = signature;
      else small.push(path);
    };
    const list = ["ls-files", "--others", "--exclude-standard", "-z"];
    if (repo.host) {
      const sizes = 'for f do n=0; if [ -f "$f" ] && [ ! -L "$f" ]; then n=$(wc -c < "$f" 2>/dev/null); fi; printf "%s %s\\000" "$((n+0))" "$f"; done';
      const script = `git -c core.quotePath=false ${list.join(" ")} | xargs -0 sh -c ${shq(sizes)} sh`;
      const out = await runOn(repo.host, "sh", ["-c", script], repo.path, { extraEnv: snapshotEnv(gitDir) });
      for (const entry of out.stdout.split("\0")) {
        const space = entry.indexOf(" ");
        const path = entry.slice(space + 1);
        // A folder is another repo inside this one.
        if (space > 0 && !path.endsWith("/")) add(path, Number(entry.slice(0, space)), entry.slice(0, space));
      }
      return { small, large };
    }
    const paths = (await this.git(repo, gitDir, list)).stdout.split("\0").filter((p) => p && !p.endsWith("/"));
    for (let i = 0; i < paths.length; i += 64) {
      const batch = paths.slice(i, i + 64);
      const stats = await Promise.all(batch.map((p) => lstat(join(repo.path, p)).catch(() => null)));
      batch.forEach((path, n) => {
        const s = stats[n];
        if (s) add(path, s.isFile() ? s.size : 0, `${s.size} ${s.mtimeMs}`);
      });
    }
    return { small, large };
  }

  private async compare(repo: Repo, start: RunStart): Promise<RecordedRun> {
    const end = await this.snapshot(repo, start.gitDir);
    const from = await this.withoutPulled(repo, start, end).catch((error: unknown) => {
      console.error(`[diff] ${start.taskId}: pulled commits not left out: ${(error as Error).message}`);
      return start.tree;
    });
    const out = await this.git(repo, start.gitDir, ["diff", "--no-color", "--no-ext-diff", from, end.tree, "--"], { capBytes: PATCH_MAX_BYTES + 1 });
    const tracked = capPatch(out.stdout, PATCH_MAX_BYTES, out.truncated === true);
    const changed = Object.keys(end.large).filter((path) => start.large[path] !== end.large[path]);
    const truncated = tracked.truncated || changed.length > LARGE_LISTED_MAX;
    return {
      at: start.at,
      prompt: start.prompt,
      text: start.text,
      ref: end.ref,
      startedOn: start.head ? { ref: start.ref, commit: start.head } : null,
      patch: tracked.patch + changed.slice(0, LARGE_LISTED_MAX).map(tooLargeEntry).join(""),
      ...(truncated ? { truncated } : {}),
    };
  }

  /**
   * The start tree, with the commits the run only brought in (a pull, a switch to another branch) already
   * applied: older than the run, so not its work. A path that had uncommitted changes keeps its start version.
   */
  private async withoutPulled(repo: Repo, start: RunStart, end: Snapshot): Promise<string> {
    if (!start.head || !end.head || start.head === end.head) return start.tree;
    const git = (args: string[]) => this.git(repo, start.gitDir, args).then((r) => r.stdout);
    const isAncestor = (a: string, b: string) => git(["merge-base", "--is-ancestor", a, b]).then(() => true, () => false);
    // Commit dates are whole seconds: one from the second the run started in counts as the run's.
    const older = ["rev-list", "--max-count=1", `--min-age=${start.seconds - 1}`];
    // Switched away: the branch it started on still has its commits (an amend or a rebase moved them instead).
    const switched =
      end.ref !== start.ref && !(await isAncestor(start.head, end.head)) && (await isAncestor(start.head, `refs/heads/${start.ref}`));
    let pulled = (await git([...older, end.head, `^${start.head}`])).trim();
    if (!pulled && switched) pulled = (await git([...older, end.head])).trim();
    if (!pulled) return start.tree;
    const base = switched ? start.head : (await git(["merge-base", start.head, pulled])).trim();

    const raw = ["diff-tree", "-r", "-z", "--no-renames"];
    const dirty = new Set((await git([...raw, "--name-only", base, start.tree])).split("\0").filter(Boolean));
    const fields = (await git([...raw, "--raw", "--no-abbrev", base, pulled])).split("\0");
    const removed: string[] = [];
    const written: string[] = [];
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const [, mode, , hash] = (fields[i] as string).split(" ");
      const path = fields[i + 1] as string;
      if (dirty.has(path)) continue;
      (mode === "000000" ? removed : written).push(`${mode === "000000" ? "0" : mode} ${hash}\t${path}\0`);
    }
    if (removed.length + written.length === 0) return start.tree;
    const index = "pulled-index";
    await this.git(repo, start.gitDir, ["read-tree", start.tree], { index });
    // Removals first: a file may have become a folder.
    await this.git(repo, start.gitDir, ["update-index", "-z", "--index-info"], { index, input: [...removed, ...written].join("") });
    return (await this.git(repo, start.gitDir, ["write-tree"], { index })).stdout.trim();
  }
}

/** Adds a run to a task's recorded ones; a run that changed nothing only stays while it is its prompt's only one. */
export function addRun(runs: RecordedRun[], run: RecordedRun): RecordedRun[] {
  const empty = (r: RecordedRun) => !r.patch.trim();
  if (empty(run) && runs.some((r) => r.prompt === run.prompt && r.text === run.text)) return runs;
  return [...runs.filter((r) => !(empty(r) && r.prompt === run.prompt && r.text === run.text)), run];
}

/** The run a diff opens on: the latest that changed something, else the latest. */
export function defaultRun(runs: RecordedRun[]): number {
  const changed = runs.findLastIndex((r) => r.patch.trim());
  return changed >= 0 ? changed : runs.length - 1;
}

function snapshotEnv(gitDir: string, index = "index"): Record<string, string> {
  return {
    GIT_INDEX_FILE: `${gitDir}/${index}`,
    GIT_OBJECT_DIRECTORY: `${gitDir}/objects`,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_LITERAL_PATHSPECS: "1",
  };
}

/** Rejects when `work` takes too long; what it still makes then goes to `late`. */
function within<T>(work: Promise<T>, late?: (value: T) => Promise<void>): Promise<T> {
  return new Promise((resolvePromise, reject) => {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      reject(new Error(`took longer than ${SNAPSHOT_TIMEOUT_MS / 1000} s`));
    }, SNAPSHOT_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        if (over) void late?.(value);
        else resolvePromise(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
