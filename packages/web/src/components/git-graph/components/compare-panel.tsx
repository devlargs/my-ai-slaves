import type { CompareResult } from "@my-ai-slaves/shared";
import { Button } from "@/components/ui/button";
import { CommitFiles } from "@/components/git-graph/files";

export interface ComparePanelProps {
  result: CompareResult;
  openFile: string | null;
  onOpenFile: (path: string) => void;
  onClose: () => void;
}

/** "Compare commit against working directory": the files that differ, like a commit's panel. */
export function ComparePanel({ result, openFile, onOpenFile, onClose }: ComparePanelProps) {
  return (
    <aside className="scroll-quiet flex w-80 shrink-0 flex-col gap-3 overflow-y-auto rounded-lg border border-rule bg-surface p-3 text-sm">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="label-mono">Compare</span>
        <span className="font-mono text-ink-2">{result.hash.slice(0, 7)}</span>
        <span>↔ working directory</span>
        <Button size="sm" variant="ghost" className="ml-auto h-6 px-2" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="border-t border-rule" />
      <CommitFiles files={result.files} openFile={openFile} onOpen={onOpenFile} />
    </aside>
  );
}
