import type { MouseEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { RefPill } from "@/components/git-graph/components/ref-pill";
import { splitRefGroups } from "@/components/git-graph/rows.utils";
import type { RefGroup } from "@/components/git-graph/view-state";

export interface RefCellProps {
  groups: RefGroup[];
  color: string;
  /** Right-click on a branch label. */
  onMenu?: (e: MouseEvent, group: RefGroup) => void;
  /** Double click on a branch label. */
  onCheckout?: (group: RefGroup) => void;
}

/** The commit's branch and tag labels, joined to its avatar by a line in the lane's colour. */
export function RefCell({ groups, color, onMenu, onCheckout }: RefCellProps) {
  if (groups.length === 0) return null;
  const { shown, rest } = splitRefGroups(groups);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      {shown.map((g) => (
        <span
          key={`${g.kind}:${g.name}`}
          className="flex min-w-0 shrink"
          onContextMenu={g.kind === "branch" && onMenu ? (e) => onMenu(e, g) : undefined}
          onDoubleClick={g.kind === "branch" && onCheckout ? () => onCheckout(g) : undefined}
        >
          <RefPill group={g} />
        </span>
      ))}
      {rest.length > 0 && (
        <Badge variant="outline" className="shrink-0 rounded-md px-1.5" title={rest.map((g) => g.name).join("\n")}>
          +{rest.length}
        </Badge>
      )}
      <span className="h-px min-w-2 flex-1 opacity-70" style={{ background: color }} />
    </span>
  );
}
