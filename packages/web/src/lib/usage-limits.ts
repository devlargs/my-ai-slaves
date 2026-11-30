import type { UsageWindow } from "@my-ai-slaves/shared";

export interface UsageWindowView {
  /** 0–100, rounded; a window whose reset time has passed reads 0 until the next run reports it. */
  percent: number;
  /** "Resets at 8:00 PM" (today), "Resets Friday 2:00 AM" (this week), "Resets Dec 9, 2:00 AM". */
  resets: string;
  tone: "normal" | "warning" | "danger";
}

const DAY_MS = 24 * 60 * 60 * 1000;

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** What a usage bar shows for one window (pure: `now` and the locale are passed in). */
export function usageWindowView(window: UsageWindow, now: Date, locale?: string): UsageWindowView {
  const at = new Date(window.resetsAt);
  if (Number.isNaN(at.getTime()) || at <= now) {
    return { percent: 0, resets: "Reset: updates on the next run", tone: "normal" };
  }
  const percent = Math.max(0, Math.min(100, Math.round(window.utilization * 100)));
  const time = at.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  let resets: string;
  if (sameDay(at, now)) resets = `Resets at ${time}`;
  else if (at.getTime() - now.getTime() < 6 * DAY_MS) resets = `Resets ${at.toLocaleDateString(locale, { weekday: "long" })} ${time}`;
  else resets = `Resets ${at.toLocaleDateString(locale, { month: "short", day: "numeric" })}, ${time}`;
  const tone = percent >= 90 ? "danger" : percent >= 75 ? "warning" : "normal";
  return { percent, resets, tone };
}
