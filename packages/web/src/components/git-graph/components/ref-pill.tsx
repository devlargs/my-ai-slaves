import { CheckIcon, CloudIcon, LaptopIcon, TagIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { refPillTitle } from "@/components/git-graph/rows.utils";
import type { RefGroup } from "@/components/git-graph/view-state";
import { cn } from "@/lib/utils";

export interface RefPillProps {
  group: RefGroup;
}

export function RefPill({ group }: RefPillProps) {
  const title = refPillTitle(group);
  if (group.kind === "tag") {
    // Tags: the name, then the tag icon, kept quiet (neutral outline, muted text) so the
    // checked-out branch's solid coral pill is what the eye lands on.
    return (
      <Badge
        variant="outline"
        className="min-w-0 max-w-full shrink gap-1 rounded-md bg-paper font-mono font-normal"
        title={`Tag ${group.name}`}
      >
        <span className="truncate">{group.name}</span>
        <TagIcon className="size-3 shrink-0 opacity-60" />
      </Badge>
    );
  }
  return (
    <Badge
      variant={group.head ? "signal" : "default"}
      className={cn(
        "min-w-0 max-w-full shrink gap-1 rounded-md font-mono",
        // The checked-out branch: solid coral, bold, so it can't be missed among the other labels.
        group.head && "bg-signal font-semibold text-on-signal shadow-sm ring-2 ring-signal/30",
      )}
      title={`${group.name}${title ? ` (${title})` : ""}`}
    >
      {group.head && <CheckIcon className="size-3 shrink-0" strokeWidth={3} />}
      <span className="truncate">{group.name}</span>
      {group.kind === "branch" && group.local && <LaptopIcon className="size-3 shrink-0 opacity-70" />}
      {group.remotes.length > 0 && <CloudIcon className="size-3 shrink-0 opacity-70" />}
    </Badge>
  );
}
