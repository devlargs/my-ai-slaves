import type { Repo, RepoView } from "@my-ai-slaves/shared";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { setRepoNames, useApi } from "@/lib/hooks";
import { parseReposView, REPOS_VIEW_KEY, type ReposView } from "@/lib/repos-view";
import { storageGet, storageSet } from "@/lib/utils";
import { isWindowActive } from "@/lib/window-active";
import { FILTER_KEY, type LabelCount } from "./repos.types";
import { collectLabels, filterReposByLabel, repoIdFromHash, resolveLabelFilter, sortRepos } from "./repos.utils";

export interface ReposPageState {
  repos: RepoView[] | undefined;
  sorted: RepoView[];
  shown: RepoView[];
  view: ReposView;
  pickView: (next: ReposView) => void;
  expanded: Set<string>;
  running: Set<string>;
  visited: string[];
  /** The repo opened from the grid, if it is still there (removed or hidden repos fall back to the grid). */
  opened: RepoView | null;
  allLabels: LabelCount[];
  labelNames: string[];
  activeFilter: string | null;
  unlabelled: number;
  pickFilter: (next: string | null) => void;
  toggle: (id: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
  openRepo: (id: string) => void;
  backToGrid: () => void;
  registered: (repo: RepoView) => void;
  replace: (repo: Repo) => void;
  removed: (id: string) => void;
}

export function useReposPage(): ReposPageState {
  const { data: repos, setData, reload } = useApi<RepoView[]>(() => api.getRepos(), [], "repos");
  // Grid of folder tiles (the default) or the list of cards; remembered across visits.
  const [view, setView] = useState<ReposView>(() => parseReposView(storageGet(REPOS_VIEW_KEY)));
  const pickView = (next: ReposView) => {
    setView(next);
    storageSet(REPOS_VIEW_KEY, next);
  };
  // Grid view: the repo opened from its tile (shown on its own), and the ones opened earlier in this
  // visit, kept mounted but hidden so an unsaved repo prompt survives going back to the grid.
  const [openId, setOpenId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  // Every repo starts collapsed each time the page opens, except the ones with a script running.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  // Repos with a script running: marked on their tile; refreshed with the reachability below.
  const [running, setRunning] = useState<Set<string>>(() => new Set());
  const loadRunning = () =>
    api
      .getRunningScriptRepos()
      .then(({ repoIds }) => {
        setRunning(new Set(repoIds));
        return repoIds;
      })
      .catch(() => [] as string[]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page opens
  useEffect(() => {
    void loadRunning().then((repoIds) => {
      if (repoIds.length > 0) updateExpanded((set) => {
        for (const id of repoIds) set.add(id);
      });
    });
  }, []);

  const sorted = useMemo(() => sortRepos(repos ?? []), [repos]);

  const updateExpanded = (change: (set: Set<string>) => void) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      change(next);
      return next;
    });
  const toggle = (id: string) => updateExpanded((set) => (set.has(id) ? set.delete(id) : set.add(id)));
  const scrollTo = (id: string) =>
    requestAnimationFrame(() => document.getElementById(`repo-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
  /** Grid view: show one repo's full card instead of the grid. */
  const openRepo = (id: string) => {
    setOpenId(id);
    setVisited((list) => (list.includes(id) ? list : [...list, id]));
    scrollTo(id);
  };
  const backToGrid = () => {
    setOpenId(null);
    // Drop "?repo=" so following the same link again opens the repo again.
    if (location.hash.includes("?")) history.replaceState(null, "", location.hash.split("?")[0]);
  };
  /** Open a repo the way the current view does: on its own in the grid, expanded and scrolled to in the list. */
  const reveal = (id: string, inView: ReposView) => {
    if (inView === "grid") openRepo(id);
    else {
      updateExpanded((set) => set.add(id));
      scrollTo(id);
    }
  };

  // "#/repos?repo=<id>" (e.g. from the "repos need their path" alert): open that repo and scroll to it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: listens for the whole visit
  useEffect(() => {
    const go = () => {
      const id = repoIdFromHash(location.hash);
      if (id) reveal(id, parseReposView(storageGet(REPOS_VIEW_KEY)));
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  // Reachability is re-checked on the server every minute; refresh what we show as well.
  // biome-ignore lint/correctness/useExhaustiveDependencies: interval
  useEffect(() => {
    const t = setInterval(() => {
      if (!isWindowActive()) return; // nothing to refresh while the window isn't the active one
      void api.getRepos().then(setData).catch(() => {});
      void loadRunning();
    }, 30_000);
    return () => clearInterval(t);
  }, []);

  // Tasks and History show these names too.
  useEffect(() => {
    if (repos) setRepoNames(repos);
  }, [repos]);

  // Filter by label (e.g. personal vs company); remembered across visits.
  const [filter, setFilter] = useState<string | null>(() => storageGet(FILTER_KEY));
  const pickFilter = (next: string | null) => {
    setFilter(next);
    storageSet(FILTER_KEY, next ?? "");
  };
  const allLabels = useMemo(() => collectLabels(repos ?? []), [repos]);
  const activeFilter = resolveLabelFilter(filter, allLabels);
  const unlabelled = sorted.filter((r) => r.labels.length === 0).length;
  const shown = filterReposByLabel(sorted, activeFilter);

  const replace = (repo: Repo) => setData((list) => list?.map((r) => (r.id === repo.id ? { ...r, ...repo } : r)));
  const removed = (id: string) => {
    updateExpanded((set) => set.delete(id));
    setVisited((list) => list.filter((v) => v !== id));
    if (openId === id) backToGrid();
    void reload();
  };
  const registered = (repo: RepoView) => {
    reveal(repo.id, view); // open the one you just added
    void reload();
  };
  const labelNames = allLabels.map((l) => l.label);
  const opened = view === "grid" && openId ? (sorted.find((r) => r.id === openId) ?? null) : null;

  return {
    repos,
    sorted,
    shown,
    view,
    pickView,
    expanded,
    running,
    visited,
    opened,
    allLabels,
    labelNames,
    activeFilter,
    unlabelled,
    pickFilter,
    toggle,
    expandAll: () =>
      updateExpanded((set) => {
        for (const r of shown) set.add(r.id);
      }),
    collapseAll: () => updateExpanded((set) => set.clear()),
    openRepo,
    backToGrid,
    registered,
    replace,
    removed,
  };
}
