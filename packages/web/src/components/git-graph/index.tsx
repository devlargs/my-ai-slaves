import { Loader2Icon } from "lucide-react";
import { BranchesPane } from "@/components/git-graph/branches-pane";
import { DetailsPane } from "@/components/git-graph/details-pane";
import { GitGraphContext } from "@/components/git-graph/git-graph-context";
import type { GitGraphDialogProps } from "@/components/git-graph/git-graph.types";
import { paneClass } from "@/components/git-graph/git-graph.utils";
import { GraphOverlays } from "@/components/git-graph/graph-overlays";
import { GraphPane } from "@/components/git-graph/graph-pane";
import { PaneTabs } from "@/components/git-graph/pane-tabs";
import { GraphTitleBar } from "@/components/git-graph/title-bar";
import { useGitGraph } from "@/components/git-graph/use-git-graph";
import { WorkingOverlay } from "@/components/git-graph/working-overlay";
import { Dialog, DialogContent } from "@/components/ui/dialog";

/**
 * GitKraken-style view of a repo: branches, the commit graph, and each commit's files and diffs. The
 * toolbar (Undo / Redo / Pull / Branch) is the only thing here that changes the repo, on a click.
 */
export function GitGraphDialog(props: GitGraphDialogProps) {
  const model = useGitGraph(props);
  const { graph, rows, loading, error, working, pane, setPane } = model;
  return (
    <GitGraphContext value={model}>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent className="h-[calc(100vh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none gap-3 p-4"
          hideClose
          onEscapeKeyDown={model.onEscape}>
          <GraphTitleBar />
          {error && <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger-ink">{error}</p>}
          {!graph && loading && (
            <div className="flex flex-1 items-center justify-center text-muted-foreground">
              <Loader2Icon className="size-5 animate-spin" />
            </div>
          )}
          {graph && rows.length === 0 && (
            <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">No commits yet.</p>
          )}
          {graph && rows.length > 0 && (
            <div className="relative flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              {working && <WorkingOverlay label={working} />}
              <PaneTabs pane={pane} onPane={setPane} />
              <div className={paneClass(pane, "branches")}>
                <BranchesPane />
              </div>
              <div className={paneClass(pane, "graph")}>
                <GraphPane />
              </div>
              <div className={paneClass(pane, "details")}>
                <DetailsPane />
              </div>
            </div>
          )}
          <GraphOverlays />
        </DialogContent>
      </Dialog>
    </GitGraphContext>
  );
}
