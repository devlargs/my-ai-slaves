import type { HistoryItem, HistoryPage as HistoryPageData } from "@my-ai-slaves/shared";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { RepoCount } from "@/components/filter-select";
import { api, attempt } from "@/lib/api";
import { useApi, useRepoName } from "@/lib/hooks";
import { PAGE_SIZE } from "@/pages/history/history.types";
import { appendHistoryPage, firstPageSize, historyCacheKey } from "@/pages/history/history.utils";

export interface HistoryPageModel {
  searchInput: string;
  setSearchInput: (value: string) => void;
  search: string;
  /** The repos ticked in the Repo filter (none = every repo). */
  repos: string[];
  setRepos: (repos: string[]) => void;
  /** Every repo in History, with its number of tasks. */
  repoCounts: RepoCount[];
  data: HistoryPageData | undefined;
  items: HistoryItem[] | undefined;
  loading: boolean;
  reload: () => Promise<unknown>;
  repoName: (id: string) => string;
  selected: string | null;
  setSelected: (taskId: string | null) => void;
  /** The selected item, when it's still in the list. */
  item: HistoryItem | null;
  nextOffset: number | null;
  loadMore: () => Promise<void>;
  loadingMore: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  sentinelRef: RefObject<HTMLDivElement | null>;
}

/** The History list: server-side search, paging as the end scrolls into view, and the selected task. */
export function useHistoryPage(): HistoryPageModel {
  // A refresh (or coming back to the page) re-fetches as many items as are already shown, so the
  // list doesn't shrink back to the first page under the user.
  const shownRef = useRef(0);
  // The search runs on the server (History is paged), a moment after typing stops.
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const value = searchInput.trim();
    const t = setTimeout(() => setSearch(value), value ? 200 : 0);
    return () => clearTimeout(t);
  }, [searchInput]);
  const [repos, setRepos] = useState<string[]>([]);
  const { data, setData, loading, reload } = useApi<HistoryPageData>(
    () => api.history(0, firstPageSize(shownRef.current), search, repos),
    [search, repos],
    historyCacheKey(search, repos),
  );
  shownRef.current = data?.items.length ?? 0;
  const items = data?.items;
  // Kept while another search or repo loads, so the filter's options don't flicker away.
  const repoCountsRef = useRef<RepoCount[]>([]);
  if (data?.repos) repoCountsRef.current = data.repos;
  const repoName = useRepoName();
  const [selected, setSelected] = useState<string | null>(null);
  const item = items?.find((h) => h.taskId === selected) ?? null;

  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const nextOffset = data?.nextOffset ?? null;
  const loadMore = useCallback(async () => {
    if (nextOffset === null || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await attempt(api.history(nextOffset, PAGE_SIZE, search, repos));
      if (!page) return;
      setData((prev) => appendHistoryPage(prev, page));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextOffset, setData, search, repos]);

  // Load the next page when the end of the list scrolls into view.
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || nextOffset === null) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void loadMore(), {
      root: scrollRef.current,
      rootMargin: "0px 0px 300px 0px",
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [nextOffset, loadMore]);

  return {
    searchInput,
    setSearchInput,
    search,
    repos,
    setRepos,
    repoCounts: repoCountsRef.current,
    data,
    items,
    loading,
    reload,
    repoName,
    selected,
    setSelected,
    item,
    nextOffset,
    loadMore,
    loadingMore,
    scrollRef,
    sentinelRef,
  };
}
