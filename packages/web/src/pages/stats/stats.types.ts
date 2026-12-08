import type { AccountView, TokenUsage } from "@my-ai-slaves/shared";

export type Range = "7" | "30" | "90" | "all";

export const RANGES: { value: Range; label: string }[] = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

export const RANGE_KEY = "slaves.statsRange";
export const DAY_MS = 86_400_000;

export interface Totals extends TokenUsage {
  runs: number;
}

/** One subscription's row in the Per subscription table. */
export interface AccountTotals {
  id: string;
  account: AccountView;
  totals: Totals;
}

/** One bar of the Tokens over time chart. */
export interface Bucket {
  start: number;
  label: string;
  tokens: number;
  runs: number;
}
