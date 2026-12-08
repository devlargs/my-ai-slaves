import type { MergeState } from "@my-ai-slaves/shared";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { shortHead } from "@/components/git-graph/git-graph.utils";

export interface WipMergeBannerProps {
  merge: MergeState;
  /** The checked-out branch (or commit) the merge goes into. */
  head: string | null | undefined;
  conflicts: number;
}

/** "Merge conflicts detected" (or "All conflicts resolved"): what is merged into what. */
export function WipMergeBanner({ merge, head, conflicts }: WipMergeBannerProps) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-rule bg-paper-2/50 p-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
        {conflicts > 0 ? (
          <TriangleAlertIcon className="size-3.5 shrink-0 text-warning-ink" />
        ) : (
          <CheckIcon className="size-3.5 shrink-0 text-success-ink" />
        )}
        {conflicts > 0 ? "Merge conflicts detected" : "All conflicts resolved"}
      </p>
      <p className="text-xs leading-relaxed break-words text-ink-2">
        Merging <span className="rounded bg-signal-soft px-1 py-0.5 font-mono text-signal-ink">{merge.ref}</span> into{" "}
        <span className="rounded bg-paper-3 px-1 py-0.5 font-mono text-ink">{head ? shortHead(head) : "HEAD"}</span>
      </p>
      {conflicts > 0 && (
        <p className="text-[11px] leading-snug text-muted-foreground">
          Fix the conflict markers in each file (in your editor, or queue a task for it), then mark it resolved.
        </p>
      )}
    </div>
  );
}
