import { Notification } from "electron";
import { appState } from "../app-context";

/** A system notification, only while the window isn't the one in use (no sound). Clicking it shows the window. */
export function notify(title: string, body: string): void {
  if (appState.mainWindow?.isFocused() || !Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: true });
  n.on("click", () => {
    const win = appState.mainWindow;
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  n.show();
}
