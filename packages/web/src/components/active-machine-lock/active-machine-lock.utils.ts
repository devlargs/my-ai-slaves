import type { CloudActiveMachine, CloudLock, CloudStatus } from "@my-ai-slaves/shared";
import type { LockAction } from "@/components/active-machine-lock/active-machine-lock.types";
import { ApiRequestError } from "@/lib/api";

/** "your PC", or the full name ("Largs-MacBook-Pro (Mac)") when it's the same kind as this machine. */
export function otherName(
  active: Pick<CloudActiveMachine, "kind" | "name"> | null,
  cloud: Pick<CloudStatus, "machineName">,
): string {
  if (!active) return "another computer";
  return active.kind !== cloud.machineName && active.kind !== "computer" ? `your ${active.kind}` : active.name || "another computer";
}

/** "1 task is", "3 tasks are". */
export const tasksText = (n: number): string => (n === 1 ? "1 task is" : `${n} tasks are`);

/** A failed request's message. */
export function errorText(e: unknown): string {
  return e instanceof ApiRequestError || e instanceof Error ? e.message : String(e);
}

/** The Take over here button's label, from the lock and the action in flight. */
export function takeOverLabel(lock: Pick<CloudLock, "takeOverPending" | "offline">, busy: LockAction | null): string {
  if (lock.takeOverPending) return lock.offline ? "Waiting for Firebase…" : "Taking over…";
  return busy === "take-over" ? "Taking over…" : "Take over here";
}
