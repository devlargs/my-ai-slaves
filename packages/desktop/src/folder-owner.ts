import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { localMachineName } from "@my-ai-slaves/shared";

// Which computer a data folder belongs to. A data folder can live on a synced drive (Google Drive,
// OneDrive, iCloud, Dropbox), but only one computer may use it: the queue, the CLI logins
// (cli-config/), the Firebase login and this machine's cloud sync id are all in it, so two computers
// opening the same folder overwrite each other's logins and both believe they are the same machine.
// `machine.json` in the folder names the install that uses it; another install is asked first.

export const OWNER_FILE = "machine.json";

export interface FolderOwner {
  /** Random id of the desktop install (kept in <userData>/desktop.json, so per computer and user). */
  installId: string;
  /** The computer's own name (its hostname). */
  name: string;
  platform: string;
  updatedAt: string;
}

export interface ThisInstall {
  installId: string;
  hostname: string;
  platform: string;
}

export type OwnerCheck =
  /** Nobody else uses the folder: start. `claim` = the owner file isn't there yet, write it. */
  | { kind: "mine"; claim: boolean }
  /** Another computer uses it: ask before starting. `label` is e.g. "macbook (Mac)". */
  | { kind: "other"; label: string };

export function newInstallId(): string {
  return randomUUID();
}

/** "macbook (Mac)": the computer's own name and its kind, as the Cloud sync machine list shows it. */
export function ownerLabel(name: string, platform: string): string {
  const kind = localMachineName(platform);
  const host = name.split(".")[0]?.trim() ?? "";
  return host ? `${host} (${kind})` : kind;
}

async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    const parsed = JSON.parse(await fs.promises.readFile(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Who uses `dataDir`. A folder from before this check has no owner file: it counts as another
 * computer's only when its cloud sync state was clearly made on another kind of computer (cloud.json
 * says "Mac" and this is a PC, say), so a folder that was always used here starts without a question.
 */
export async function checkFolderOwner(dataDir: string, me: ThisInstall): Promise<OwnerCheck> {
  const owner = await readJson(path.join(dataDir, OWNER_FILE));
  if (owner && typeof owner.installId === "string") {
    if (owner.installId === me.installId) return { kind: "mine", claim: false };
    const name = typeof owner.name === "string" ? owner.name : "";
    const platform = typeof owner.platform === "string" ? owner.platform : "";
    return { kind: "other", label: ownerLabel(name, platform) };
  }
  const cloud = await readJson(path.join(dataDir, "cloud.json"));
  const kind = typeof cloud?.machineName === "string" ? cloud.machineName : "";
  if ((kind === "Mac" || kind === "PC") && kind !== localMachineName(me.platform)) {
    const active = cloud?.activeMachine as { machineId?: unknown; name?: unknown } | null | undefined;
    const label = active && active.machineId === cloud?.machineId && typeof active.name === "string" && active.name ? active.name : kind;
    return { kind: "other", label };
  }
  return { kind: "mine", claim: true };
}

/** Marks `dataDir` as this install's (atomically: a temp file renamed over the old one). */
export async function claimFolder(dataDir: string, me: ThisInstall, now = new Date()): Promise<void> {
  const owner: FolderOwner = { installId: me.installId, name: me.hostname, platform: me.platform, updatedAt: now.toISOString() };
  await fs.promises.mkdir(dataDir, { recursive: true });
  const file = path.join(dataDir, OWNER_FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(tmp, `${JSON.stringify(owner, null, 2)}\n`);
  await fs.promises.rename(tmp, file);
}
