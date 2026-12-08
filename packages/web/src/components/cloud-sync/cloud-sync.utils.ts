import type { CloudStatus, CloudSyncState } from "@my-ai-slaves/shared";
import { BLANK_CONFIG, CONFIG_FIELDS, type ConfigDraft, STATE_LABEL } from "@/components/cloud-sync/cloud-sync.types";

/** A failed request's message, for the line under the form. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Signed in: an account email and a state past "signed-out". */
export function isSignedIn(cloud: CloudStatus): boolean {
  return cloud.email !== null && cloud.state !== "signed-out";
}

/** The Firebase config form differs from what's saved. */
export function configDirty(draft: ConfigDraft, saved: ConfigDraft | null): boolean {
  return JSON.stringify(draft) !== JSON.stringify(saved ?? BLANK_CONFIG);
}

/** Every Firebase config field is filled in. */
export function configComplete(draft: ConfigDraft): boolean {
  return CONFIG_FIELDS.every((f) => Boolean(draft[f.key].trim()));
}

/** The sign-in buttons need an email and a password Firebase accepts (6+ characters). */
export function canSignIn(ready: boolean, email: string, password: string, busy: boolean): boolean {
  return ready && Boolean(email.trim()) && password.length >= 6 && !busy;
}

/** States the sidebar indicator colours as trouble. */
export function isTrouble(state: CloudSyncState): boolean {
  return state === "error" || state === "offline" || state === "needs-choice";
}

/** The indicator's tooltip: the state, and the error when there is one. */
export function indicatorTitle(cloud: Pick<CloudStatus, "state" | "error">): string {
  return cloud.error ? `${STATE_LABEL[cloud.state]}: ${cloud.error}` : STATE_LABEL[cloud.state];
}
