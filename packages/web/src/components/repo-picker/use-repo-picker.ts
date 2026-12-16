import { NO_REPO, type RepoView } from "@my-ai-slaves/shared";
import { useMemo, useState } from "react";
import { FILTER_KEY, type RepoSelection } from "@/components/repo-picker/repo-picker.types";
import { byName, collectLabels, matchesFilter, onlyMatch, resolveFilter } from "@/components/repo-picker/repo-picker.utils";
import { storageGet, storageSet } from "@/lib/utils";

export interface RepoPickerModel {
  open: boolean;
  setOpen: (open: boolean) => void;
  main: RepoView | undefined;
  extras: RepoView[];
  /** No repository: an Ask-only question on a picked subscription. */
  bare: boolean;
  labels: string[];
  hasUnlabelled: boolean;
  activeFilter: string | null;
  shown: RepoView[];
  pickFilter: (next: string | null) => void;
  pick: (repo: RepoView) => void;
  pickNoRepo: () => void;
}

/** The repo picker's state: the sorted list, the label filter (remembered) and picking. */
export function useRepoPicker(unsorted: RepoView[], value: RepoSelection, onChange: (next: RepoSelection) => void): RepoPickerModel {
  const [open, setOpen] = useState(false);
  // Listed alphabetically by name (then machine), whatever order they were added in.
  const repos = useMemo(() => [...unsorted].sort(byName), [unsorted]);
  const main = repos.find((r) => r.id === value.main);
  const extras = value.extras.map((id) => repos.find((r) => r.id === id)).filter((r): r is RepoView => Boolean(r));
  const selected = new Set([value.main]);
  const bare = value.main === NO_REPO;

  // Filter the list by label (remembered across visits). The picked repo always stays visible.
  const [filter, setFilter] = useState<string | null>(() => storageGet(FILTER_KEY) || null);
  const labels = useMemo(() => collectLabels(repos), [repos]);
  const hasUnlabelled = repos.some((r) => r.labels.length === 0);
  const activeFilter = resolveFilter(filter, labels, hasUnlabelled);
  const shown = repos.filter((r) => selected.has(r.id) || matchesFilter(r, activeFilter));

  // Changing the label clears the selection, so only repos with that label show; a label with a single repo picks it.
  const pickFilter = (next: string | null) => {
    setFilter(next);
    storageSet(FILTER_KEY, next ?? "");
    if (next === activeFilter) return;
    const only = onlyMatch(repos, next);
    if (only) onChange({ main: only.id, extras: [] });
    else if (main || bare || value.extras.length > 0) onChange({ main: undefined, extras: [] });
  };

  const pick = (repo: RepoView) => {
    onChange({ main: repo.id, extras: [] });
    setOpen(false);
  };
  const pickNoRepo = () => {
    onChange({ main: NO_REPO, extras: [] });
    setOpen(false);
  };

  return { open, setOpen, main, extras, bare, labels, hasUnlabelled, activeFilter, shown, pickFilter, pick, pickNoRepo };
}
