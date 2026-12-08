import { AlertTriangleIcon, CpuIcon, FilePenIcon } from "lucide-react";
import { memo } from "react";
import type { LiveItem } from "@/lib/store";
import type { UserLabels } from "./live-rows.types";
import { ReplyRow } from "./reply-row";
import { ToolRow } from "./tool-row";
import { UserRow } from "./user-row";

// The rows of a task's live output (and of a background task's view).

type LiveRowProps = {
  item: LiveItem;
  labels: UserLabels;
  full: boolean;
  running: boolean;
  /** This is the prompt the task is running now: its timer counts up. */
  ticking: boolean;
};

// Items never change once added (a finished tool call is replaced by a new object), so a row
// re-renders only when its own item does, and old messages aren't re-parsed on every token.
export const LiveRow = memo(function LiveRow({ item, labels, full, running, ticking }: LiveRowProps) {
  switch (item.type) {
    case "user":
      return <UserRow item={item} labels={labels} full={full} ticking={ticking} />;
    case "message":
      return <ReplyRow text={item.text} />;
    case "tool":
      return <ToolRow item={item} full={full} running={running} />;
    case "file-edit":
      return (
        <div className="flex items-start gap-2 px-2.5 font-mono text-[11px] break-all text-signal-ink">
          <FilePenIcon className="mt-0.5 size-3 shrink-0" />
          {item.path}
        </div>
      );
    case "warning":
      return (
        <div className="flex items-start gap-2 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs leading-snug text-warning-ink">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-warning-ink" />
          {item.text}
        </div>
      );
    case "init":
      return (
        <div className="flex items-center gap-2 px-2.5 font-mono text-[11px] text-muted-foreground">
          <CpuIcon className="size-3" />
          {item.model} · {item.permissionMode}
        </div>
      );
  }
});
