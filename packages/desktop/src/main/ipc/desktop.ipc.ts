import { app, ipcMain, shell } from "electron";
import { IPC_INVOKE, type IpcInvokeChannel } from "../../shared/ipc-channels";
import type { DesktopInfo, IpcInvokeResponses } from "../../shared/types/ipc";
import { appState, logFile, PORT } from "../app-context";
import { changeDataFolder } from "../services/data-folder";
import { openExternal } from "../services/external-links";
import type { Updater } from "../services/updater";
import { ipcRefusal } from "./ipc-guard";

// The main-process side of window.desktop (preload/index.ts). Every call is checked by ipcRefusal first.

/** What a handler returns: the channel's answer, or nothing for the channels that answer nothing. */
type HandlerResult<C extends IpcInvokeChannel> = IpcInvokeResponses[C] extends undefined
  ? void | Promise<void>
  : IpcInvokeResponses[C] | Promise<IpcInvokeResponses[C]>;

function handle<C extends IpcInvokeChannel>(channel: C, fn: () => HandlerResult<C>): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => {
    const caller = { fromMainWindow: event.sender === appState.mainWindow?.webContents, frameUrl: event.senderFrame?.url ?? "" };
    const refusal = ipcRefusal(caller, args, PORT);
    if (refusal) throw new Error(refusal);
    return fn();
  });
}

function info(): DesktopInfo {
  return { version: app.getVersion(), platform: process.platform, dataDir: appState.dataDir, logFile: logFile() };
}

export function registerDesktopIpc(updater: Updater): void {
  handle(IPC_INVOKE.info, info);
  handle(IPC_INVOKE.openDataFolder, async () => void (await shell.openPath(appState.dataDir)));
  handle(IPC_INVOKE.changeDataFolder, () => changeDataFolder(appState.mainWindow, appState.dataDir));
  handle(IPC_INVOKE.openLog, async () => void (await shell.openPath(logFile())));
  handle(IPC_INVOKE.updateState, () => updater.state());
  handle(IPC_INVOKE.updateCheck, () => updater.check());
  handle(IPC_INVOKE.updateInstall, () => updater.install());
  handle(IPC_INVOKE.openRelease, () => {
    const url = updater.releaseUrl();
    if (url) openExternal(url);
  });
}
