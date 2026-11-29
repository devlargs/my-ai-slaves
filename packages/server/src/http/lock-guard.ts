/**
 * One active machine at a time (cloud sync): while another machine is the active one, requests that
 * change anything are refused here, in one place, with 423 Locked. Read-only requests are left alone,
 * and so is everything needed to get out of the lock (cloud status, take over, sign out).
 */

/** POSTs that only read (or only concern the lock itself), allowed while locked. */
const ALLOWED_WHILE_LOCKED = [
  /^\/api\/cloud\//, // status, take over, sign out, sync now
  /^\/api\/prompt\/preview$/, // assembles a preview, saves nothing
];

/** Whether a request would change something (and so is refused while this machine is locked). */
export function changesAnything(method: string, url: string): boolean {
  const path = url.split("?")[0] ?? url;
  if (!path.startsWith("/api/")) return false;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  return !ALLOWED_WHILE_LOCKED.some((re) => re.test(path));
}
