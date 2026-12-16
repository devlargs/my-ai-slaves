import { GitBranchIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";
import { useGitGraphContext } from "@/components/git-graph/git-graph-context";
import { graphSummary, shortHead } from "@/components/git-graph/git-graph.utils";
import { GitToolbar } from "@/components/git-graph/toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogCloseButton, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** The repo's name and checkout, the toolbar, Refresh and the close X. */
export function GraphTitleBar() {
  const { repoName, graph, currentBranch, acting, pullMode, changePullMode, act, pulls, loading, working, refresh } = useGitGraphContext();
  return (
    // Three columns: the toolbar sits dead centre whatever the sides hold.
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 items-center gap-2">
        <DialogTitle className="shrink-0">{repoName}</DialogTitle>
        {graph?.head && (
          <Badge variant="signal" className="min-w-0 gap-1 font-mono" title={graph.head}>
            <GitBranchIcon className="size-3 shrink-0" />
            <span className="truncate">{shortHead(graph.head)}</span>
          </Badge>
        )}
        <DialogDescription className="shrink-0 text-xs whitespace-nowrap max-lg:sr-only">{graphSummary(graph)}</DialogDescription>
      </div>
      <div data-hscroll className="scroll-quiet max-lg:col-span-2 max-lg:row-start-2 max-lg:overflow-x-auto">
        <GitToolbar
          history={graph?.history ?? null}
          current={currentBranch}
          hasChanges={!!graph?.wip}
          topStash={graph?.stashes[0]}
          acting={acting}
          locked={working !== null}
          pullMode={pullMode}
          onPullMode={changePullMode}
          onAction={(a) => void act(a)}
          githubSlug={pulls?.slug ?? null}
        />
      </div>
      {/* Refresh and the close X share one row, so they sit on the same centre line. */}
      <div className="flex items-center gap-1 justify-self-end max-lg:col-start-2 max-lg:row-start-1">
        <Button size="sm" variant="ghost" disabled={loading || working !== null} onClick={refresh}>
          {loading ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Refresh
        </Button>
        <DialogCloseButton />
      </div>
    </div>
  );
}
