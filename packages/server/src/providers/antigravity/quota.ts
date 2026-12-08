import { formatLocalIso, type UsageLimits, type UsageWindow } from "@my-ai-slaves/shared";

type Json = Record<string, unknown>;

const RESET_KEY = /reset/i;
const LEFT_KEY = /remain|left|available/i;
const USED_KEY = /used|utili[sz]|consum/i;
const PERCENT_KEY = /percent|pct/i;
const WEEK = /week/i;
const SESSION = /five|5.?h|hour|session/i;

/** A reset time as an ISO string: an ISO/date string, or epoch seconds / milliseconds. */
function resetOf(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value < 1e12 ? value * 1000 : value;
    return formatLocalIso(new Date(ms));
  }
  if (typeof value === "string") {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) return formatLocalIso(new Date(ms));
  }
  return null;
}

/** "42%", 42 (with a percent key), 0.42 → 0.42. */
function fractionOf(key: string, value: unknown): number | null {
  let n: number;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\s*\d+(?:\.\d+)?\s*%?\s*$/.test(value)) {
    n = Number.parseFloat(value);
    if (value.includes("%")) return n / 100;
  } else return null;
  if (!Number.isFinite(n) || n < 0) return null;
  return PERCENT_KEY.test(key) || n > 1 ? n / 100 : n;
}

/** One quota row: its reset time and how much of it is used (0–1), if the object reads as one. */
function windowOf(row: Json): { kind: "session" | "weekly" | null; window: UsageWindow } | null {
  let resetsAt: string | null = null;
  let used: number | null = null;
  let left: number | null = null;
  const words: string[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (RESET_KEY.test(key)) resetsAt ??= resetOf(value);
    else if (LEFT_KEY.test(key)) left ??= fractionOf(key, value);
    else if (USED_KEY.test(key)) used ??= fractionOf(key, value);
    if (typeof value === "string" && !RESET_KEY.test(key)) words.push(value);
    words.push(key);
  }
  const utilization = used ?? (left !== null ? Math.max(0, 1 - left) : null);
  if (!resetsAt || utilization === null) return null;
  const text = words.join(" ");
  const kind = WEEK.test(text) ? "weekly" : SESSION.test(text) ? "session" : null;
  return { kind, window: { utilization, resetsAt } };
}

function rowsOf(value: unknown, out: Json[] = []): Json[] {
  if (Array.isArray(value)) for (const v of value) rowsOf(v, out);
  else if (value && typeof value === "object") {
    out.push(value as Json);
    for (const v of Object.values(value as Json)) if (v && typeof v === "object") rowsOf(v, out);
  }
  return out;
}

const busier = (a: UsageWindow | null, b: UsageWindow): UsageWindow =>
  !a || b.utilization > a.utilization || (b.utilization === a.utilization && b.resetsAt < a.resetsAt) ? b : a;

/**
 * `agy usage --json`: one row per quota limit (model group, limit, how much is left, when it resets). The docs name
 * no fields, so this reads any object with a reset time and a used/left amount, files it as the five-hour or the
 * weekly window by its words, and keeps the most-used of each. Null when nothing reads as a window.
 */
export function parseAntigravityQuota(stdout: string, now: Date = new Date()): UsageLimits | null {
  let json: unknown;
  try {
    json = JSON.parse(stdout.trim());
  } catch {
    return null;
  }
  let session: UsageWindow | null = null;
  let weekly: UsageWindow | null = null;
  for (const row of rowsOf(json)) {
    const w = windowOf(row);
    if (!w?.kind) continue;
    if (w.kind === "weekly") weekly = busier(weekly, w.window);
    else session = busier(session, w.window);
  }
  if (!session && !weekly) return null;
  return { session, weekly, updatedAt: formatLocalIso(now) };
}

/** The earliest reset of a window that is used up (a limited account is limited until then), else null. */
export function exhaustedResetOf(limits: UsageLimits | null, now: Date = new Date()): string | null {
  const resets = [limits?.session, limits?.weekly]
    .filter((w): w is UsageWindow => !!w && w.utilization >= 1 && Date.parse(w.resetsAt) > now.getTime())
    .map((w) => w.resetsAt)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return resets[0] ?? null;
}
