import fs from "node:fs";
import path from "node:path";
import { app, powerMonitor } from "electron";
import { appState } from "./app-context";
import { registerDesktopIpc } from "./ipc/desktop.ipc";
import { ensureDataFolder } from "./services/data-folder";
import { createTokenSource } from "./services/github-token";
import { bootServer } from "./services/server-lifecycle";
import { serverBaseEnv } from "./services/shell-env";
import { onUpdateState } from "./services/update-prompts";
import { consumeUpdateRestart, createUpdater, isQuittingForUpdate } from "./services/updater";
import { UPDATE_PORT_WAIT_MS } from "./services/updater/restart";
import { setAppMenu } from "./windows/app-menu";
import { createMainWindow, focusMainWindow } from "./windows/main-window";

// My AI Slaves as a desktop app: starts the bundled server on the chosen data folder and shows the
// same web UI `npm run dev` serves, in its own window. Everything the app does still happens in the
// server; this file only orders the app's lifecycle. The window, menu, IPC, server and updater
// dialogs each live in their own module under main/.

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => focusMainWindow());
  void main();
}

async function main(): Promise<void> {
  // Reading the login shell's PATH can take a second or more (nvm & co. in .zshrc): start it now, so
  // it runs while Electron gets ready and the data folder is resolved instead of after them.
  const envReady = serverBaseEnv();
  await app.whenReady();
  setAppMenu();
  // Woke from sleep (macOS and Windows): another computer may have become the active one meanwhile, and the
  // server's connection to Firebase may have died without noticing. It reads the lease again before starting anything.
  powerMonitor.on("resume", () => appState.server?.resumed());

  const chosen = process.env.SLAVES_DATA_DIR ? path.resolve(process.env.SLAVES_DATA_DIR) : await ensureDataFolder();
  if (!chosen) {
    app.quit();
    return;
  }
  appState.dataDir = chosen;
  appState.serverEnv = await envReady;
  await fs.promises.mkdir(app.getPath("logs"), { recursive: true });

  const getToken = createTokenSource(() => appState.serverEnv);
  const updater = createUpdater({ getToken, onChange: onUpdateState });
  appState.updater = updater;
  registerDesktopIpc(updater);

  // Started by "Update and restart": the old app's server may still be stopping its runs and
  // holding the port for a few seconds, so wait for it instead of saying it's taken.
  if (await bootServer(consumeUpdateRestart() ? UPDATE_PORT_WAIT_MS : 0)) createMainWindow();
}

// macOS: closing the window keeps the app (and its queue) running in the Dock, like other Mac apps.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => focusMainWindow());

// Stop the server cleanly first so it records running tasks as interrupted (or, when quitting for
// "Update and restart", as tasks to run again once the updated app starts).
app.on("before-quit", (event) => {
  appState.quitting = true;
  const stopping = appState.server;
  if (!stopping) return;
  appState.server = null;
  event.preventDefault();
  void stopping.stop({ resumeRunning: isQuittingForUpdate() }).finally(() => app.quit());
});
