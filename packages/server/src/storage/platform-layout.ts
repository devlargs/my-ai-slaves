import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Account,
  antigravitySettings,
  type AccountsFile,
  type PlatformAccountsFile,
  type PlatformKey,
  type PlatformReposFile,
  type PlatformSettingsFile,
  platformKey,
  type ReposFile,
  type SettingsFile,
} from "@my-ai-slaves/shared";
import type { JsonStore, LoadOutcome } from "./json-store";

/**
 * One data folder shared by a Mac and a PC (e.g. on Google Drive). The platform that used it first
 * keeps the folder's files exactly as they are; every other platform keeps what only makes sense on
 * it (repo paths, CLI commands, subscription logins and status, cloud sync id and Firebase login) in
 * `.data/<platform>/` (see packages/shared/src/schemas/platform.ts). A folder only one platform ever
 * opened has no such folder and no new file.
 */
export interface PlatformLayout {
  here: PlatformKey;
  root: PlatformKey;
  /** `.data/<platform>/` when this platform isn't the folder's own, else null. */
  ownDir: string | null;
  /**
   * platforms.json should record the root: it had to be worked out and isn't this platform, or the
   * folder is new (nothing in it yet), so the platform creating it is its root from the start.
   */
  record: boolean;
}

async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The platform a path is written for: `C:\…` / `\\server\…` → windows, `/Users/…` → mac, `/home/…` → linux. */
export function pathPlatform(path: string): PlatformKey | null {
  if (/^([a-z]:[\\/]|[\\/]{2})/i.test(path)) return "windows";
  if (path.startsWith("/Users/") || path.startsWith("/Volumes/")) return "mac";
  if (path.startsWith("/home/")) return "linux";
  return null;
}

/** The files every start creates: a folder with none of them has never been used. */
const FIRST_FILES = ["settings.json", "accounts.json", "repos.json", "queue.json"];

const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

/**
 * Which platform the folder is: platforms.json if it says; a new folder is this platform's (and says
 * so in platforms.json at once, so a second platform opening it later never takes it over); else the
 * platform its first local subscription was added on (the separator in its `configDir`, written once
 * and never synced), else the computer its cloud sync was set up on (cloud.json's "Mac" / "PC"), else
 * what its local repo paths look like, else this one.
 */
export async function resolvePlatformLayout(dataDir: string, platform: NodeJS.Platform): Promise<PlatformLayout> {
  const here = platformKey(platform);
  const done = (root: PlatformKey, record: boolean): PlatformLayout => ({
    here,
    root,
    ownDir: root === here ? null : join(dataDir, here),
    record: record && root !== here,
  });

  const recorded = (await readJson(join(dataDir, "platforms.json")))?.root;
  if (recorded === "mac" || recorded === "windows" || recorded === "linux") return done(recorded, false);

  const used = await Promise.all(FIRST_FILES.map((f) => exists(join(dataDir, f))));
  if (!used.some(Boolean)) return { ...done(here, false), record: true };

  const repos = (await readJson(join(dataDir, "repos.json")))?.repos;
  const votes = new Map<PlatformKey, number>();
  if (Array.isArray(repos)) {
    for (const r of repos as { path?: unknown; host?: unknown }[]) {
      if (r?.host || typeof r?.path !== "string") continue;
      const p = pathPlatform(r.path);
      if (p) votes.set(p, (votes.get(p) ?? 0) + 1);
    }
  }
  const top = [...votes].sort((a, b) => b[1] - a[1])[0];

  const creator = accountsPlatform((await readJson(join(dataDir, "accounts.json")))?.accounts, here, votes);
  if (creator) return done(creator, true);
  // cloud.json comes after: while both computers still used the top-level files, the last to sign in renamed it.
  const kind = (await readJson(join(dataDir, "cloud.json")))?.machineName;
  if (kind === "Mac") return done("mac", true);
  if (kind === "PC") return done("windows", true);
  if (top) return done(top[0], true);
  return done(here, false);
}

/**
 * The platform the folder's first local subscription was added on: its `configDir` is
 * `join("cli-config", id)`, so `cli-config\\id` on a PC and `cli-config/id` on a Mac or Linux.
 * `/` can't tell a Mac from Linux: this one if it is either, else whichever the repo paths say, else Mac.
 */
