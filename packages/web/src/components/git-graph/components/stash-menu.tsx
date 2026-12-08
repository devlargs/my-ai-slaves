import type { StashEntry } from "@my-ai-slaves/shared";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MenuAnchor } from "@/components/git-graph/components/menu-anchor";
import type { ActionSpec, RunRefAction } from "@/components/git-graph/menu.types";
import { stashLabel } from "@/components/git-graph/view-state";

export interface StashMenuProps {
  menu: { x: number; y: number; stash: StashEntry } | null;
  onClose: () => void;
  onRun: RunRefAction;
  onAsk: (spec: ActionSpec) => void;
  /** Hide the stash from the sidebar (view only; nothing changes in the repo). */
  onHide: (stash: StashEntry) => void;
}

/** Right-click on a stash: GitKraken's items (Share as Cloud Patch left out). */
export function StashMenu({ menu, onClose, onRun, onAsk, onHide }: StashMenuProps) {
  if (!menu) return null;
  const st = menu.stash;
  const ref = { index: st.index, stash: st.hash };
  const name = `stash@{${st.index}}`;
  return (
    <DropdownMenu key={`${menu.x},${menu.y}`} open modal={false} onOpenChange={(o) => !o && onClose()}>
      <MenuAnchor x={menu.x} y={menu.y} />
      <DropdownMenuContent align="start" side="bottom" className="max-w-[min(640px,90vw)]">
        <DropdownMenuItem onSelect={() => void onRun({ op: "stash-apply", ...ref })}>Apply Stash</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void onRun({ op: "stash-apply", ...ref, pop: true })}>Pop Stash</DropdownMenuItem>
        <DropdownMenuItem
          destructive
          onSelect={() =>
            onAsk({
              title: `Delete ${name}`,
              description: (
                <>
                  Drops <span className="font-mono">{stashLabel(st)}</span>. Its changes are gone from the stash list.
                </>
              ),
              confirmLabel: "Delete Stash",
              destructive: true,
              run: async () => onRun({ op: "stash-drop", ...ref }, true),
            })
          }
        >
          Delete Stash
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() =>
            onAsk({
              title: `Edit message of ${name}`,
              description: "The stash moves to the top of the list.",
              fields: [{ key: "message", label: "Message", initial: stashLabel(st) }],
              confirmLabel: "Save",
              run: async (v) => onRun({ op: "stash-rename", ...ref, message: v.message! }, true),
            })
          }
        >
          Edit stash message
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigator.clipboard?.writeText(st.hash)}>Copy stash sha</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onHide(st)}>Hide</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
