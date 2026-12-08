import { GitBranchIcon, RefreshCwIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { diffRangeText, fileKey } from "@/components/diff-panel/diff-panel.utils";
import { DiffFileList } from "@/components/diff-panel/components/diff-file-list";
import { FileDiff } from "@/components/diff-panel/components/file-diff";
import { useDiffPanel } from "@/components/diff-panel/use-diff-panel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DiffPanelProps {
  taskId: string;
  version?: string;
  actions?: ReactNode;
}

/** What changed since the task started. `actions` (the review buttons) sit beside Refresh; History shows it without them. */
export function DiffPanel({ taskId, version, actions }: DiffPanelProps): ReactElement {
  const { data, loading, error, reload, files, stats, selected, setSelected, view, setView, scroller, visible } =
    useDiffPanel(taskId, version);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {data && (
          <span
            className="mr-auto flex min-w-0 items-center gap-1 font-mono text-[11px] text-muted-foreground"
            title={data.startedOn ? "Everything that changed in the checkout since the task started" : "Branch from an older version of the app"}
          >
            <GitBranchIcon className="size-3 shrink-0" />
            <span className="truncate">{diffRangeText(data)}</span>
          </span>
        )}
        <Button size="sm" variant="ghost" onClick={() => void reload()} disabled={loading}>
          <RefreshCwIcon className={cn(loading && "animate-spin")} /> Refresh
        </Button>
        {actions}
      </div>

      {loading && !data ? (
        <p className="text-[13px] text-muted-foreground">Loading diff…</p>
      ) : error && !data ? (
        <p className="text-[13px] text-muted-foreground">{error}</p>
      ) : files === null ? (
        <pre className="scroll-quiet min-h-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface p-3 font-mono text-xs">{data?.patch}</pre>
      ) : files.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">No changes in the checkout since the task started.</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
          <DiffFileList
            files={files}
            stats={stats}
            selected={selected}
            onSelect={setSelected}
            view={view}
            onView={setView}
            truncated={data?.truncated}
          />
          <div ref={scroller} className="scroll-quiet min-h-0 min-w-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface">
            {visible.map((file, i) => (
              // The first files are on screen straight away; the rest are drawn as they scroll near.
              <FileDiff key={fileKey(file)} file={file} eager={i < 2} scroller={scroller} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
