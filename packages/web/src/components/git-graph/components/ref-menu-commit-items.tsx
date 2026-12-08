import type { ReactNode } from "react";
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { annotatedTagSpec, resetSpec, tagSpec } from "@/components/git-graph/menu.specs";
import type { RefMenuActions, RefMenuModel } from "@/components/git-graph/menu.types";
import { toggleHidden, togglePinned, toggleSolo } from "@/components/git-graph/menu.utils";

const copy = (text: string): void => void navigator.clipboard?.writeText(text);

/** Create branch, Cherry pick, Reset and Revert. */
export function commitItems(m: RefMenuModel, { onRun, onAsk, onBranchHere }: RefMenuActions): ReactNode[] {
  const t = m.target;
  return [
    <DropdownMenuItem key="branch" onSelect={() => onBranchHere(t.commit)}>
      Create branch here
    </DropdownMenuItem>,
    <DropdownMenuItem key="pick" disabled={t.commit === m.headCommit} onSelect={() => void onRun({ op: "cherry-pick", commit: t.commit })}>
      Cherry pick commit
    </DropdownMenuItem>,
    <DropdownMenuSub key="reset">
      <DropdownMenuSubTrigger disabled={t.commit === m.headCommit}>Reset {m.hereLabel} to this commit</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuItem onSelect={() => onAsk(resetSpec(m, "soft", onRun))}>Soft - keep all changes</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAsk(resetSpec(m, "mixed", onRun))}>Mixed - keep working copy but reset index</DropdownMenuItem>
        <DropdownMenuItem destructive onSelect={() => onAsk(resetSpec(m, "hard", onRun))}>
          Hard - discard all changes
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>,
    <DropdownMenuItem key="revert" onSelect={() => void onRun({ op: "revert", commit: t.commit })}>
      Revert commit
    </DropdownMenuItem>,
  ];
}

/** Copy the branch name and the commit sha. */
export function copyItems(m: RefMenuModel): ReactNode[] {
  const { name } = m;
  return [
    ...(name
      ? [
          <DropdownMenuItem key="copyname" onSelect={() => copy(name)}>
            Copy branch name
          </DropdownMenuItem>,
        ]
      : []),
    <DropdownMenuItem key="copysha" onSelect={() => copy(m.target.commit)}>
      Copy commit sha
    </DropdownMenuItem>,
  ];
}

/** Hide, Pin to Left and Solo: for a label with refs. */
export function viewItems(m: RefMenuModel, { view, onView }: RefMenuActions): ReactNode[] | null {
  const { keys, hidden, pinned, soloed } = m;
  if (keys.length === 0) return null;
  return [
    <DropdownMenuItem key="hide" onSelect={() => onView(toggleHidden(view, keys, hidden))}>
      {hidden ? "Show" : "Hide"}
    </DropdownMenuItem>,
    <DropdownMenuItem key="pin" onSelect={() => onView(togglePinned(view, keys, pinned))}>
      {pinned ? "Unpin from Left" : "Pin to Left"}
    </DropdownMenuItem>,
    <DropdownMenuItem key="solo" onSelect={() => onView(toggleSolo(view, keys, soloed))}>
      {soloed ? "Unsolo" : "Solo"}
    </DropdownMenuItem>,
  ];
}

/** Compare against the working directory. */
export function compareItems(m: RefMenuModel, { onCompare }: RefMenuActions): ReactNode[] {
  return [
    <DropdownMenuItem key="compare" onSelect={() => onCompare(m.target.commit)}>
      Compare commit against working directory
    </DropdownMenuItem>,
  ];
}

/** Create a tag (plain or annotated) at the commit. */
export function tagItems(m: RefMenuModel, { onRun, onAsk }: RefMenuActions): ReactNode[] {
  return [
    <DropdownMenuItem key="tag" onSelect={() => onAsk(tagSpec(m, onRun))}>
      Create tag here
    </DropdownMenuItem>,
    <DropdownMenuItem key="atag" onSelect={() => onAsk(annotatedTagSpec(m, onRun))}>
      Create annotated tag here
    </DropdownMenuItem>,
  ];
}
