import path from "node:path";
import { app, type BrowserWindow } from "electron";
import type { ServerHandle } from "./services/server-process";
import type { Updater } from "./services/updater";

// Where the packaged app's pieces are, and the state the main-process modules share. Only the main
// process imports this.

// The same port as `npm run dev`, so the two never run at once on the same data by accident.
// SLAVES_PORT / SLAVES_DATA_DIR override them (for trying a build next to your own app).
export const PORT = Number(process.env.SLAVES_PORT) || 3005;
export const ORIGIN = `http://localhost:${PORT}`;
const APP_DIR = app.getAppPath();
export const SERVER_ENTRY = path.join(APP_DIR, "server", "server.mjs");
export const WEB_DIR = path.join(APP_DIR, "web");
export const PRELOAD = path.join(APP_DIR, "preload.cjs");

export const logFile = (): string => path.join(app.getPath("logs"), "server.log");

export interface AppState {
  mainWindow: BrowserWindow | null;
  server: ServerHandle | null;
  serverEnv: NodeJS.ProcessEnv;
  /** The data folder this app runs on; "" until it is chosen. */
  dataDir: string;
  updater: Updater | null;
  /** Set once the app is quitting, so a stopping server isn't reported as a crash. */
  quitting: boolean;
}

export const appState: AppState = {
  mainWindow: null,
  server: null,
  serverEnv: process.env,
  dataDir: "",
  updater: null,
  quitting: false,
};
