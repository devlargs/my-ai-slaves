import type { RepoPrompt } from "@my-ai-slaves/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BoundPrompts, PromptSource } from "@/components/prompt-picker/prompt-picker.types";
import { defaultIds } from "@/components/prompt-picker/prompt-picker.utils";
import { api } from "@/lib/api";

const NO_PROMPTS: RepoPrompt[] = [];

export interface RepoPromptSets {
  source: (repo: string) => PromptSource;
  bound: (repo: string) => BoundPrompts;
  /** Ticked ids per repo; a repo whose list hasn't loaded yet is left out (the server sends its defaults). */
  tickedFor: (repo: string) => string[] | undefined;
  resetToDefaults: () => void;
  /** Tick exactly these per repo (repos left out keep their defaults), even if their lists are still loading. */
  preset: (ticks: Record<string, string[]>) => void;
  count: number;
}

/**
 * The prompts of every repo ticked for a task (the main one first), and which are ticked from each.
 * A repo's default prompts come pre-ticked when it's added.
 */
export function useRepoPromptSets(repoIds: string[]): RepoPromptSets {
  const [lists, setLists] = useState<Record<string, RepoPrompt[]>>({});
  const [ticked, setTicked] = useState<Record<string, string[]>>({});
  const requested = useRef(new Set<string>());
  /** Ticks to use instead of the defaults once a repo's list loads (a draft loaded back into the composer). */
  const presets = useRef<Record<string, string[]>>({});

  const load = useCallback((repo: string, tickDefaults: boolean) => {
    api
      .getRepoPrompts(repo)
      .then((prompts) => {
        setLists((prev) => ({ ...prev, [repo]: prompts }));
        const preset = presets.current[repo];
        delete presets.current[repo];
        if (preset) setTicked((prev) => ({ ...prev, [repo]: preset }));
        else if (tickDefaults) setTicked((prev) => ({ ...prev, [repo]: defaultIds(prompts) }));
      })
      .catch(() => {});
  }, []);

  const key = repoIds.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the list of repos
  useEffect(() => {
    for (const repo of [...requested.current]) {
      if (repoIds.includes(repo)) continue;
      // Dropped: forget its ticks, so adding it again starts from its defaults.
      requested.current.delete(repo);
      delete presets.current[repo];
      setTicked(({ [repo]: _, ...rest }) => rest);
    }
    for (const repo of repoIds) {
      if (requested.current.has(repo)) continue;
      requested.current.add(repo);
      load(repo, true);
    }
  }, [key, load]);

  const source = (repo: string): PromptSource => ({
    prompts: lists[repo] ?? NO_PROMPTS,
    loadedFor: lists[repo] ? repo : null,
    reload: () => load(repo, false),
  });
  const bound = (repo: string): BoundPrompts => ({
    ids: ticked[repo] ?? [],
    setIds: (update) =>
      setTicked((prev) => {
        const current = prev[repo] ?? [];
        const next = typeof update === "function" ? update(current) : update;
        return next === current ? prev : { ...prev, [repo]: next };
      }),
  });
  const tickedFor = (repo: string): string[] | undefined => (lists[repo] ? (ticked[repo] ?? []) : undefined);
  const resetToDefaults = () =>
    setTicked(Object.fromEntries(Object.entries(lists).map(([repo, prompts]) => [repo, defaultIds(prompts)])));
  const preset = (ticks: Record<string, string[]>) => {
    for (const [repo, ids] of Object.entries(ticks)) {
      // Not loaded, or about to load again (re-added): its load would tick the defaults over these.
      if (!lists[repo] || !requested.current.has(repo)) presets.current[repo] = ids;
    }
    setTicked((prev) => ({ ...prev, ...ticks }));
  };
  const count = repoIds.reduce((n, repo) => n + (ticked[repo]?.length ?? 0), 0);
  return { source, bound, tickedFor, resetToDefaults, preset, count };
}
