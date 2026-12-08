import type { StashEntry } from "@my-ai-slaves/shared";
import { EyeOffIcon, InboxIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { SectionHeader } from "@/components/git-graph/components/section-header";
import { StashRow } from "@/components/git-graph/components/stash-row";

export interface StashesSectionProps {
  open: boolean;
  onToggle: () => void;
  /** The filter is on (empty lists say "No match."). */
  filtering: boolean;
  stashes: StashEntry[];
  hiddenStashes: number;
  selected: string | null;
  onShowStashes: () => void;
  onPickStash: (stash: StashEntry) => void;
  onStashMenu: (e: MouseEvent, stash: StashEntry) => void;
}

/** The sidebar's stashes, and how many are hidden (with Show). */
export function StashesSection({
  open,
  onToggle,
  filtering,
  stashes,
  hiddenStashes,
  selected,
  onShowStashes,
  onPickStash,
  onStashMenu,
}: StashesSectionProps) {
  return (
    <>
      <SectionHeader open={open} onToggle={onToggle} icon={<InboxIcon className="size-3.5" />} label="Stashes" count={stashes.length} />
      {open && hiddenStashes > 0 && (
        <p className="flex items-center gap-1.5 py-1 pr-2 text-xs text-muted-foreground" style={{ paddingLeft: 8 + 14 }}>
          <EyeOffIcon className="size-3 shrink-0 opacity-70" />
          <span className="num">{hiddenStashes} hidden</span>
          <button type="button" onClick={onShowStashes} className="ml-auto cursor-pointer text-signal-ink hover:underline">
            Show
          </button>
        </p>
      )}
      {open &&
        (stashes.length === 0 ? (
          hiddenStashes > 0 && !filtering ? null : (
            <p className="px-3 py-1 text-xs text-muted-foreground">{filtering ? "No match." : "No stashes."}</p>
          )
        ) : (
          stashes.map((st) => (
            <StashRow key={st.hash} stash={st} selected={selected === st.hash} onPick={onPickStash} onMenu={onStashMenu} />
          ))
        ))}
    </>
  );
}
