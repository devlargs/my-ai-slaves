// Every IPC channel between the main process and the preload bridge (window.desktop). The one place
// channel names are spelled: main/ipc/desktop.ipc.ts handles them, preload/index.ts calls them.

/** Invoked by the page (ipcRenderer.invoke → ipcMain.handle). None takes an argument. */
export const IPC_INVOKE = {
  info: "desktop:info",
  openDataFolder: "desktop:open-data-folder",
  changeDataFolder: "desktop:change-data-folder",
  openLog: "desktop:open-log",
  updateState: "desktop:update-state",
  updateCheck: "desktop:update-check",
  updateInstall: "desktop:update-install",
  openRelease: "desktop:open-release",
} as const;

/** Pushed by the main process to the page (webContents.send → ipcRenderer.on). */
export const IPC_EVENT = {
  updateState: "desktop:update-state",
} as const;

export type IpcInvokeChannel = (typeof IPC_INVOKE)[keyof typeof IPC_INVOKE];
export type IpcEventChannel = (typeof IPC_EVENT)[keyof typeof IPC_EVENT];
