import { contextBridge, ipcRenderer } from "electron";
import { IPC_EVENT, IPC_INVOKE, type IpcInvokeChannel } from "../shared/ipc-channels";
import type { DesktopBridge, IpcEventPayloads, IpcInvokeResponses } from "../shared/types/ipc";

// window.desktop for the web UI (page-facing types in packages/shared/src/desktop.ts). Each channel
// gets its own function: the page never sees ipcRenderer, and no call forwards page arguments. The
// main process still checks every call comes from the app's own page (main/ipc/ipc-guard.ts).

const invoke = <C extends IpcInvokeChannel>(channel: C) => (): Promise<IpcInvokeResponses[C]> => ipcRenderer.invoke(channel);

const bridge: DesktopBridge = {
  info: invoke(IPC_INVOKE.info),
  openDataFolder: invoke(IPC_INVOKE.openDataFolder),
  changeDataFolder: invoke(IPC_INVOKE.changeDataFolder),
  openLogFile: invoke(IPC_INVOKE.openLog),
  updateState: invoke(IPC_INVOKE.updateState),
  checkForUpdates: invoke(IPC_INVOKE.updateCheck),
  installUpdate: invoke(IPC_INVOKE.updateInstall),
  openReleasePage: invoke(IPC_INVOKE.openRelease),
  onUpdateState: (callback) => {
    if (typeof callback !== "function") throw new TypeError("onUpdateState needs a callback");
    const listener = (_event: unknown, state: IpcEventPayloads[typeof IPC_EVENT.updateState]) => callback(state);
    ipcRenderer.on(IPC_EVENT.updateState, listener);
    return () => {
      ipcRenderer.removeListener(IPC_EVENT.updateState, listener);
    };
  },
};

contextBridge.exposeInMainWorld("desktop", bridge);
