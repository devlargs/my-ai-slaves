import { memo, type RefObject, useMemo, useState } from "react";
import { Diff, type FileData, Hunk } from "react-diff-view";
import { LARGE_FILE_LINES, ROW_PX, TOO_LARGE } from "@/components/diff-panel/diff-panel.types";
import { fileTitle, lineCount } from "@/components/diff-panel/diff-panel.utils";
import { useNearView } from "@/components/diff-panel/use-near-view";
import { Button } from "@/components/ui/button";

export interface FileDiffProps {
  file: FileData;
  eager: boolean;
  scroller: RefObject<HTMLDivElement | null>;
}

/**
 * One file of the diff. A review can touch hundreds of files, each a table of rows, so a file's rows
 * are only built once it comes near the view (`eager` ones at once); until then it holds its place
 * with an empty box of about the right height. Built rows stay, so scrolling back is instant.
 */
export const FileDiff = memo(function FileDiff({ file, eager, scroller }: FileDiffProps) {
  const lines = useMemo(() => lineCount(file), [file]);
  const [showLarge, setShowLarge] = useState(false);
  const { box, draw } = useNearView(eager, scroller);

  return (
    <div ref={box} className="border-b border-rule last:border-b-0">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-rule bg-paper-2 px-3 py-1.5 font-mono text-[11px] text-ink-2">
        <span className="label-mono">{file.type}</span>
        {fileTitle(file)}
      </div>
      {file.newRevision === TOO_LARGE ? (
        <p className="p-2 text-xs text-muted-foreground">Too large to show</p>
      ) : file.isBinary ? (
        <p className="p-2 text-xs text-muted-foreground">Binary file</p>
      ) : lines > LARGE_FILE_LINES && !showLarge ? (
        <p className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
          Large diff, not shown by default: <span className="num">{lines.toLocaleString()}</span> lines.
          <Button size="sm" variant="outline" onClick={() => setShowLarge(true)}>
            Show it
          </Button>
        </p>
      ) : draw ? (
        <Diff viewType="unified" diffType={file.type} hunks={file.hunks}>
          {(hunks) => hunks.map((hunk) => <Hunk key={hunk.content} hunk={hunk} />)}
        </Diff>
      ) : (
        <div style={{ height: lines * ROW_PX }} aria-hidden />
      )}
    </div>
  );
});
