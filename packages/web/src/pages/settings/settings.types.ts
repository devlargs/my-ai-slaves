import type { Settings, UpdateSettingsRequest } from "@my-ai-slaves/shared";

/** Select value for "use the saved name itself" (option values must be non-empty). */
export const SAME_HOST = "\u0000same";

/** "Hide on Mac / Windows" under each repo (Linux isn't supported yet). */
export const PLATFORM_TOGGLES = [
  ["mac", "Mac"],
  ["windows", "Windows"],
] as const;

export type HidePlatform = (typeof PLATFORM_TOGGLES)[number][0];

export const LABEL_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const THIS_MAC = "__this_mac__";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The committer fields of the settings, saved by the Committers card only. */
export type CommittersPatch = Pick<Settings, "committers" | "defaultCommitterId">;

export interface PermissionOption<M extends string> {
  value: M;
  label: string;
}

type Providers = UpdateSettingsRequest["providers"];
export type ClaudeSettings = Providers["claude-code"];
export type CursorSettings = Providers["cursor-agent"];
export type GeminiSettings = NonNullable<Providers["antigravity"]>;

/** What the CLI fieldsets edit, the same for every provider. */
export interface CliFields<M extends string> {
  binary: string;
  model: string | null;
  permissionMode: M;
}

export const CLAUDE_PERMISSION_OPTIONS: PermissionOption<ClaudeSettings["permissionMode"]>[] = (
  ["auto", "acceptEdits", "manual", "dontAsk", "plan", "bypassPermissions"] as const
).map((m) => ({
  value: m,
  label: m,
}));

export const CURSOR_PERMISSION_OPTIONS: PermissionOption<CursorSettings["permissionMode"]>[] = [
  { value: "auto-review", label: "auto-review" },
  { value: "allowlist", label: "allowlist" },
  { value: "force", label: "force (run everything)" },
];

export const GEMINI_PERMISSION_OPTIONS: PermissionOption<GeminiSettings["permissionMode"]>[] = [
  { value: "auto", label: "auto" },
  { value: "accept-edits", label: "accept-edits" },
  { value: "skip-permissions", label: "skip-permissions (run everything)" },
];

export const BASE_PROMPT_PLACEHOLDER =
  "Blank. Anything you write here is sent first, before the repo base prompt and your task message.";
