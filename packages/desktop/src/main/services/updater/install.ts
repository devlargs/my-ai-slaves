import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { hashFile } from "./download";
import { MAC_UPDATE_SCRIPT, MAC_UPDATE_SCRIPT_NAME, macUpdateTarget } from "./mac-update";
import { UPDATE_DIR_PREFIX, installerFileName, staleUpdateEntries } from "./paths";
import { isFreshUpdateRestart, UPDATE_FORCE_EXIT_MS, UPDATE_RESTART_MARKER, updateRestartMarker } from "./restart";
import { sameSha256 } from "./verify";

// Running a downloaded update: the NSIS installer on Windows; on macOS a script
// that swaps the new app in and relaunches it (see mac-update.ts). Also where the installer
// file lives, and cleaning it up on the next launch (it can't be deleted right
// away: the installer is still reading it when this app quits).

/** Makes a fresh directory for one update download and returns its path. */
export function createUpdateDir(): Promise<string> {
  return fs.promises.mkdtemp(path.join(app.getPath("temp"), UPDATE_DIR_PREFIX));
}

/** A random installer path inside `dir`, from createUpdateDir. */
export function installerPathIn(dir: string, platform: NodeJS.Platform = process.platform): string {
  return path.join(dir, installerFileName(platform, crypto.randomBytes(16).toString("hex")));
}

/**
 * Deletes what earlier updates left in the temp folder, except `currentDir`
 * (a download in progress). Something still locked is skipped; the next launch
 * tries again.
 */
export async function removeStaleUpdates(tempDir: string, currentDir: string | null): Promise<void> {
  let entries: string[];
  try {
    entries = await fs.promises.readdir(tempDir);
  } catch {
    return;
  }
  const keep = currentDir ? path.basename(currentDir) : null;
  for (const name of staleUpdateEntries(entries, keep)) {
    await fs.promises.rm(path.join(tempDir, name), { recursive: true, force: true }).catch(() => {});
  }
}

let quittingForUpdate = false;

/** True once an update is installing and the app is quitting for it (running tasks resume after). */
export function isQuittingForUpdate(): boolean {
  return quittingForUpdate;
}

const restartMarkerPath = () => path.join(app.getPath("userData"), UPDATE_RESTART_MARKER);

/**
 * True when this app was started by an update (the old app quit for it a moment ago), so its
 * server may still be letting go of the port. Clears the marker.
 */
export function consumeUpdateRestart(): boolean {
  let content: string | null = null;
  try {
    content = fs.readFileSync(restartMarkerPath(), "utf8");
    fs.rmSync(restartMarkerPath(), { force: true });
  } catch {
    // No marker: a normal start.
  }
  return isFreshUpdateRestart(content, Date.now());
}

// Quit so the installer (or the swap script) can replace this copy. The quit
// first stops the bundled server (main.ts's before-quit: running CLIs and repo
// scripts are stopped, which can take its whole 20 s); the force-exit after
// that is only for something that keeps the old instance alive and blocks the
// update. The marker tells the new app to wait for the port if it starts first.
function quitForUpdate() {
  quittingForUpdate = true;
  try {
    fs.writeFileSync(restartMarkerPath(), updateRestartMarker(Date.now()));
  } catch {
    // Without it the new app may only find the port still taken, as before.
  }
  app.quit();
  setTimeout(() => app.exit(0), UPDATE_FORCE_EXIT_MS);
}

// Starts the macOS update script, fully detached so it outlives this process.
// Its output goes to a log in the temp folder: the only trace of an update that
// went wrong after the app had already quit.
function spawnMacUpdate(dmgPath: string, bundle: string): void {
  const scriptPath = path.join(path.dirname(dmgPath), MAC_UPDATE_SCRIPT_NAME);
  fs.writeFileSync(scriptPath, MAC_UPDATE_SCRIPT, { mode: 0o700 });
  const log = fs.openSync(path.join(app.getPath("temp"), "my-ai-slaves-update.log"), "w");
  try {
    const child = spawn("/bin/bash", [scriptPath, String(process.pid), dmgPath, bundle], {
      detached: true,
      stdio: ["ignore", log, log],
    });
    child.unref();
  } finally {
    fs.closeSync(log);
  }
}

function installOnMac(dmgPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Replace the app and relaunch it, like Windows. The script handles every
    // case itself (see mac-update.ts): installing into /Applications for a copy
    // that can't be replaced where it runs, asking for an administrator
    // password when the folder isn't writable, and opening the DMG in Finder
    // only if all of that fails.
    const bundle = macUpdateTarget(app.getPath("exe"));
    if (!bundle) {
      reject(new Error("Updates install only in the packaged app."));
      return;
    }
    try {
      spawnMacUpdate(dmgPath, bundle);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }
    setTimeout(() => {
      resolve();
      quitForUpdate();
    }, 1000);
  });
}

function installOnWindows(installerPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // The NSIS installer, silent and fully detached. `--updated` marks an
    // update rather than a fresh install; `--force-run` makes a silent
    // installer relaunch the app when it finishes.
    const child = spawn(installerPath, ["--updated", "/S", "--force-run"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", reject);
    child.unref();
    setTimeout(() => {
      resolve();
      quitForUpdate();
    }, 1000);
  });
}

/**
 * Runs the verified download at `filePath` and quits. The file is hashed again
 * right before it runs, so one changed on disk since the download was checked
 * is refused.
 */
export async function installUpdate(filePath: string, expectedSha256: string): Promise<void> {
  if (!sameSha256(await hashFile(filePath), expectedSha256)) {
    await fs.promises.rm(filePath, { force: true });
    throw new Error("Update rejected: the installer changed after it was checked");
  }
  return process.platform === "darwin" ? installOnMac(filePath) : installOnWindows(filePath);
}
