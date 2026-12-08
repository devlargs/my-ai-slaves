import { TagIcon } from "lucide-react";
import { LabelColorsButton, labelColorAttr } from "@/components/label-badge";
import { Button } from "@/components/ui/button";
import { useLabelColor } from "@/lib/hooks";
import type { ReposView } from "@/lib/repos-view";
import { cn } from "@/lib/utils";
import { type LabelCount, NO_LABEL } from "../repos.types";
import { FilterChip } from "./filter-chip";
import { ViewSwitch } from "./view-switch";

interface ReposToolbarProps {
  allLabels: LabelCount[];
  labelNames: string[];
  activeFilter: string | null;
  /** How many repos there are in all (the "All" chip). */
  total: number;
  unlabelled: number;
  onFilter: (next: string | null) => void;
  /** Whether Expand all / Collapse all show (list view with more than one repo). */
  canExpand: boolean;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  view: ReposView;
  onPickView: (view: ReposView) => void;
}

/** Above the repos: the label filter, Expand / Collapse all and the Grid / List switch. */
export function ReposToolbar({
  allLabels,
  labelNames,
  activeFilter,
  total,
  unlabelled,
  onFilter,
  canExpand,
  onExpandAll,
  onCollapseAll,
  view,
  onPickView,
}: ReposToolbarProps) {
  const colorOf = useLabelColor();
  return (
    <div className="-mb-2 flex flex-wrap items-center gap-x-1 gap-y-2">
      {allLabels.length > 0 && (
        <div className="mr-auto flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Filter by label">
          <FilterChip active={activeFilter === null} onClick={() => onFilter(null)} count={total}>
            All
          </FilterChip>
          {allLabels.map(({ label, count }) => (
            <FilterChip key={label} active={activeFilter === label} onClick={() => onFilter(label)} count={count}>
              <TagIcon className={cn("size-3", activeFilter !== label && "label-dot")} {...labelColorAttr(colorOf(label))} />
              {label}
            </FilterChip>
          ))}
          {unlabelled > 0 && (
            <FilterChip active={activeFilter === NO_LABEL} onClick={() => onFilter(NO_LABEL)} count={unlabelled}>
              No label
            </FilterChip>
          )}
          <LabelColorsButton labels={labelNames} />
        </div>
      )}
      <span className="ml-auto flex items-center gap-1">
        {canExpand && (
          <>
            <Button size="sm" variant="ghost" onClick={onExpandAll}>
              Expand all
            </Button>
            <Button size="sm" variant="ghost" onClick={onCollapseAll}>
              Collapse all
            </Button>
          </>
        )}
        <ViewSwitch view={view} onPick={onPickView} />
      </span>
    </div>
  );
}
