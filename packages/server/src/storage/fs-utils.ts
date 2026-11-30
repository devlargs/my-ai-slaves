import { access, mkdir, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { formatFileStamp } from "@my-ai-slaves/shared";

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

export const consoleLogger: Logger = {
  info: (m) => console.log(`[data] ${m}`),
  warn: (m) => console.warn(`[data] ${m}`),
};

/** Pretty JSON exactly as it is stored on disk: 2-space indent, trailing newline. */
export function toPrettyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Write to `<file>.tmp`, fsync, then rename over `file`. A crash leaves the old file intact. */
export async function writeFileAtomic(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const handle = await open(tmp, "w");
  try {
    await handle.writeFile(content, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await renameRetrying(tmp, file);
}

/** Codes Windows gives a rename while another program (a sync client, antivirus, an editor) holds the target open. */
const BUSY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const RENAME_TRIES = 10;

/** `rename`, retried with a short backoff (about 1.5 s in all) while the target is held open by another program. */
export async function renameRetrying(
  from: string,
  to: string,
  tries = RENAME_TRIES,
  doRename: (from: string, to: string) => Promise<void> = rename,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await doRename(from, to);
      return;
    } catch (error) {
      if (attempt >= tries || !BUSY_CODES.has((error as NodeJS.ErrnoException).code ?? "")) throw error;
      await new Promise((r) => setTimeout(r, Math.min(25 * 2 ** (attempt - 1), 250)));
    }
  }
}

/** Remove a `<file>.tmp` left behind by a crash mid-write. */
export async function removeStaleTmp(file: string): Promise<void> {
  await rm(`${file}.tmp`, { force: true });
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** `<file>.<tag>-<timestamp>`, suffixed -2, -3… if that name is taken. */
export async function freeBackupName(file: string, tag: string, now: Date): Promise<string> {
  const base = `${file}.${tag}-${formatFileStamp(now)}`;
  let target = base;
  for (let n = 2; await exists(target); n++) target = `${base}-${n}`;
  return target;
}

/** Move `file` to `<file>.corrupt-<timestamp>` (suffixing -2, -3… if taken). Returns the new path. */
export async function backupCorrupt(file: string, now: Date): Promise<string> {
  const target = await freeBackupName(file, "corrupt", now);
  await rename(file, target);
  return target;
}

export function isNotFound(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
}
