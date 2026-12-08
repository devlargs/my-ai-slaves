import { ChevronDownIcon, ChevronRightIcon, FolderIcon } from "lucide-react";

export interface FolderRowProps {
  depth: number;
  name: string;
  open: boolean;
  onToggle: () => void;
}

export function FolderRow({ depth, name, open, onToggle }: FolderRowProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs text-ink-2 hover:bg-paper-2 hover:text-ink"
      style={{ paddingLeft: 8 + depth * 14 }}
    >
      {open ? <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" /> : <ChevronRightIcon className="size-3.5 shrink-0 opacity-70" />}
      <FolderIcon className="size-3.5 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate font-mono">{name}</span>
    </button>
  );
}
