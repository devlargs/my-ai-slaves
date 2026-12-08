import type { RepoGraph } from "@my-ai-slaves/shared";
import type { ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MenuAnchor } from "@/components/git-graph/components/menu-anchor";
import { checkoutItems, integrateItems, manageItems, trackingItems } from "@/components/git-graph/components/ref-menu-branch-items";
import { commitItems, compareItems, copyItems, tagItems, viewItems } from "@/components/git-graph/components/ref-menu-commit-items";
import type { RefMenuActions } from "@/components/git-graph/menu.types";
import { refMenuModel } from "@/components/git-graph/menu.utils";
import type { MenuTarget } from "@/components/git-graph/view-state";

export interface RefMenuProps extends RefMenuActions {
  menu: { x: number; y: number; target: MenuTarget } | null;
  graph: RepoGraph;
  onClose: () => void;
}

/** The right-click menu, GitKraken's items in GitKraken's order. */
export function RefMenu({ menu, graph, onClose, ...actions }: RefMenuProps) {
  if (!menu) return null;
  const m = refMenuModel(menu.target, graph, actions.view);
  const sections = [
    trackingItems(m, actions),
    integrateItems(m, actions),
    checkoutItems(m, actions),
    commitItems(m, actions),
    manageItems(m, actions),
    copyItems(m),
    viewItems(m, actions),
    compareItems(m, actions),
    tagItems(m, actions),
  ].filter((items): items is ReactNode[] => items !== null);

  return (
    // Not modal: a menu item can open a dialog straight away without the page staying blocked.
    <DropdownMenu key={`${menu.x},${menu.y}`} open modal={false} onOpenChange={(o) => !o && onClose()}>
      <MenuAnchor x={menu.x} y={menu.y} />
      <DropdownMenuContent align="start" side="bottom" className="max-w-[min(640px,90vw)] whitespace-nowrap">
        {sections.map((items, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: sections are fixed and never reorder
          <div key={i}>
            {i > 0 && <DropdownMenuSeparator />}
            {items}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
