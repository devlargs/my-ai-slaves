import { isAppUrl } from "../services/app-url";

// Checks every IPC call passes before its handler runs (pure, so tests can load it). The page is
// untrusted input: a call must come from our own window showing our own page, and carry no payload,
// since no desktop channel takes one.

export interface IpcCaller {
  /** The call came from the app's main window. */
  fromMainWindow: boolean;
  /** URL of the frame that made the call ("" when unknown). */
  frameUrl: string;
}

/** Why a call is refused, or null when it may run. */
export function ipcRefusal(caller: IpcCaller, args: readonly unknown[], port: number): string | null {
  if (!caller.fromMainWindow || !isAppUrl(caller.frameUrl, port)) return "Not allowed";
  if (args.length > 0) return "This call takes no arguments";
  return null;
}
