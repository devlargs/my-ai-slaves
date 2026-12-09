// The updated app starting while the old one's server still holds the port. "Update and restart"
// quits the old app, but its bundled server only lets go of the port once it has stopped every run
// and repo script (up to server-process.ts's 35 s stop), and the mac swap script or the Windows
// installer can open the new app before that. So the old app leaves a marker in userData, and an
// app started within a few minutes of it waits for the port instead of saying it's taken.
// Pure (test/updater.test.ts); install.ts writes the marker, main.ts reads it.

export const UPDATE_RESTART_MARKER = "update-restart.json";

/** A marker older than this is left over from an update that never restarted: ignored. */
export const UPDATE_RESTART_MAX_AGE_MS = 10 * 60_000;

/** How long the updated app keeps trying a port that is still taken (longer than the old server's stop). */
export const UPDATE_PORT_WAIT_MS = 60_000;

/**
 * How long the desktop app gives its server to stop on quit before it force-kills it: longer than a
 * run's stop (about 15 s, 20 s for a remote one) and the queue's own 30 s limit, so a running CLI or
 * repo script is stopped by the server instead of left behind.
 */
export const SERVER_STOP_MS = 35_000;

/**
 * How long the old app gives its server to stop before it force-exits: longer than the server's own
 * stop (SERVER_STOP_MS, then SIGKILL), so a running CLI is stopped by the server instead of left behind.
 */
export const UPDATE_FORCE_EXIT_MS = 40_000;

export function updateRestartMarker(nowMs: number): string {
  return JSON.stringify({ at: nowMs });
}

/** True when `content` is a marker written less than UPDATE_RESTART_MAX_AGE_MS before `nowMs`. */
export function isFreshUpdateRestart(content: string | null, nowMs: number): boolean {
  if (!content) return false;
  try {
    const at = (JSON.parse(content) as { at?: unknown }).at;
    return typeof at === "number" && at <= nowMs + 60_000 && nowMs - at < UPDATE_RESTART_MAX_AGE_MS;
  } catch {
    return false;
  }
}
