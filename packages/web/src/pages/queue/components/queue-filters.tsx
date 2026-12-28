import { ClockIcon, XIcon } from "lucide-react";
import { FilterSelect, filterTriggerClass, RepoFilter } from "@/components/filter-select";
import { statusOptions } from "../queue-page.utils";
import type { QueuePageState } from "../use-queue-page";

type QueueFiltersProps = { page: QueuePageState };

/** The row under the queue's search box: the Status and Repo dropdowns, the Latest sort and Clear. */
export function QueueFilters({ page }: QueueFiltersProps) {
  const { view } = page;
  const latest = view.sort === "latest";
  return (
    <div role="group" aria-label="Filter and sort the queue" className="mt-2 flex flex-wrap gap-1">
      <FilterSelect
        label="Status"
        options={statusOptions(page.counts)}
        total={page.tasks.length}
        value={view.statuses}
        onChange={page.setStatuses}
      />
      <RepoFilter repos={page.repoCounts} value={view.repos} onChange={page.setRepos} total={page.tasks.length} />
      <button
        type="button"
        aria-pressed={latest}
        title="Newest first, by when you last queued or replied (shows every status)"
        onClick={page.toggleLatest}
        className={filterTriggerClass(latest)}
      >
        <ClockIcon className="size-3 shrink-0" aria-hidden />
        Latest
      </button>
      {page.canClear && (
        <button
          type="button"
          onClick={page.clearFilters}
          className="inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)"
        >
          <XIcon className="size-3" aria-hidden />
          Clear
        </button>
      )}
    </div>
  );
}
