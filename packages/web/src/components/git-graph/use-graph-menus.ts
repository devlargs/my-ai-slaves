import type { PullRequestSummary, StashEntry } from "@my-ai-slaves/shared";
import { type Dispatch, type MouseEvent, type SetStateAction, useState } from "react";
import type { PullMenuState, RefMenuState, StashMenuState } from "@/components/git-graph/git-graph.types";
import type { ActionSpec } from "@/components/git-graph/menu";
import type { GitAction } from "@/components/git-graph/toolbar";
import type { MenuTarget } from "@/components/git-graph/view-state";

export interface GraphMenus {
  menu: RefMenuState | null;
  setMenu: Dispatch<SetStateAction<RefMenuState | null>>;
  stashMenu: StashMenuState | null;
  setStashMenu: Dispatch<SetStateAction<StashMenuState | null>>;
  pullMenu: PullMenuState | null;
  setPullMenu: Dispatch<SetStateAction<PullMenuState | null>>;
  openMenu: (e: MouseEvent, target: MenuTarget) => void;
  openStashMenu: (e: MouseEvent, stash: StashEntry) => void;
  openPullMenu: (e: MouseEvent, pr: PullRequestSummary) => void;
  /** The confirmation a menu item asked for. */
  ask: ActionSpec | null;
  setAsk: Dispatch<SetStateAction<ActionSpec | null>>;
  /** The branch an interactive rebase is onto, while its dialog is open. */
  rebaseOnto: string | null;
  setRebaseOnto: Dispatch<SetStateAction<string | null>>;
}

/** The right-click menus (refs, stashes, pull requests) and the dialogs they open. None opens while an action runs. */
export function useGraphMenus(acting: GitAction | null): GraphMenus {
  const [menu, setMenu] = useState<RefMenuState | null>(null);
  const [stashMenu, setStashMenu] = useState<StashMenuState | null>(null);
  const [pullMenu, setPullMenu] = useState<PullMenuState | null>(null);
  const [ask, setAsk] = useState<ActionSpec | null>(null);
  const [rebaseOnto, setRebaseOnto] = useState<string | null>(null);

  const openMenu = (e: MouseEvent, target: MenuTarget) => {
    e.preventDefault();
    e.stopPropagation();
    if (acting !== null) return;
    setMenu({ x: e.clientX, y: e.clientY, target });
  };

  const openStashMenu = (e: MouseEvent, stash: StashEntry) => {
    e.preventDefault();
    e.stopPropagation();
    if (acting !== null) return;
    setStashMenu({ x: e.clientX, y: e.clientY, stash });
  };

  const openPullMenu = (e: MouseEvent, pr: PullRequestSummary) => {
    e.preventDefault();
    e.stopPropagation();
    setPullMenu({ x: e.clientX, y: e.clientY, pr });
  };

  return {
    menu,
    setMenu,
    stashMenu,
    setStashMenu,
    pullMenu,
    setPullMenu,
    openMenu,
    openStashMenu,
    openPullMenu,
    ask,
    setAsk,
    rebaseOnto,
    setRebaseOnto,
  };
}
