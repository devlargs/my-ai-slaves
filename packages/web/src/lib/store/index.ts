// The app's store: the global state (state.ts), each open task's live output (live-state.ts, batched by
// live-batch.ts) and the WebSocket client that feeds them (ws-client.ts). Import it as "@/lib/store".
export { applyEvent, appendRaw, backgroundElapsed, replaceRaw } from "./live-state";
export {
  BACKGROUND_ITEMS_CAP,
  type BackgroundTask,
  emptyLive,
  type LiveItem,
  type LiveState,
  RAW_CAP,
} from "./live-state.types";
export {
  type AppState,
  getState,
  markUnauthorized,
  onCloudPulled,
  setAccounts,
  setCloudStatus,
  setQueuePaused,
  setTasks,
  useStore,
  useStoreTransition,
} from "./state";
export { ws } from "./ws-client";
