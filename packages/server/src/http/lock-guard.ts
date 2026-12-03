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

/**
 * The path the lock decides on. Fastify's router matches the decoded path, so `/%61pi/tasks/x/cancel` runs
 * `/api/tasks/:id/cancel`: decide from the route it matched (`route`, its pattern), never from the raw URL. With
 * no matched route (a 404), the percent-decoded path is used, so an encoded `/api/` still counts as one.
 */
export function lockPath(url: string, route?: string): string {
  if (route) return route;
  const path = url.split("?")[0] ?? url;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Whether a request would change something (and so is refused while this machine is locked). */
export function changesAnything(method: string, url: string, route?: string): boolean {
  const path = lockPath(url, route);
  if (!path.startsWith("/api/")) return false;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  return !ALLOWED_WHILE_LOCKED.some((re) => re.test(path));
}
