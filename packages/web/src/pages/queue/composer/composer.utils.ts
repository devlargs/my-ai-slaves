import {
  type AccountView,
  CLAUDE_MODEL_ALIASES,
  type PromptPreviewResponse,
  type ProviderId,
  type RepoView,
  TASK_EFFORTS,
  type TaskEffort,
  type TaskMode,
} from "@my-ai-slaves/shared";
import { usedAccountIds } from "@/lib/account-usage";
import { CHAIN, DEFAULT_PICK } from "../drafts";
import { EFFORT_LABELS, type PickOption } from "./composer.types";

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A saved effort pick, if it's still one of the efforts (else the default). */
export const parseEffort = (saved: string | null): string =>
  TASK_EFFORTS.some((e) => e === saved) ? (saved as TaskEffort) : DEFAULT_PICK;

/** A repo without its folder on this machine (cloud sync, or moved) can't be picked until its path is set. */
export function usableRepos(repos: RepoView[] | undefined): RepoView[] | undefined {
  return repos?.filter((r) => !(r.needsPath || (!r.host && r.availability.state === "path-missing")));
}

/**
 * The repo picks once the repo list is known: the first repo when the remembered one is gone, and only
 * the other repos that can go with the main one (same machine).
 */
export function reconcileRepos(
  repos: RepoView[],
  repo: string | undefined,
  extras: string[],
): { main: string | undefined; extras: string[] } {
  const main = repos.find((r) => r.id === repo) ?? repos[0];
  const valid = extras.filter((id) => {
    const r = repos.find((x) => x.id === id);
    return r && r.id !== main?.id && (r.host ?? null) === (main?.host ?? null);
  });
  return { main: main?.id, extras: valid };
}

/** Model and effort are Claude Code flags: nothing to pick when the task is sent to a Cursor or Gemini account. */
export const notClaude = (provider: ProviderId | undefined): boolean => provider === "cursor-agent" || provider === "antigravity";

export function modelOptions(model: string): PickOption[] {
  return [
    { value: DEFAULT_PICK, label: "Default model" },
    ...CLAUDE_MODEL_ALIASES.map((m) => ({ value: m as string, label: capitalize(m) })),
    // A model the list doesn't have (a draft queued through the API with a full model name).
    ...(model !== DEFAULT_PICK && !CLAUDE_MODEL_ALIASES.some((m) => m === model) ? [{ value: model, label: model }] : []),
  ];
}

export function effortOptions(): PickOption[] {
  return [
    { value: DEFAULT_PICK, label: "Default effort" },
    ...TASK_EFFORTS.map((e) => ({ value: e as string, label: EFFORT_LABELS[e] })),
  ];
}

/**
 * The subscriptions the Account picker lists: the ones Settings lists (in a usable repo's chain) plus the one
 * already picked; every one that can take the task when that leaves none.
 */
export function listedAccounts(accounts: AccountView[], repos: RepoView[] | undefined, picked: string): AccountView[] {
  const used = usedAccountIds(
    accounts.map((a) => a.id),
    repos,
  );
  const listed = accounts.filter((a) => used.has(a.id) || a.id === picked);
  return listed.length > 0 ? listed : accounts;
}

/** The Account picker: the repo's chain (not for a no-repo task), then each subscription. */
export function accountOptions(accounts: AccountView[], bare: boolean): PickOption[] {
  return [
    ...(bare ? [] : [{ value: CHAIN, label: "Repo's account chain" }]),
    ...accounts.map((a) => ({ value: a.id, label: `${a.label} · ${a.status}` })),
  ];
}

/** Why model and effort can or can't be picked, for the pickers' tooltip. */
export function modelTitle(cursorOnly: boolean, provider: ProviderId | undefined): string {
  return cursorOnly
    ? `Model and effort are Claude Code options. ${provider === "antigravity" ? "Gemini" : "Cursor"} uses the model from Settings.`
    : "Model and effort for this task's Claude Code runs. Cursor and Gemini accounts use the model from Settings.";
}

/** The ticked prompts of each other repo whose list has loaded. */
export function extraPromptIds(extras: string[], tickedFor: (repo: string) => string[] | undefined): Record<string, string[]> {
  return Object.fromEntries(
    extras.flatMap((r) => {
      const ids = tickedFor(r);
      return ids ? [[r, ids]] : [];
    }),
  );
}

type ComposerContent = {
  setMessage: (text: string) => void;
  files: { clear: () => void };
  bound: { setIds: (ids: string[]) => void };
  repoSets: { resetToDefaults: () => void };
  setMode: (mode: TaskMode) => void;
};

/** Back to a new task, after queueing or closing a draft. The other picks stay (queueing resets model and effort itself). */
export function emptyComposer({ setMessage, files, bound, repoSets, setMode }: ComposerContent): void {
  setMessage("");
  files.clear();
  bound.setIds([]);
  repoSets.resetToDefaults();
  setMode("auto");
}

/** The preview's layer badges: the optional layers only when they're included. */
export function previewLayers(layers: PromptPreviewResponse["layers"]): PromptPreviewResponse["layers"] {
  return layers.filter((l) => !["attachments", "prompts", "repo", "repos"].includes(l.name) || l.included);
}

