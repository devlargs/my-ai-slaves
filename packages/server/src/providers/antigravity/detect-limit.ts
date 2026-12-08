import type { LimitInfo } from "../types";

/**
 * Antigravity documents no quota error format: a failed headless run exits non-zero with its reason on stderr and in
 * the result's `error`. These starter patterns are guesses until we see a real one; settings.json →
 * providers.antigravity.limitPatterns replaces them when non-empty. Only tried on a run that produced no agent output
 * (see AntigravityStreamParser.finish), line by line.
 */
export const DEFAULT_ANTIGRAVITY_LIMIT_PATTERNS = [
  "quota",
  "resource.?exhausted",
  "rate.?limit",
  "usage limit",
  "limit (?:has been )?reached",
  "out of (?:usage|credits|requests)",
  "\\b429\\b",
];

const LOGGED_OUT = /not logged in|not authenticated|authentication required|please (?:sign|log) ?in|unauthori[sz]ed|\b401\b/i;

function compile(patterns: string[]): RegExp[] {
  return patterns.flatMap((p) => {
    try {
      return [new RegExp(p, "i")];
    } catch {
      return [];
    }
  });
}

export function detectAntigravityLimit(text: string, configuredPatterns: string[]): LimitInfo | null {
  const patterns = compile(configuredPatterns.length > 0 ? configuredPatterns : DEFAULT_ANTIGRAVITY_LIMIT_PATTERNS);
  const lines = text.split("\n").filter((l) => l.trim());
  for (const re of patterns) {
    const line = lines.find((l) => re.test(l));
    if (line !== undefined) return { resetsAt: null, reason: line.trim().slice(0, 300) };
  }
  return null;
}

export function detectAntigravityLoggedOut(text: string): string | null {
  const line = text.split("\n").find((l) => LOGGED_OUT.test(l));
  return line ? line.trim().slice(0, 300) : null;
}
