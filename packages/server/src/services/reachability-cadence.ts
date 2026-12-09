/**
 * How often repos' reachability is checked (repo-management): every minute while a window of the app
 * is active or a shown repo is unreachable (its waiting tasks should start soon after it is back),
 * every 5 minutes otherwise, so an app left in the background doesn't keep contacting SSH hosts.
 */

/** The timer that asks `reachabilityDue`. */
export const REACHABILITY_TICK_MS = 60_000;
export const REACHABILITY_ACTIVE_MS = 60_000;
export const REACHABILITY_BACKGROUND_MS = 5 * 60_000;
/** Timers drift: a check due "about now" counts as due. */
const SLACK_MS = 5_000;

export interface ReachabilityState {
  now: number;
  /** When the last periodic check started; null before the first. */
  lastCheck: number | null;
  /** Some window of the app is the active one. */
  active: boolean;
  /** Some repo shown on this computer was unreachable at the last check. */
  anyUnreachable: boolean;
}

/** Whether the periodic timer should check every repo now. */
export function reachabilityDue({ now, lastCheck, active, anyUnreachable }: ReachabilityState): boolean {
  if (lastCheck === null) return true;
  const every = active || anyUnreachable ? REACHABILITY_ACTIVE_MS : REACHABILITY_BACKGROUND_MS;
  return now - lastCheck >= every - SLACK_MS;
}

/** Whether a window becoming active should check at once (the last check is over a minute old). */
export function checkOnActivation(now: number, lastCheck: number | null): boolean {
  return lastCheck === null || now - lastCheck > REACHABILITY_ACTIVE_MS;
}
