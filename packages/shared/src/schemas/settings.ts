import { z } from "zod";
import { timestampNow } from "./common";

export const ClaudeCodeSettings = z.object({
  binary: z.string().min(1).default("claude"),
  model: z.string().min(1).nullable().default(null),
  permissionMode: z
    .enum(["auto", "acceptEdits", "manual", "dontAsk", "plan", "bypassPermissions"])
    .default("auto"),
});

export const CursorAgentSettings = z.object({
  binary: z.string().min(1).default("agent"),
  model: z.string().min(1).nullable().default(null),
  permissionMode: z.enum(["auto-review", "allowlist", "force"]).default("auto-review"),
  /** Case-insensitive regexes matched against stderr. Empty = use the built-in starter list. */
  limitPatterns: z.array(z.string()).default([]),
});

export const AntigravitySettings = z.object({
  binary: z.string().min(1).default("agy"),
  model: z.string().min(1).nullable().default(null),
  /** auto: `--mode auto`; accept-edits: `--mode accept-edits`; skip-permissions: `--dangerously-skip-permissions`. */
  permissionMode: z.enum(["auto", "accept-edits", "skip-permissions"]).default("auto"),
  /** Case-insensitive regexes matched against the run's error. Empty = use the built-in starter list. */
  limitPatterns: z.array(z.string()).default([]),
});
export type AntigravitySettings = z.infer<typeof AntigravitySettings>;

/** A saved git identity (Settings page); repos pick one to commit as. */
export const Committer = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  email: z.email().max(200),
  /** Short tag shown next to the identity (e.g. "Work", "Personal"). App only; never sent to git or a CLI. */
  label: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .default(null)
    .transform((v) => v || null),
});
export type Committer = z.infer<typeof Committer>;

export const SettingsFile = z.object({
  basePrompt: z.string().default(""),
  maxParallelTasks: z.int().min(1).max(16).default(2),
  limitCooldownMinutes: z.int().min(1).default(60),
  /** Saved identities repos can commit as. */
  committers: z.array(Committer).default([]),
  /** Used by repos that don't pick one. null = your git config. */
  defaultCommitterId: z.string().min(1).nullable().default(null),
  /**
   * Show commit authors' pictures in the commit graph. Off by default: when on, the server asks GitHub (through
   * the gh CLI's login) for each author's profile picture, then gravatar.com (the browser never does); with
   * neither, or when off, the graph shows the author's initials and nothing leaves the machine.
   */
  commitAvatars: z.boolean().default(false),
  /**
   * While the app is open, check GitHub (through the gh CLI's login) every `githubIssuePollMinutes` for new
   * issues on repos with issue import turned on, and queue each one as a task. Off by default.
   */
  githubIssuePolling: z.boolean().default(false),
  /** How often issue polling checks GitHub, in minutes (1 to 1440). */
  githubIssuePollMinutes: z.int().min(1).max(1440).default(2),
  providers: z
    .object({
      "claude-code": ClaudeCodeSettings.prefault({}),
      "cursor-agent": CursorAgentSettings.prefault({}),
      /** Added with the Antigravity CLI: no default, so older files load unchanged (see antigravitySettings). */
      antigravity: AntigravitySettings.optional(),
    })
    .prefault({}),
  updatedAt: timestampNow(),
});
export type SettingsFile = z.infer<typeof SettingsFile>;

/** The Antigravity settings, with their defaults when the file has none yet. */
export function antigravitySettings(settings: Pick<SettingsFile, "providers">): AntigravitySettings {
  return settings.providers.antigravity ?? AntigravitySettings.parse({});
}
