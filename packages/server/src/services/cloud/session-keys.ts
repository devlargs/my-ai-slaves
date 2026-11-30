/**
 * Firebase Auth saves its login under `firebase:<what>:<apiKey>:<app name>`, and every store opens
 * its own Firebase app with a fresh name (`my-ai-slaves-<uuid>`). Saved as is, the login would be
 * looked up under a new key after every restart or update and never found, so it is saved without
 * the per-app suffix. Pure: no Firebase code here.
 */

export const SESSION_APP_NAME = "my-ai-slaves";

const PER_APP = new RegExp(`:${SESSION_APP_NAME}-[0-9a-f-]+$`, "i");

/** `firebase:authUser:<apiKey>:my-ai-slaves-<uuid>` → `firebase:authUser:<apiKey>:my-ai-slaves`. */
export function stableSessionKey(key: string): string {
  return key.replace(PER_APP, `:${SESSION_APP_NAME}`);
}

/** The keys an older build saved for the same stable key (one per app it opened). */
export function legacySessionKeys(stable: string, keys: string[]): string[] {
  return keys.filter((k) => k !== stable && stableSessionKey(k) === stable);
}

function expiresAt(value: unknown): number {
  const at = (value as { stsTokenManager?: { expirationTime?: unknown } } | null)?.stsTokenManager?.expirationTime;
  return typeof at === "number" ? at : 0;
}

/**
 * The login an older build left (saved under a per-app key) for a stable key: the most recently
 * refreshed one, else the last one written. Null when there is none.
 */
export function legacySessionValue(stable: string, entries: Record<string, unknown>): unknown {
  let best: unknown = null;
  for (const key of legacySessionKeys(stable, Object.keys(entries))) {
    const value = entries[key];
    if (value == null) continue;
    if (best === null || expiresAt(value) >= expiresAt(best)) best = value;
  }
  return best;
}
