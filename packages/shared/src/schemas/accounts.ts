import { z } from "zod";
import { ProviderId, Timestamp, timestampNow } from "./common";

/** Labels double as ids and folder names under .data/cli-config/. */
export const AccountLabel = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, {
  message: "use lowercase letters, digits, '_' or '-' (max 64 chars)",
});

export const AccountStatus = z.enum(["available", "limited", "logged-out", "unknown"]);
export type AccountStatus = z.infer<typeof AccountStatus>;

export const Account = z.object({
  id: AccountLabel,
  label: AccountLabel,
  provider: ProviderId,
  /** SSH host (from ~/.ssh/config) this account runs on; null = this Mac. */
  host: z.string().min(1).nullable().default(null),
  /**
   * Local accounts: their isolated CLI config folder, relative to the project root
   * (e.g. `.data/cli-config/work_1-claude`). Remote accounts use the server's own login: "".
   */
  configDir: z.string(),
  /** CLI command override (remote hosts may only have `cursor-agent`). null = the provider setting. */
  binary: z.string().min(1).nullable().default(null),
  status: AccountStatus.default("unknown"),
  limitedUntil: Timestamp.nullable().default(null),
  lastLimitReason: z.string().nullable().default(null),
  /** Phase 2: MCP config handed to the CLI. Unused in the MVP. */
  mcpConfigPath: z.string().nullable().default(null),
  /**
   * Hidden (Settings → Security): not shown anywhere in the app and skipped by every account chain.
   * Its login is left alone.
   */
  hidden: z.boolean().default(false),
  /**
   * Why this account can't log in on this machine (cloud sync brought a second Cursor account here,
   * and Cursor keeps one login per machine). It stays logged out. Never synced. Kept in `cloud.json`
   * (`blockedAccounts`), so accounts.json keeps its pre-sync shape: AccountService fills it in.
   * A value in this file is legacy (v0.1.61) and still honoured; no default, so nothing adds it.
   */
  blocked: z.string().max(500).nullable().optional(),
  createdAt: timestampNow(),
  updatedAt: timestampNow(),
});
export type Account = z.infer<typeof Account>;

export const AccountsFile = z.object({
  accounts: z.array(Account).default([]),
});
export type AccountsFile = z.infer<typeof AccountsFile>;

/** One of a subscription's usage windows, as the CLI last reported it. */
export const UsageWindow = z.object({
  /** Fraction of the window used (0–1; can pass 1 when usage runs past the cap). */
  utilization: z.number().min(0),
  resetsAt: Timestamp,
});
export type UsageWindow = z.infer<typeof UsageWindow>;

/**
 * A Claude subscription's usage, from the `rate_limit_event` every run streams (its `unifiedWindows`):
 * the current 5-hour session and the week. No login or token is read to get it.
 */
export const UsageLimits = z.object({
  session: UsageWindow.nullable(),
  weekly: UsageWindow.nullable(),
  /** When a run last reported it. */
  updatedAt: Timestamp,
});
export type UsageLimits = z.infer<typeof UsageLimits>;

/**
 * `.data/usage-limits.json`: the last usage each account's runs reported, by account id. Written only
 * once a run reports some (never created on load), never synced.
 */
export const UsageLimitsFile = z.object({
  accounts: z.record(z.string(), UsageLimits).default({}),
});
export type UsageLimitsFile = z.infer<typeof UsageLimitsFile>;
