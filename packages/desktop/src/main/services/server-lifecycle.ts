import { app, dialog, shell } from "electron";
import { appState, logFile, PORT, SERVER_ENTRY, WEB_DIR } from "../app-context";
import { notify } from "./notifications";
import { type ServerHandle, startServer } from "./server-process";

// Starting the bundled server, and what the app does when it can't start or stops unexpectedly.

/**
 * Starts the server and waits for it. False when it couldn't start (the app is quitting then).
 * `portWaitMs`: keep trying this long while the port is taken.
 */
export async function bootServer(portWaitMs = 0): Promise<boolean> {
  const deadline = Date.now() + portWaitMs;
  let server: ServerHandle;
  let result: Awaited<ServerHandle["started"]>;
  for (;;) {
    server = await startServer({
      entry: SERVER_ENTRY,
      webDir: WEB_DIR,
      dataDir: appState.dataDir,
      port: PORT,
      env: appState.serverEnv,
      logFile: logFile(),
    });
    appState.server = server;
    result = await server.started;
    if (result.ok || result.reason !== "port-in-use" || Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (result.ok) {
    server.onExit((code, signal) => void onServerDied(code, signal));
    server.onNotify(notify);
    return true;
  }
  if (result.reason === "port-in-use") {
    await dialog.showMessageBox({
      type: "error",
      message: `Port ${result.port} is already in use`,
      detail: `My AI Slaves is probably already running from a terminal (npm run dev or npm start). Stop that one and open the app again.`,
      buttons: ["Quit"],
    });
  } else {
    await showServerFailure(result.message ?? `The server stopped while starting (exit code ${result.code ?? result.signal}).`);
  }
  appState.quitting = true;
  app.quit();
  return false;
}

async function onServerDied(code: number | null, signal: NodeJS.Signals | null): Promise<void> {
  if (appState.quitting) return;
  // Open Log only opens the log and asks again, so the crash can be read before anything restarts.
  for (;;) {
    const answer = await dialog.showMessageBox({
      type: "error",
      message: "The My AI Slaves server stopped unexpectedly",
      detail: `Exit code ${code ?? signal}. Running tasks will show as interrupted. The log is at\n${logFile()}`,
      buttons: ["Restart", "Open Log", "Quit"],
      defaultId: 0,
      cancelId: 2,
    });
    if (appState.quitting) return;
    if (answer.response === 1) {
      await shell.openPath(logFile());
      continue;
    }
    if (answer.response === 2) {
      appState.quitting = true;
      app.quit();
      return;
    }
    break;
  }
  if (await bootServer()) appState.mainWindow?.reload();
}

async function showServerFailure(detail: string): Promise<void> {
  const answer = await dialog.showMessageBox({
    type: "error",
    message: "My AI Slaves couldn't start",
    detail: `${detail}\n\nThe log is at\n${logFile()}`,
    buttons: ["Open Log", "Quit"],
    defaultId: 0,
    cancelId: 1,
  });
  if (answer.response === 0) await shell.openPath(logFile());
}
