import { CheckIcon, EyeOffIcon, GitBranchIcon, PinIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface BranchRowProps {
  depth: number;
  name: string;
  commit: string;
  current?: boolean;
  loaded: boolean;
  selected: boolean;
  extra?: ReactNode;
  /** Hidden from the graph (Hide, or another branch is soloed). */
  hidden?: boolean;
  pinned?: boolean;
  onPick: (hash: string) => void;
  onMenu?: (e: MouseEvent) => void;
  /** Double click: check the branch out. */
  onCheckout?: () => void;
}

export function BranchRow({ depth, name, commit, current, loaded, selected, extra, hidden, pinned, onPick, onMenu, onCheckout }: BranchRowProps) {
  return (
    <button
      type="button"
      onClick={() => onPick(commit)}
      onContextMenu={onMenu}
      onDoubleClick={onCheckout}
      title={loaded ? name : `${name}: older than the loaded commits (load older commits to see it)`}
      className={cn(
        "flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs text-ink-2 hover:bg-paper-2 hover:text-ink",
        current && "bg-success-soft text-success-ink hover:bg-success-soft hover:text-success-ink",
        selected && !current && "bg-signal-soft text-signal-ink hover:bg-signal-soft",
        !loaded && "opacity-60",
      )}
      style={{ paddingLeft: 8 + depth * 14 }}
    >
      {current ? <CheckIcon className="size-3.5 shrink-0" /> : <GitBranchIcon className="size-3.5 shrink-0 opacity-70" />}
      <span className={cn("min-w-0 flex-1 truncate font-mono", hidden && "opacity-50")}>{name}</span>
      {pinned && <PinIcon className="size-3 shrink-0 opacity-70" aria-label="Pinned to left" />}
      {hidden && <EyeOffIcon className="size-3 shrink-0 opacity-70" aria-label="Hidden from the graph" />}
      {extra}
    </button>
  );
}
