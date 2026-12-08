import type { PullRequestSummary, StashEntry } from "@my-ai-slaves/shared";
import type { WipSection } from "@/components/git-graph/details";
import type { layout } from "@/components/git-graph/layout";
import type { MenuTarget } from "@/components/git-graph/view-state";

export interface GitGraphDialogProps {
  repoId: string;
  repoName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const WIP_SECTIONS: WipSection[] = ["conflicted", "staged", "unstaged"];
export const WIP_LABEL: Record<WipSection, string> = { conflicted: "Conflicted", unstaged: "Unstaged", staged: "Staged" };

export type Pane = "branches" | "graph" | "details";
export const PANES: [Pane, string][] = [
  ["branches", "Branches"],
  ["graph", "Graph"],
  ["details", "Details"],
];
/** A pane's wrapper: invisible in a wide window (`contents`); in a narrow one it fills the dialog, and so does the pane. */
export const PANE = "max-lg:flex max-lg:min-h-0 max-lg:flex-1 max-lg:[&>*]:w-full! max-lg:[&>*]:flex-1 lg:contents";

/** The commit graph's laid-out rows and the lanes' width. */
export type GraphLayout = ReturnType<typeof layout>;
export type GraphRow = GraphLayout["rows"][number];

/** An open WIP file's diff: which list it's in and its path. */
export interface WipFileRef {
  section: WipSection;
  path: string;
}

/** The inline branch-name field: at the checked-out commit (at = null) or a right-clicked one. */
export interface NamingState {
  at: string | null;
}

/** A double-clicked remote branch whose same-named local branch is elsewhere. */
export interface LocalExistsState {
  ref: string;
  name: string;
}

/** Why a double-clicked branch couldn't be checked out. */
export interface CheckoutAlertState {
  ref: string;
  message: string;
}

/** How to check out a remote branch whose local namesake is elsewhere: a new branch, or the local one reset. */
export interface CheckoutChoice {
  reset?: boolean;
  as?: string;
}

export interface RefMenuState {
  x: number;
  y: number;
  target: MenuTarget;
}

export interface StashMenuState {
  x: number;
  y: number;
  stash: StashEntry;
}

export interface PullMenuState {
  x: number;
  y: number;
  pr: PullRequestSummary;
}
