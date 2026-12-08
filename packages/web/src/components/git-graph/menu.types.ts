import type { GitRefAction, LocalBranch } from "@my-ai-slaves/shared";
import type { ReactNode } from "react";
import type { GraphView, MenuTarget } from "@/components/git-graph/view-state";

/** A dialog's text field. */
export interface Field {
  key: string;
  label: string;
  placeholder?: string;
  initial?: string;
  multiline?: boolean;
  optional?: boolean;
  /** Suggestions (a datalist), e.g. the remote branches for Set Upstream. */
  options?: string[];
}

/** A confirmation or a short form before a menu action runs. */
export interface ActionSpec {
  title: string;
  description?: ReactNode;
  fields?: Field[];
  confirmLabel: string;
  destructive?: boolean;
  run: (values: Record<string, string>) => Promise<void>;
}

/** Runs a ref action; from a dialog (`fromDialog`), errors are thrown back to show there. */
export type RunRefAction = (action: GitRefAction, fromDialog?: boolean) => Promise<void>;

/** What the right-click menu needs to know about the clicked label or commit. */
export interface RefMenuModel {
  target: MenuTarget;
  /** The branch the label names (local first), null on a bare commit. */
  name: string | null;
  /** The checked-out branch's name, else "HEAD". */
  here: string;
  headCommit: string | null;
  /** The label is the checked-out branch. */
  isCurrent: boolean;
  local: LocalBranch | undefined;
  short: string;
  /** Menu labels only: dialogs and actions keep the full names. */
  nameLabel: string;
  hereLabel: string;
  /** The refs Hide / Solo / Pin act on. */
  keys: string[];
  hidden: boolean;
  soloed: boolean;
  pinned: boolean;
  remoteRefs: string[];
  defaultRemote: string;
}

/** The right-click menu's callbacks. */
export interface RefMenuActions {
  view: GraphView;
  onRun: RunRefAction;
  onAsk: (spec: ActionSpec) => void;
  onRebase: (onto: string) => void;
  onBranchHere: (commit: string) => void;
  onView: (view: GraphView) => void;
  onCompare: (commit: string) => void;
}
