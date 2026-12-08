import type { ReactNode } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { deleteSpec, renameSpec, upstreamSpec } from "@/components/git-graph/menu.specs";
import type { RefMenuActions, RefMenuModel } from "@/components/git-graph/menu.types";

/** Pull, Push and Set Upstream: for a local branch. */
export function trackingItems(m: RefMenuModel, { onRun, onAsk }: RefMenuActions): ReactNode[] | null {
  const t = m.target;
  if (!t.local) return null;
  return [
    <DropdownMenuItem key="pull" disabled={!m.isCurrent && !m.local?.upstream} onSelect={() => void onRun({ op: "pull", branch: t.local! })}>
      Pull (fast-forward if possible)
    </DropdownMenuItem>,
    <DropdownMenuItem key="push" onSelect={() => void onRun({ op: "push", branch: t.local! })}>
      Push
    </DropdownMenuItem>,
    <DropdownMenuItem key="upstream" onSelect={() => onAsk(upstreamSpec(m, t.local!, onRun))}>
      Set Upstream
    </DropdownMenuItem>,
  ];
}

/** Merge, Rebase and Interactive Rebase into the checked-out branch: for another branch. */
export function integrateItems(m: RefMenuModel, { onRun, onRebase }: RefMenuActions): ReactNode[] | null {
  const { name, nameLabel, hereLabel } = m;
  if (!name || m.isCurrent) return null;
  return [
    <DropdownMenuItem key="merge" onSelect={() => void onRun({ op: "merge", ref: name })}>
      Merge {nameLabel} into {hereLabel}
    </DropdownMenuItem>,
    <DropdownMenuItem key="rebase" onSelect={() => void onRun({ op: "rebase", ref: name })}>
      Rebase {hereLabel} onto {nameLabel}
    </DropdownMenuItem>,
    <DropdownMenuItem key="irebase" onSelect={() => onRebase(name)}>
      Interactive Rebase {hereLabel} onto {nameLabel}
    </DropdownMenuItem>,
  ];
}

/** Checkout: for a branch that isn't checked out. */
export function checkoutItems(m: RefMenuModel, { onRun }: RefMenuActions): ReactNode[] | null {
  const { name } = m;
  if (!name || m.isCurrent) return null;
  return [
    <DropdownMenuItem key="checkout" onSelect={() => void onRun({ op: "checkout", ref: name })}>
      Checkout {m.nameLabel}
    </DropdownMenuItem>,
  ];
}

/** Rename (a local branch) and Delete. */
export function manageItems(m: RefMenuModel, { onRun, onAsk }: RefMenuActions): ReactNode[] | null {
  const { name, target: t } = m;
  if (!name) return null;
  const remoteOnly = !t.local;
  return [
    ...(t.local
      ? [
          <DropdownMenuItem key="rename" onSelect={() => onAsk(renameSpec(t.local!, onRun))}>
            Rename {m.nameLabel}
          </DropdownMenuItem>,
        ]
      : []),
    <DropdownMenuItem key="delete" destructive disabled={m.isCurrent} onSelect={() => onAsk(deleteSpec(name, remoteOnly, onRun))}>
      Delete {m.nameLabel}
    </DropdownMenuItem>,
  ];
}
