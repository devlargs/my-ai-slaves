import type { AccountView, TokenUsage, UsageRecord } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { DAY_MS } from "../src/pages/stats/stats.types";
import {
  addUsage,
  dayStart,
  emptyTotals,
  formatCount,
  full,
  recordsInRange,
  storedRange,
  sumUsage,
  totalOf,
  totalsPerAccount,
  usageBuckets,
} from "../src/pages/stats/stats.utils";

const usage = (n: number, costUsd: number | null = null): TokenUsage => ({
  inputTokens: n,
  outputTokens: n,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd,
});
const today = dayStart(new Date(2026, 5, 30, 15));
const at = (daysAgo: number) => new Date(today - daysAgo * DAY_MS + 3_600_000).toISOString();
const rec = (account: string, daysAgo: number, n = 1, cost: number | null = null): UsageRecord => ({
  at: at(daysAgo),
  taskId: "t",
  repo: "r",
  account,
  usage: usage(n, cost),
});
const account = (id: string): AccountView => ({ id }) as unknown as AccountView;

describe("stats utils", () => {
  it("formats counts in full below 10,000", () => {
    expect(formatCount(9999)).toBe(full.format(9999));
    expect(formatCount(12_400)).not.toBe(full.format(12_400));
  });

  it("reads the saved range", () => {
    expect(storedRange("7")).toBe("7");
    expect(storedRange("all")).toBe("all");
    expect(storedRange(null)).toBe("30");
    expect(storedRange("bogus")).toBe("30");
  });

  it("adds usage up, cost only when reported", () => {
    const t = emptyTotals();
    addUsage(t, usage(2));
    expect(t.costUsd).toBeNull();
    addUsage(t, usage(3, 0.5));
    expect(t).toMatchObject({ runs: 2, inputTokens: 5, outputTokens: 5, costUsd: 0.5 });
    expect(totalOf(t)).toBe(10);
  });

  it("keeps existing subscriptions' runs within the range", () => {
    const records = [rec("a", 40), rec("a", 3), rec("gone", 1), rec("b", 0)];
    const accounts = [account("a"), account("b")];
    expect(recordsInRange(records, accounts, "all", today)).toHaveLength(3);
    expect(recordsInRange(records, accounts, "7", today)).toHaveLength(2);
  });

  it("totals overall and per subscription, in the accounts' order", () => {
    const records = [rec("b", 1, 2), rec("b", 0, 3)];
    expect(sumUsage(records).runs).toBe(2);
    const per = totalsPerAccount(records, [account("a"), account("b")]);
    expect(per.map((p) => [p.id, p.totals.runs, totalOf(p.totals)])).toEqual([
      ["a", 0, 0],
      ["b", 2, 10],
    ]);
  });

  it("buckets by day, by week past 90 days", () => {
    const days = usageBuckets([rec("a", 2, 1), rec("a", 0, 2)], "7", today);
    expect(days).toHaveLength(7);
    expect(days[4]?.tokens).toBe(2);
    expect(days[6]).toMatchObject({ tokens: 4, runs: 1 });
    const weeks = usageBuckets([rec("a", 200)], "all", today);
    expect(weeks[0]?.label.startsWith("Week of ")).toBe(true);
    expect(weeks.reduce((n, b) => n + b.runs, 0)).toBe(1);
  });
});
