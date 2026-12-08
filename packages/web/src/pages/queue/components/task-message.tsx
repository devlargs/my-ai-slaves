import type { TaskView } from "@my-ai-slaves/shared";
import { AttachmentList } from "@/components/attachments";
import { Linkified } from "@/components/linkified";

type TaskMessageProps = { task: TaskView };

/** The task's message and files, folded, for a task that hasn't run yet. */
export function TaskMessage({ task }: TaskMessageProps) {
  return (
    <details open className="group mx-4 mb-3 lg:mx-6 rounded-lg border border-rule bg-surface text-xs open:pb-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-muted-foreground transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="label-mono">Task message</span>
        {task.attachments.length > 0 && (
          <span className="text-[11px]">
            · {task.attachments.length} file{task.attachments.length === 1 ? "" : "s"}
          </span>
        )}
        <span className="ml-auto text-[11px] group-open:hidden">Show</span>
        <span className="ml-auto hidden text-[11px] group-open:inline">Hide</span>
      </summary>
      <pre className="scroll-quiet mx-3 max-h-40 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2">
        <Linkified text={task.message} />
      </pre>
      <AttachmentList files={task.attachments} className="mx-3 mt-2" />
    </details>
  );
}
