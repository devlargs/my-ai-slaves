import type { AccountView, TokenUsage, UsageRecord } from "@my-ai-slaves/shared";
import { type AccountTotals, type Bucket, DAY_MS, RANGES, type Range, type Totals } from "@/pages/stats/stats.types";

export const full = new Intl.NumberFormat();
export const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
export const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });

/** A token count: in full below 10,000, compact ("12.4K") from there. */
export function formatCount(value: number): string {
  return value >= 10_000 ? compact.format(value) : full.format(value);
}

/** The saved range, or the last 30 days when nothing (or something unknown) was saved. */
export function storedRange(saved: string | null | undefined): Range {
  return RANGES.some((r) => r.value === saved) ? (saved as Range) : "30";
}

export const emptyTotals = (): Totals => ({
  runs: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: null,
});

/** Count one run's usage into the totals (in place). */
export function addUsage(into: Totals, u: TokenUsage): void {
  into.runs += 1;
  into.inputTokens += u.inputTokens;
  into.outputTokens += u.outputTokens;
  into.cacheReadTokens += u.cacheReadTokens;
  into.cacheWriteTokens += u.cacheWriteTokens;
  if (u.costUsd !== null) into.costUsd = (into.costUsd ?? 0) + u.costUsd;
}

export const totalOf = (u: TokenUsage): number => u.inputTokens + u.outputTokens + u.cacheReadTokens + u.cacheWriteTokens;

/** Local midnight of a date, as a sortable key. */
export function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * The runs the page counts: only subscriptions that still exist (a deleted one's runs can linger in an answer
 * fetched before it went), within the range ending `today`.
 */
export function recordsInRange(
  records: readonly UsageRecord[],
  accounts: readonly AccountView[],
  range: Range,
  today: number,
): UsageRecord[] {
  const ids = new Set(accounts.map((a) => a.id));
  const all = records.filter((r) => ids.has(r.account));
  if (range === "all") return all;
  const from = today - (Number(range) - 1) * DAY_MS;
  return all.filter((r) => new Date(r.at).getTime() >= from);
}

/** Every run added up. */
export function sumUsage(records: readonly UsageRecord[]): Totals {
  const t = emptyTotals();
  for (const r of records) addUsage(t, r.usage);
  return t;
}

/** Every subscription's totals, the ones without runs too, in Settings-page order. */
export function totalsPerAccount(records: readonly UsageRecord[], accounts: readonly AccountView[]): AccountTotals[] {
  const map = new Map<string, Totals>();
  for (const r of records) {
    let t = map.get(r.account);
    if (!t) {
      t = emptyTotals();
      map.set(r.account, t);
    }
    addUsage(t, r.usage);
  }
  return accounts.map((a) => ({ id: a.id, account: a, totals: map.get(a.id) ?? emptyTotals() }));
}

/** Tokens per day (per week when the range is longer than 90 days), from the range's first day to `today`. */
export function usageBuckets(records: readonly UsageRecord[], range: Range, today: number): Bucket[] {
  const first = records.length ? dayStart(new Date(records[0]!.at)) : today;
  const from = range === "all" ? Math.min(first, today - 6 * DAY_MS) : today - (Number(range) - 1) * DAY_MS;
  const days = Math.round((today - from) / DAY_MS) + 1;
  const step = days > 90 ? 7 : 1;
  const list: Bucket[] = [];
  for (let start = from; start <= today; start += step * DAY_MS) {
    const d = new Date(start);
    const label = d.toLocaleDateString([], { month: "short", day: "numeric" });
    list.push({ start, label: step === 7 ? `Week of ${label}` : label, tokens: 0, runs: 0 });
  }
  for (const r of records) {
    const t = dayStart(new Date(r.at));
    const i = Math.min(list.length - 1, Math.floor((t - from) / (step * DAY_MS)));
    const b = list[i];
    if (!b || i < 0) continue;
    b.tokens += totalOf(r.usage);
    b.runs += 1;
  }
  return list;
}
