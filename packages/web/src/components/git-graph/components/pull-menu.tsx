import type { PullRequestSummary, RepoGraph } from "@my-ai-slaves/shared";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MenuAnchor } from "@/components/git-graph/components/menu-anchor";
import { openUrl } from "@/components/git-graph/open-url";
import { pullBranch } from "@/components/git-graph/view-state";

export interface PullMenuProps {
  menu: { x: number; y: number; pr: PullRequestSummary } | null;
  graph: RepoGraph | null;
  onClose: () => void;
  onCheckout: (ref: string) => void;
  onPick: (hash: string) => void;
}

/** Right-click on a pull request. */
export function PullMenu({ menu, graph, onClose, onCheckout, onPick }: PullMenuProps) {
  if (!menu || !graph) return null;
  const pr = menu.pr;
  const branch = pullBranch(graph, pr);
  return (
    <DropdownMenu key={`${menu.x},${menu.y}`} open modal={false} onOpenChange={(o) => !o && onClose()}>
      <MenuAnchor x={menu.x} y={menu.y} />
      <DropdownMenuContent align="start" side="bottom" className="max-w-[min(640px,90vw)]">
        <DropdownMenuItem onSelect={() => openUrl(pr.url)}>Open pull request on GitHub</DropdownMenuItem>
        {branch && (
          <>
            <DropdownMenuItem onSelect={() => onPick(branch.commit)}>Show branch in graph</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onCheckout(branch.ref)}>
              Checkout <span className="ml-1 truncate font-mono">{branch.ref}</span>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigator.clipboard?.writeText(pr.url)}>Copy link to pull request</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigator.clipboard?.writeText(pr.head)}>Copy branch name</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
