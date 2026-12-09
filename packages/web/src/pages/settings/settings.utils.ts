import type { AccountView, DataFileRecovery, ProviderId, Settings, SshHosts, UpdateSettingsRequest } from "@my-ai-slaves/shared";
import { LABEL_RE, SAME_HOST } from "./settings.types";

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ── SSH hosts ───────────────────────────────────────────────────────────────

type SshHost = SshHosts["hosts"][number];

/** The names this computer can use for a saved host: the saved name itself, then every other local host. */
export function sshHostOptions(h: SshHost, local: SshHosts["local"]): { value: string; label: string }[] {
  return [
    { value: SAME_HOST, label: h.inConfig ? `${h.host} (same name)` : `${h.host} (not in ~/.ssh/config)` },
    ...local
      .filter((l) => l.host !== h.host)
      .map((l) => ({ value: l.host, label: l.hostname ? `${l.host} (${l.hostname})` : l.host })),
  ];
}

/** Neither mapped here nor a host in this computer's ~/.ssh/config. */
export function sshHostMissing(h: SshHost): boolean {
  return !h.alias && !h.inConfig;
}

/** The Select value back to the alias to save (null = the saved name itself). */
export function sshAliasFromValue(value: string): string | null {
  return value === SAME_HOST ? null : value;
}

// ── Data files repaired on startup ──────────────────────────────────────────

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function onlyBackups(recoveries: DataFileRecovery[]): boolean {
  return recoveries.every((r) => r.outcome === "backup");
}

/** What happened to one data file, shown after its name. */
export function recoveryDetail(r: DataFileRecovery): string {
  return r.outcome === "backup"
    ? ": copied before the first cloud sync"
    : r.outcome === "salvaged"
      ? `: dropped ${r.dropped.length} invalid ${r.dropped.length === 1 ? "entry" : "entries"} (${r.dropped.join(", ")}), kept the rest`
      : ": couldn't be read, so it was reset to blank";
}

// ── Accounts ────────────────────────────────────────────────────────────────

export function isValidLabel(label: string): boolean {
  return LABEL_RE.test(label);
}

/** The label suggested when an SSH host is picked: its first name part, made label-safe, plus "-claude". */
export function defaultLabelForHost(host: string): string {
  return `${host.split(".")[0]?.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}-claude`;
}

/** Whether `host` (null = this computer) already has an account for `provider`. */
export function hasAccountOn(accounts: AccountView[], host: string | null, provider: ProviderId): boolean {
  return accounts.some((a) => (a.host ?? null) === host && a.provider === provider);
}

/** Not logged in (or not known to be): the login button is the main action. */
export function needsLogin(account: Pick<AccountView, "status">): boolean {
  return account.status === "logged-out" || account.status === "unknown";
}

export function showsUsageBars(account: Pick<AccountView, "usageLimits">): boolean {
  return Boolean(account.usageLimits && (account.usageLimits.session || account.usageLimits.weekly));
}

// ── General settings ────────────────────────────────────────────────────────

/** Unsaved edits in the General card. Committers are saved by their own card, so they don't count here. */
export function generalDirty(data: Settings, draft: UpdateSettingsRequest): boolean {
  const { updatedAt: _u, committers: _c, defaultCommitterId: _d, ...saved } = data;
  const { committers: _dc, defaultCommitterId: _dd, ...draftRest } = draft;
  return JSON.stringify(saved) !== JSON.stringify(draftRest);
}

/**
 * The General card's draft once new settings arrive (e.g. pulled from another machine): they show at once, unless
 * there are unsaved edits against what was shown before, which stay.
 */
export function nextDraft(
  current: UpdateSettingsRequest | null,
  before: Settings | null,
  data: Settings,
): UpdateSettingsRequest {
  const { updatedAt: _ignored, ...rest } = data;
  return current && before && generalDirty(before, current) ? current : rest;
}

/** A model field: blank means the CLI default (null). */
export function modelOrNull(value: string): string | null {
  return value.trim() ? value : null;
}

/** A number field that falls back to 1 when empty or not a number. */
export function numberOrOne(value: string): number {
  return Number(value) || 1;
}

/** The issue polling interval: whole minutes, 1 to 1440. */
export function clampPollMinutes(value: string): number {
  return Math.min(1440, Math.max(1, Math.round(Number(value)) || 1));
}
