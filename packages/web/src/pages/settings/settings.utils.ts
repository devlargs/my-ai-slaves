import type {
  AccountView,
  Committer,
  DataFileRecovery,
  DataFolderUsage,
  DesktopUpdateState,
  ProviderId,
  Settings,
  SshHosts,
  UpdateSettingsRequest,
} from "@my-ai-slaves/shared";
import { type CommittersPatch, EMAIL_RE, LABEL_RE, SAME_HOST } from "./settings.types";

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

// ── Committers ──────────────────────────────────────────────────────────────

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export function committerValid(name: string, email: string): boolean {
  return name.trim() !== "" && isValidEmail(email);
}

export interface CommitterFields {
  name: string;
  email: string;
  label: string;
}

/** The committer as saved from the form fields (trimmed; a blank label is none). */
export function committerFromFields(id: string, fields: CommitterFields): Committer {
  return { id, name: fields.name.trim(), email: fields.email.trim(), label: fields.label.trim() || null };
}

export function committerDirty(committer: Committer, fields: CommitterFields): boolean {
  return (
    fields.name.trim() !== committer.name ||
    fields.email.trim() !== committer.email ||
    (fields.label.trim() || null) !== committer.label
  );
}

/** Adds a committer; the first one becomes the default, so it applies right away. */
export function addCommitter(current: CommittersPatch, committer: Committer): CommittersPatch {
  return {
    committers: [...current.committers, committer],
    defaultCommitterId: current.defaultCommitterId ?? committer.id,
  };
}

export function replaceCommitter(current: CommittersPatch, edited: Committer): CommittersPatch {
  return {
    committers: current.committers.map((x) => (x.id === edited.id ? edited : x)),
    defaultCommitterId: current.defaultCommitterId,
  };
}

export function removeCommitter(current: CommittersPatch, id: string): CommittersPatch {
  return {
    committers: current.committers.filter((x) => x.id !== id),
    defaultCommitterId: current.defaultCommitterId === id ? null : current.defaultCommitterId,
  };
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

// ── Desktop app ─────────────────────────────────────────────────────────────

type DataItem = DataFolderUsage["items"][number];

/** The five biggest non-empty top-level items (the server lists them biggest first). */
export function topDataItems(usage: DataFolderUsage | undefined): DataItem[] {
  return usage?.items.filter((i) => i.bytes > 0).slice(0, 5) ?? [];
}

/** An item's bar width as a share of the whole folder (at least 2%). */
export function usageBarWidth(bytes: number, total: number | undefined): string {
  return `${Math.max(2, Math.round((bytes / Math.max(1, total ?? 1)) * 100))}%`;
}

/** Downloading or installing: no other update action until it's done. */
export function updateInProgress(status: DesktopUpdateState["status"]): boolean {
  return status === "downloading" || status === "installing";
}

/** The line under the app's version: what the updater is doing or found. */
export function updateLine(
  checking: boolean,
  status: DesktopUpdateState["status"],
  update: DesktopUpdateState | null,
  checked: string,
): string {
  if (checking) return "Checking for updates…";
  switch (status) {
    case "latest":
      return `This is the latest version${checked ? ` (${checked})` : ""}.`;
    case "available":
      return update?.rosetta
        ? `The Apple Silicon build of version ${update.newVersion} is ready to install.`
        : `Version ${update?.newVersion} is available.`;
    case "manual":
      return `Version ${update?.newVersion} is available, but has no checksum to verify it, so it can't install from the app.`;
    case "downloading":
      return `Downloading ${update?.newVersion}… ${update?.percent ?? 0}%`;
    case "installing":
      return "Installing; the app restarts in a moment.";
    case "error":
      return update?.error ?? "The last check failed.";
    default:
      return "Checks on launch and every 6 hours.";
  }
}
