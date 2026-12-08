/**
 * How much the data folder uses (Settings → Desktop app). Sizes come from lstat only: no file is opened
 * or read (cli-config included) and links are not followed, so a link to a big folder costs nothing.
 * Placeholders of a cloud drive's online-only files report their full size without being downloaded.
 */
import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { DataFolderUsage } from "@my-ai-slaves/shared";

interface Tally {
  bytes: number;
  files: number;
}

/** Limits how many lstat/readdir calls are in flight, so a big folder doesn't exhaust file handles. */
function limiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

async function tallyDir(dir: string, limit: ReturnType<typeof limiter>): Promise<Tally> {
  const entries = await limit(() => readdir(dir, { withFileTypes: true })).catch(() => [] as Dirent[]);
  const parts = await Promise.all(entries.map((e) => tallyEntry(join(dir, e.name), e, limit)));
  return parts.reduce((a, b) => ({ bytes: a.bytes + b.bytes, files: a.files + b.files }), { bytes: 0, files: 0 });
}

async function tallyEntry(path: string, entry: Dirent, limit: ReturnType<typeof limiter>): Promise<Tally> {
  if (entry.isSymbolicLink()) return { bytes: 0, files: 0 };
  if (entry.isDirectory()) return tallyDir(path, limit);
  if (!entry.isFile()) return { bytes: 0, files: 0 };
  const st = await limit(() => lstat(path)).catch(() => null);
  return st ? { bytes: st.size, files: 1 } : { bytes: 0, files: 0 };
}

/** The cloud drive a folder is inside, from its path (macOS and Windows), or null. */
export function cloudDriveOf(path: string): string | null {
  const p = `${path.replace(/\\/g, "/").toLowerCase()}/`;
  if (/\/library\/cloudstorage\/googledrive-/.test(p) || /\/(google drive|my drive|googledrive)\//.test(p)) return "Google Drive";
  if (/\/library\/mobile documents\//.test(p) || /\/icloud ?drive\//.test(p)) return "iCloud Drive";
  if (/\/library\/cloudstorage\/onedrive/.test(p) || /\/onedrive( - [^/]*)?\//.test(p)) return "OneDrive";
  if (/\/library\/cloudstorage\/dropbox/.test(p) || /\/dropbox( \([^/]*\))?\//.test(p)) return "Dropbox";
  if (/\/library\/cloudstorage\/box/.test(p) || /^[a-z]:\/users\/[^/]+\/box\//.test(p)) return "Box";
  return null;
}

export async function measureDataFolder(root: string): Promise<DataFolderUsage> {
  const limit = limiter(32);
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [] as Dirent[]);
  const items = await Promise.all(
    entries
      .filter((e) => !e.isSymbolicLink() && (e.isFile() || e.isDirectory()))
      .map(async (e) => ({ name: e.name, dir: e.isDirectory(), ...(await tallyEntry(join(root, e.name), e, limit)) })),
  );
  items.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  return {
    bytes: items.reduce((n, i) => n + i.bytes, 0),
    files: items.reduce((n, i) => n + i.files, 0),
    items,
    cloudDrive: cloudDriveOf(root),
    measuredAt: new Date().toISOString(),
  };
}
