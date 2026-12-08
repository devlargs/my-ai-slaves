import { z } from "zod";
import { formatLocalIso } from "../time";

/** ISO 8601 timestamp with a timezone offset. */
export const Timestamp = z.iso.datetime({ offset: true });

/** Timestamp field that is filled with "now" when missing from a hand-edited file. */
export const timestampNow = () => Timestamp.default(() => formatLocalIso());

export const ProviderId = z.enum(["claude-code", "cursor-agent", "antigravity"]);
export type ProviderId = z.infer<typeof ProviderId>;

/** How each CLI is named in the app (Antigravity is the CLI Google AI Pro / Gemini subscriptions run on). */
export const PROVIDER_NAMES: Record<ProviderId, string> = {
  "claude-code": "Claude Code",
  "cursor-agent": "Cursor Agent",
  antigravity: "Gemini (Antigravity)",
};

/** Short name in sentences ("Only one Gemini account…"). */
export const PROVIDER_SHORT_NAMES: Record<ProviderId, string> = {
  "claude-code": "Claude Code",
  "cursor-agent": "Cursor",
  antigravity: "Gemini",
};

/**
 * CLIs that keep their login in the system keyring under a fixed name: one local account per computer, since a
 * second would share the first one's login.
 */
export const SINGLE_LOGIN_PROVIDERS: readonly ProviderId[] = ["cursor-agent", "antigravity"];
