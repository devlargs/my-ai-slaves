import type { ServerMessage } from "@my-ai-slaves/shared";
import { playDoneSound, queueIsDone } from "../done-sound";
import { closeLive, queueLive } from "./live-batch";
import { getState, setAccounts, setCloudStatus, setQueuePaused, setTasks } from "./state";

// ── Notifications ───────────────────────────────────────────────────────────

function notify(title: string, body: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    // ignore
  }
}

/** Applies a server message to the store; `unpersist` stops re-sending a subscription the server closed. */
export function handleServerMessage(msg: ServerMessage, unpersist: (key: string) => void): void {
  switch (msg.type) {
    case "queue.updated":
      setTasks(msg.tasks);
      if (msg.paused !== undefined) setQueuePaused(msg.paused);
      break;
    case "accounts.updated":
      setAccounts(msg.accounts);
      break;
    case "cloud.status":
      setCloudStatus(msg.status);
      break;
    case "task.replay":
    case "task.event":
    case "task.raw-replay":
    case "task.raw":
    case "task.status":
    case "task.pulse":
      queueLive(msg);
      break;
    case "task.closed":
      // Not asked for again on a reconnect: the server would refuse it.
      unpersist(`task:${msg.taskId}`);
      unpersist(`raw:${msg.taskId}`);
      closeLive(msg.taskId);
      break;
    case "scripts.closed":
      unpersist(`scripts:${msg.repoId}`);
      break;
    case "terminal.closed":
      unpersist(`terminal:${msg.repoId}`);
      break;
    case "repo.closed":
      unpersist(`git:${msg.repoId}`);
      break;
    case "notify":
      notify(msg.title, msg.body);
      // Sent after the queue.updated that shows the ended run, and never for a cancel, discard or pause.
      if (queueIsDone(getState().tasks)) void playDoneSound();
      break;
    default:
      break;
  }
}
