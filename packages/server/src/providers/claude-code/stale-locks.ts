import { lstat, mkdir, readdir, rename, rm, rmdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

/**
 * Claude Code's own lock folders in a local account's CLAUDE_CONFIG_DIR. It takes `.oauth_refresh.lock`
 * before refreshing its OAuth token; on a cloud drive (Google Drive's File Provider mount) such a
 * folder can get stuck: it lists as empty but `rmdir` fails, so Claude never takes the lock again,
 * never refreshes the token, and every run gets a 401. Only these names are ever touched.
 */
export const CLAUDE_LOCK_NAMES = [".oauth_refresh.lock", ".storage-write.lock"] as const;

/** A lock held this long by nothing running is stuck (a live one is renewed every few seconds). */
export const STALE_LOCK_MS = 60_000;

/** Where stuck locks are moved to: beside the account folders, on the same drive (a rename can't cross drives). */
export const STALE_LOCKS_DIR = ".stale-locks";

/** The lock paths Claude uses for this config folder: the two inside it and `<configDir>.lock` beside it. */
export function claudeLockPaths(configDir: string): string[] {
  const dir = configDir.replace(/[\\/]+$/, "");
  return [...CLAUDE_LOCK_NAMES.map((name) => join(dir, name)), `${dir}.lock`];
}

/**
 * Moves aside every Claude lock of this config folder that is older than `maxAgeMs` (`rmdir` can fail
 * on cloud drives where a rename works), then deletes what it can. Returns the names it cleared.
 * Never throws, never reads anything inside a lock or the config folder (no credential file).
 */
export async function clearStaleClaudeLocks(configDir: string, now = Date.now(), maxAgeMs = STALE_LOCK_MS): Promise<string[]> {
  const dir = configDir.replace(/[\\/]+$/, "");
  const parked = join(dirname(dir), STALE_LOCKS_DIR);
  const cleared: string[] = [];
  for (const lock of claudeLockPaths(dir)) {
    const stat = await lstat(lock).catch(() => null);
    if (!stat || now - stat.mtimeMs < maxAgeMs) continue;
    const name = lock === `${dir}.lock` ? basename(lock) : `${basename(dir)}${basename(lock)}`;
    try {
      await mkdir(parked, { recursive: true });
      await rename(lock, join(parked, `${name}-${now}-${Math.random().toString(36).slice(2, 8)}`));
    } catch {
      // Couldn't be moved: deleting it in place is the last try.
      try {
        await rm(lock, { recursive: true, force: true });
      } catch {
        continue;
      }
      if (await lstat(lock).catch(() => null)) continue;
    }
    cleared.push(basename(lock));
  }
  await sweep(parked);
  return cleared;
}

/** Deletes what was moved aside (now or before) where the drive allows it; what it won't stays there, harmless. */
async function sweep(parked: string): Promise<void> {
  const entries = await readdir(parked).catch(() => null);
  if (!entries) return;
  for (const entry of entries) await rm(join(parked, entry), { recursive: true, force: true }).catch(() => {});
  await rmdir(parked).catch(() => {});
}
