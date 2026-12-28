import { RefreshCwIcon } from "lucide-react";
import { RepoFilter } from "@/components/filter-select";
import { PanelHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HistoryListItem } from "@/pages/history/components/history-list-item";
import { emptyHistoryText } from "@/pages/history/history.utils";
import type { HistoryPageModel } from "@/pages/history/use-history-page";

interface HistoryListProps {
  page: HistoryPageModel;
}

/** The left pane: the count, Refresh, the search and the lazily paged list of ended tasks. */
export function HistoryList({ page }: HistoryListProps) {
  const { data, items, loading, search, selected, nextOffset, loadingMore } = page;
  return (
    <div className={cn("flex w-full shrink-0 flex-col border-rule lg:w-110 lg:border-r", page.item && "max-lg:hidden")}>
      <PanelHeader>
        <h2 className="title-display text-[15px]">History</h2>
        <span className="num rounded-full bg-paper-2 px-1.5 text-[11px] font-medium text-muted-foreground">
          {data?.total ?? 0}
        </span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void page.reload()} disabled={loading}>
          <RefreshCwIcon className={cn(loading && "animate-spin")} /> Refresh
        </Button>
      </PanelHeader>
      <div className="border-b border-rule px-3 py-2">
        <SearchField value={page.searchInput} onChange={page.setSearchInput} placeholder="Search history" />
        <div className="mt-2 flex flex-wrap gap-1">
          <RepoFilter
            repos={page.repoCounts}
            value={page.repos}
            onChange={page.setRepos}
            total={page.repoCounts.reduce((sum, r) => sum + r.count, 0)}
          />
        </div>
      </div>
      <div ref={page.scrollRef} className="scroll-quiet min-h-0 flex-1 overflow-auto px-3 py-3">
        {items?.length === 0 && (
          <p className="px-1 text-[13px] text-muted-foreground">
            {emptyHistoryText(search, page.repos)}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          {items?.map((h) => (
            <HistoryListItem
              key={h.taskId}
              item={h}
              selected={selected === h.taskId}
              repoName={page.repoName(h.repo)}
              onSelect={() => page.setSelected(h.taskId)}
            />
          ))}
        </div>
        {nextOffset !== null && (
          <div ref={page.sentinelRef} className="flex justify-center py-3">
            <Button size="sm" variant="ghost" onClick={() => void page.loadMore()} disabled={loadingMore}>
              {loadingMore ? "Loading…" : `Load more (${(data?.total ?? 0) - (items?.length ?? 0)} left)`}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
