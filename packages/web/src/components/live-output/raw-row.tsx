import { memo } from "react";
import { Linkified } from "@/components/linkified";
import type { LiveState } from "@/lib/store";
import { cn } from "@/lib/utils";

type RawRowProps = { line: LiveState["raw"][number] };

// Raw lines are appended, never changed: each row renders once instead of on every flush (up to
// 1000 rows, ten times a second while a task runs).
export const RawRow = memo(function RawRow({ line }: RawRowProps) {
  return (
    <div className={cn("offscreen-skip", line.src === "stderr" && "text-danger-ink")}>
      <Linkified text={line.line} />
    </div>
  );
});
