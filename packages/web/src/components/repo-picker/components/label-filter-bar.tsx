import { TagIcon } from "lucide-react";
import type { ReactElement } from "react";
import { LabelColorsButton, labelColorAttr } from "@/components/label-badge";
import { FilterChip } from "@/components/repo-picker/components/filter-chip";
import { NO_LABEL } from "@/components/repo-picker/repo-picker.types";
import { useLabelColor } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export interface LabelFilterBarProps {
  labels: string[];
  hasUnlabelled: boolean;
  activeFilter: string | null;
  onPick: (filter: string | null) => void;
}

/** All, each label, No label, and the label colours button. */
export function LabelFilterBar({ labels, hasUnlabelled, activeFilter, onPick }: LabelFilterBarProps): ReactElement {
  const colorOf = useLabelColor();
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-rule p-2" role="radiogroup" aria-label="Filter by label">
      <FilterChip active={activeFilter === null} onClick={() => onPick(null)}>
        All
      </FilterChip>
      {labels.map((label) => (
        <FilterChip key={label} active={activeFilter === label} onClick={() => onPick(label)}>
          <TagIcon className={cn("size-3", activeFilter !== label && "label-dot")} {...labelColorAttr(colorOf(label))} />
          {label}
        </FilterChip>
      ))}
      {hasUnlabelled && (
        <FilterChip active={activeFilter === NO_LABEL} onClick={() => onPick(NO_LABEL)}>
          No label
        </FilterChip>
      )}
      <LabelColorsButton labels={labels} className="ml-auto" />
    </div>
  );
}
