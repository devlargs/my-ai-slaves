import fs from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import { app, type BrowserWindow, dialog } from "electron";
import { checkFolderOwner, claimFolder, newInstallId, type ThisInstall } from "./folder-owner";

// Which folder the app keeps its data in (settings.json, accounts.json, repos.json, queue.json,
// knowledge/, activity/, attachments/, cli-config/). Picked on first launch and remembered in
// <userData>/desktop.json, so it can be any folder: the .data of a checkout, Documents, a synced
// drive. Changing it later restarts the app on the new folder; nothing is moved or copied.
// One computer per folder, though: a folder another computer uses (machine.json, folder-owner.ts)
// is only opened after you say so.

const DATA_FILES = ["settings.json", "accounts.json", "repos.json", "queue.json", "prompts.json"];
const SUBFOLDER_NAME = "My AI Slaves";

interface DesktopConfig {
  dataDir?: string;
  /** This install's id, made on first use: the owner named in the data folder's machine.json. */
  installId?: string;
}

function configFile(): string {
  return path.join(app.getPath("userData"), "desktop.json");
}

async function readConfig(): Promise<DesktopConfig> {
  try {
    const parsed = JSON.parse(await fs.promises.readFile(configFile(), "utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as DesktopConfig) : {};
  } catch {
    return {};
  }
}

async function writeConfig(config: DesktopConfig): Promise<void> {
  await fs.promises.mkdir(path.dirname(configFile()), { recursive: true });
  const tmp = `${configFile()}.tmp`;
  await fs.promises.writeFile(tmp, `${JSON.stringify(config, null, 2)}\n`);
  await fs.promises.rename(tmp, configFile());
}

async function exists(dir: string): Promise<boolean> {
  try {
    await fs.promises.access(dir);
    return true;
  } catch {
    return false;
  }
}

/** True when `dir` already holds this app's data. */
export function looksLikeDataFolder(entries: readonly string[]): boolean {
  return entries.some((name) => DATA_FILES.includes(name));
}

/** Entries that don't count when deciding whether a folder is empty. */
export function meaningfulEntries(entries: readonly string[]): string[] {
  return entries.filter((name) => name !== ".DS_Store" && name !== "Thumbs.db" && name !== "desktop.ini");
}

async function listDir(dir: string): Promise<string[]> {
  try {
    return await fs.promises.readdir(dir);
  } catch {
    return [];
  }
}

/** The saved data folder, or null when none is saved yet (or it was set by SLAVES_DATA_DIR). */
export async function savedDataFolder(): Promise<string | null> {
  return (await readConfig()).dataDir ?? null;
}

/**
 * Asks for a folder and returns the data folder to use, or null when cancelled. A folder that
 * already holds this app's data, or is empty, is used as is; a folder with other things in it gets
 * a "My AI Slaves" folder inside it (unless the user says otherwise), so the JSON files don't end
 * up mixed with their documents.
 */
async function pickFolder(parent: BrowserWindow | null, current: string | null): Promise<string | null> {
  for (;;) {
    const options: Electron.OpenDialogOptions = {
      title: "Choose the data folder",
      buttonLabel: "Use This Folder",
      message: "Choose where My AI Slaves keeps its data. Pick an existing data folder to keep using it.",
      defaultPath: current ?? app.getPath("documents"),
      // A checkout's data folder is `.data`, which macOS hides by default.
      properties: ["openDirectory", "createDirectory", "promptToCreate", "showHiddenFiles"],
    };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    const chosen = result.canceled ? undefined : result.filePaths[0];
    if (!chosen) return null;

    const entries = meaningfulEntries(await listDir(chosen));
    if (entries.length === 0 || looksLikeDataFolder(entries)) return chosen;
    // Picked the checkout instead of its hidden .data folder: use the .data inside it.
    const dotData = path.join(chosen, ".data");
    if (entries.includes(".data") && looksLikeDataFolder(await listDir(dotData))) return dotData;

    const inside = path.join(chosen, SUBFOLDER_NAME);
    const answer = await dialog.showMessageBox({
      type: "question",
      message: "That folder already has other files in it.",
      detail: `Keep the app's files together in a new folder inside it?\n\n${inside}`,
      buttons: [`Use "${SUBFOLDER_NAME}" Inside It`, "Use the Folder As Is", "Choose Another…"],
      defaultId: 0,
      cancelId: 2,
    });
    if (answer.response === 0) return inside;
    if (answer.response === 1) return chosen;
  }
}

async function thisInstall(): Promise<ThisInstall> {
  const config = await readConfig();
  let installId = config.installId;
  if (!installId) {
    installId = newInstallId();
    await writeConfig({ ...config, installId });
  }
  return { installId, hostname: hostname(), platform: process.platform };
}

/**
 * Makes sure no other computer uses `dir` before the server starts on it. Another computer's folder
 * (the same folder on a synced drive, opened on two computers) asks: choose another folder, use it
 * here from now on, or quit. Returns the folder to start on (saved as the data folder), or null to quit.
 */
export async function ensureOwnFolder(dir: string): Promise<string | null> {
  const me = await thisInstall();
  let current = dir;
  for (;;) {
    const check = await checkFolderOwner(current, me);
    if (check.kind === "mine") {
      if (check.claim) await claimFolder(current, me);
      if (current !== dir) await writeConfig({ ...(await readConfig()), dataDir: current });
      return current;
    }
    const answer = await dialog.showMessageBox({
      type: "warning",
      message: `This data folder belongs to ${check.label}`,
      detail: `${current}\n\nOnly one computer can use a data folder. Its queue, its subscription logins and its cloud sync login are kept in it, so two computers sharing it (a folder on Google Drive, OneDrive, iCloud or Dropbox) keep logging each other out, and both act as ${check.label}.\n\nChoose a folder of its own for this computer and use Settings → Cloud sync to share your settings, repos and prompts between them. Use it here only if ${check.label} doesn't use it any more.`,
      buttons: ["Choose Another Folder…", "Use It on This Computer", "Quit"],
      defaultId: 0,
      cancelId: 2,
    });
    if (answer.response === 2) return null;
    if (answer.response === 1) {
      await claimFolder(current, me);
      if (current !== dir) await writeConfig({ ...(await readConfig()), dataDir: current });
      return current;
    }
    // Starts in Documents: a folder on this computer, not the synced drive the shared one is on.
    const chosen = await pickFolder(null, null);
    if (!chosen) continue;
    await fs.promises.mkdir(chosen, { recursive: true });
    current = chosen;
  }
}

/**
 * The data folder to start the server on: the saved one if it still exists, otherwise asks (first
 * launch, or the saved folder is gone). Null means the user quit instead.
 */
export async function ensureDataFolder(): Promise<string | null> {
  const saved = await savedDataFolder();
  if (saved && (await exists(saved))) return saved;

  const first = !saved;
  const answer = await dialog.showMessageBox({
    type: first ? "info" : "warning",
    message: first ? "Welcome to My AI Slaves" : "The data folder is missing",
    detail: first
      ? "Choose the folder where My AI Slaves keeps its data: settings, accounts, repos, the queue and activity, as plain JSON files you can open any time.\n\nAlready used the app with npm run dev? Pick that checkout (or its .data folder) to keep everything, including your logins."
      : `My AI Slaves keeps its data in\n${saved}\nbut that folder isn't there any more (moved, renamed, or a drive that isn't connected).`,
    buttons: first ? ["Choose Folder…", "Quit"] : ["Choose Folder…", "Create It Again", "Quit"],
    defaultId: 0,
    cancelId: first ? 1 : 2,
  });
  if (!first && answer.response === 1 && saved) {
    await fs.promises.mkdir(saved, { recursive: true });
    return saved;
  }
  if (answer.response !== 0) return null;

  const chosen = await pickFolder(null, saved);
  if (!chosen) return null;
  await fs.promises.mkdir(chosen, { recursive: true });
  await writeConfig({ ...(await readConfig()), dataDir: chosen });
  return chosen;
}

/**
 * Lets the user switch to another data folder, then restarts the app on it. Resolves false when
 * they cancel. The old folder is left exactly as it is.
 */
export async function changeDataFolder(parent: BrowserWindow | null, current: string): Promise<boolean> {
  const chosen = await pickFolder(parent, current);
  if (!chosen || path.resolve(chosen) === path.resolve(current)) return false;
  const answer = await dialog.showMessageBox({
    type: "question",
    message: "Restart on the new data folder?",
    detail: `My AI Slaves will restart and use\n${chosen}\n\nNothing is moved or copied: the current folder stays as it is, and you can switch back any time. Running tasks are stopped. Claude logins are tied to the folder they were made in, so accounts in a new folder need logging in again.`,
    buttons: ["Restart", "Cancel"],
    defaultId: 0,
    cancelId: 1,
  });
  if (answer.response !== 0) return false;
  await fs.promises.mkdir(chosen, { recursive: true });
  await writeConfig({ ...(await readConfig()), dataDir: chosen });
  // (The relaunched app checks the new folder isn't another computer's before it starts on it.)
  // The relaunched app inherits this environment, and SLAVES_DATA_DIR wins over the saved folder:
  // drop it so the restart really opens the folder just chosen.
  delete process.env.SLAVES_DATA_DIR;
  app.relaunch();
  app.quit();
  return true;
}