export function accountsPlatform(accounts: unknown, here: PlatformKey, votes = new Map<PlatformKey, number>()): PlatformKey | null {
  if (!Array.isArray(accounts)) return null;
  for (const a of accounts as { configDir?: unknown; host?: unknown }[]) {
    if (a?.host || typeof a?.configDir !== "string" || !a.configDir) continue;
    const absolute = pathPlatform(a.configDir);
    if (absolute) return absolute;
    if (a.configDir.includes("\\")) return "windows";
    if (!a.configDir.includes("/")) continue;
    if (here !== "windows") return here;
    return (votes.get("linux") ?? 0) > (votes.get("mac") ?? 0) ? "linux" : "mac";
  }
  return null;
}

/** What a store exposes to the services (a JsonStore, or one of the platform views below). */
export interface DataFile<T> {
  readonly file: string;
  load(): Promise<LoadOutcome>;
  read(): Promise<T>;
  // biome-ignore lint/suspicious/noConfusingVoidType: same signature as JsonStore.update
  update(mutator: (draft: T) => T | void): Promise<T>;
}

/**
 * A shared file seen through this platform's own part: reads put this platform's values in, writes
 * keep them in the platform file and leave the shared file's values (the other platform's) alone.
 */
class PlatformView<T, O> implements DataFile<T> {
  constructor(
    private readonly shared: JsonStore<T>,
    private readonly own: JsonStore<O>,
    /** The shared content with this platform's values put in (`shared` is a copy, may be edited). */
    private readonly apply: (shared: T, own: O) => T,
    /** After an edit of `merged`: this platform's values go into `own`, `shared` gets back `before`'s. */
    private readonly split: (merged: T, before: T, own: O) => { shared: T; own: O },
  ) {}

  get file(): string {
    return this.shared.file;
  }

  async load(): Promise<LoadOutcome> {
    await this.own.load();
    return this.shared.load();
  }

  async read(): Promise<T> {
    const [shared, own] = await Promise.all([this.shared.read(), this.own.read()]);
    return this.apply(shared, own);
  }

  /** Updates run one at a time: each reads `own` only once the one before has written it. */
  private chain: Promise<unknown> = Promise.resolve();

  // biome-ignore lint/suspicious/noConfusingVoidType: same signature as JsonStore.update
  update(mutator: (draft: T) => T | void): Promise<T> {
    const run = this.chain.then(() => this.updateNow(mutator));
    this.chain = run.catch(() => undefined);
    return run;
  }

  // biome-ignore lint/suspicious/noConfusingVoidType: same signature as JsonStore.update
  private async updateNow(mutator: (draft: T) => T | void): Promise<T> {
    const own = await this.own.read();
    let merged: T | undefined;
    let nextOwn: O = own;
    await this.shared.update((draft) => {
      const before = structuredClone(draft);
      const view = this.apply(draft, own);
      const result = mutator(view);
      merged = result === undefined ? view : result;
      const parts = this.split(structuredClone(merged), before, structuredClone(own));
      nextOwn = parts.own;
      return parts.shared;
    });
    if (JSON.stringify(nextOwn) !== JSON.stringify(own)) await this.own.update(() => nextOwn);
    return this.apply(await this.shared.read(), await this.own.read());
  }
}

/** Repos: `path` of each local repo is this platform's (a repo first added here keeps its path in the shared file too). */
export function reposView(shared: JsonStore<ReposFile>, own: JsonStore<PlatformReposFile>): DataFile<ReposFile> {
  return new PlatformView(
    shared,
    own,
    (file, mine) => {
      for (const r of file.repos) if (!r.host && mine.paths[r.id]) r.path = mine.paths[r.id] as string;
      return file;
    },
    (merged, before, mine) => {
      const old = new Map(before.repos.map((r) => [r.id, r]));
      const paths: Record<string, string> = {};
      for (const r of merged.repos) {
        const prev = old.get(r.id);
        if (r.host) {
          // SSH repos keep one shared path, as with cloud sync.
          continue;
        }
        if (prev && !prev.host) {
          if (r.path !== prev.path || mine.paths[r.id]) paths[r.id] = r.path;
          r.path = prev.path;
        } else {
          // New here: the shared file needs a path too; this platform's is the only one there is.
          paths[r.id] = r.path;
        }
      }
      return { shared: merged, own: { ...mine, paths } };
    },
  );
}

