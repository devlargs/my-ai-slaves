import type { ScriptRun, ScriptRunInfo } from "@my-ai-slaves/shared";
import { OUTPUT_CAP } from "@/components/repo-scripts/repo-scripts.types";

// Colour codes and other terminal escapes: shown as plain text here.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching terminal escapes on purpose
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][A-Za-z0-9]/g;

/** The output without terminal escapes. */
export const clean = (text: string): string => text.replace(ANSI, "");

/** Adds or removes a name (a new set). */
export function withName(set: ReadonlySet<string>, name: string, on: boolean): Set<string> {
  const next = new Set(set);
  if (on) next.add(name);
  else next.delete(name);
  return next;
}

/** Appends the pending output (by run id) to each script's latest run, keeping the last `cap` characters. */
export function appendChunks(
  runs: Record<string, ScriptRun>,
  chunks: ReadonlyMap<string, string>,
  cap: number = OUTPUT_CAP,
): Record<string, ScriptRun> {
  const next = { ...runs };
  for (const [name, r] of Object.entries(runs)) {
    const chunk = chunks.get(r.id);
    if (chunk) next[name] = { ...r, output: (r.output + chunk).slice(-cap) };
  }
  return next;
}

/** A script's run after an update: the output carries over only while it's the same run. */
export function updatedRun(runs: Record<string, ScriptRun>, run: ScriptRunInfo): Record<string, ScriptRun> {
  const old = runs[run.script];
  const output = old && old.id === run.id ? old.output : "";
  return { ...runs, [run.script]: { ...run, output } };
}
