import type { DesktopInfo, DesktopUpdateState } from "@my-ai-slaves/shared";
import type { IPC_EVENT, IPC_INVOKE } from "../ipc-channels";

// What each IPC channel answers or carries. The page-facing contract (DesktopBridge, DesktopInfo,
// DesktopUpdateState) lives in @my-ai-slaves/shared, which the web app also imports.

export type { DesktopBridge, DesktopInfo, DesktopUpdateState } from "@my-ai-slaves/shared";

/** The value each invoke channel resolves with. */
export interface IpcInvokeResponses {
  [IPC_INVOKE.info]: DesktopInfo;
  [IPC_INVOKE.openDataFolder]: undefined;
  /** False when the folder picker was cancelled. */
  [IPC_INVOKE.changeDataFolder]: boolean;
  [IPC_INVOKE.openLog]: undefined;
  [IPC_INVOKE.updateState]: DesktopUpdateState;
  [IPC_INVOKE.updateCheck]: DesktopUpdateState;
  [IPC_INVOKE.updateInstall]: undefined;
  [IPC_INVOKE.openRelease]: undefined;
}

/** The payload of each event channel. */
export interface IpcEventPayloads {
  [IPC_EVENT.updateState]: DesktopUpdateState;
}