const STATE_FIELDS = ["status", "limitedUntil", "lastLimitReason"] as const;

/** Accounts: login / limit status is this platform's (its own cli-config login). */
export function accountsView(shared: JsonStore<AccountsFile>, own: JsonStore<PlatformAccountsFile>): DataFile<AccountsFile> {
  return new PlatformView(
    shared,
    own,
    (file, mine) => {
      for (const a of file.accounts) {
        const s = mine.accounts[a.id];
        if (a.host) continue; // a remote account's status is the server's, the same from every computer
        a.status = s?.status ?? "unknown";
        a.limitedUntil = s?.limitedUntil ?? null;
        a.lastLimitReason = s?.lastLimitReason ?? null;
      }
      return file;
    },
    (merged, before, mine) => {
      const old = new Map(before.accounts.map((a) => [a.id, a]));
      const accounts: PlatformAccountsFile["accounts"] = {};
      for (const a of merged.accounts) {
        if (a.host) continue;
        accounts[a.id] = { status: a.status, limitedUntil: a.limitedUntil, lastLimitReason: a.lastLimitReason };
        const prev = old.get(a.id);
        if (prev) for (const f of STATE_FIELDS) (a as Record<(typeof STATE_FIELDS)[number], unknown>)[f] = (prev as Account)[f];
      }
      return { shared: merged, own: { ...mine, accounts } };
    },
  );
}

const PROVIDERS = ["claude-code", "cursor-agent"] as const;
const DEFAULT_BINARY = { "claude-code": "claude", "cursor-agent": "agent", antigravity: "agy" } as const;

/** Settings: the CLI commands are this platform's (a Mac's /opt/homebrew/bin/claude means nothing on a PC). */
export function settingsView(
  shared: JsonStore<SettingsFile>,
  own: JsonStore<PlatformSettingsFile>,
  here: PlatformKey,
): DataFile<SettingsFile> {
  // The shared command is kept when it is a bare command (`claude`) or a path for this platform.
  const usable = (binary: string) => !/[\\/]/.test(binary) || pathPlatform(binary) === here || (here !== "windows" && binary.startsWith("/"));
  return new PlatformView(
    shared,
    own,
    (file, mine) => {
      for (const p of PROVIDERS) {
        const binary = mine.binaries[p] ?? (usable(file.providers[p].binary) ? file.providers[p].binary : DEFAULT_BINARY[p]);
        file.providers[p].binary = binary;
      }
      // Antigravity's settings are optional (older files have none): only there once saved.
      const gemini = file.providers.antigravity;
      if (gemini) gemini.binary = mine.binaries.antigravity ?? (usable(gemini.binary) ? gemini.binary : DEFAULT_BINARY.antigravity);
      else if (mine.binaries.antigravity) file.providers.antigravity = { ...antigravitySettings(file), binary: mine.binaries.antigravity };
      return file;
    },
    (merged, before, mine) => {
      const binaries = { ...mine.binaries };
      for (const p of PROVIDERS) {
        const value = merged.providers[p].binary;
        const sharedWas = before.providers[p].binary;
        const shown = mine.binaries[p] ?? (usable(sharedWas) ? sharedWas : DEFAULT_BINARY[p]);
        if (value !== shown || mine.binaries[p]) binaries[p] = value;
        merged.providers[p].binary = sharedWas;
      }
      const gemini = merged.providers.antigravity;
      if (gemini) {
        const sharedWas = before.providers.antigravity?.binary ?? DEFAULT_BINARY.antigravity;
        const shown = mine.binaries.antigravity ?? (usable(sharedWas) ? sharedWas : DEFAULT_BINARY.antigravity);
        if (gemini.binary !== shown || mine.binaries.antigravity) binaries.antigravity = gemini.binary;
        gemini.binary = sharedWas;
      }
      return { shared: merged, own: { ...mine, binaries } };
    },
  );
}
