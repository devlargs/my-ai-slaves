import { BrowserWindow } from "electron";
import { IPC_EVENT } from "../../shared/ipc-channels";
import type { IpcEventPayloads } from "../../shared/types/ipc";
import { appState, ORIGIN, PORT, PRELOAD } from "../app-context";
import { isAppUrl } from "../services/app-url";
import { openExternal } from "../services/external-links";

/** Opens the app's window on the server's page and makes it appState.mainWindow. */
export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    // Narrow enough to park beside an editor: below 1024px the page switches to its one-pane layout.
    minWidth: 360,
    minHeight: 480,
    title: "My AI Slaves",
    backgroundColor: "#fbf9f7",
    show: false,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Not throttled while another app is in front: otherwise coming back to the window first has to
      // catch up on everything a running task streamed meanwhile, and typing lags until it has.
      backgroundThrottling: false,
    },
  });
  appState.mainWindow = win;
  win.once("ready-to-show", () => win.show());
  // backgroundThrottling stays off while the window is merely behind another app (see above), but
  // that also keeps the page "visible" when minimized or hidden: animations kept painting and the
  // UI's document.hidden checks never fired. Throttle while nobody can see the window at all.
  const throttle = (on: boolean) => {
    if (!win.isDestroyed()) win.webContents.setBackgroundThrottling(on);
  };
  win.on("minimize", () => throttle(true));
  win.on("hide", () => throttle(true));
  win.on("restore", () => throttle(false));
  win.on("show", () => throttle(win.isMinimized()));
  win.on("closed", () => {
    if (appState.mainWindow === win) appState.mainWindow = null;
  });

  // Links to anything else (GitHub, login pages, docs) open in the real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url, PORT)) {
      event.preventDefault();
      openExternal(url);
    }
  });
  void win.loadURL(ORIGIN);
  return win;
}

/** Brings the window to the front, opening it again (macOS keeps the app without one) once the server runs. */
export function focusMainWindow(): void {
  const win = appState.mainWindow;
  if (!win) {
    if (appState.server) createMainWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Pushes an event to the page (window.desktop's listeners). */
export function sendToMainWindow<C extends keyof IpcEventPayloads>(channel: C, payload: IpcEventPayloads[C]): void {
  appState.mainWindow?.webContents.send(channel, payload);
}

export const sendUpdateState = (state: IpcEventPayloads[typeof IPC_EVENT.updateState]): void =>
  sendToMainWindow(IPC_EVENT.updateState, state);
