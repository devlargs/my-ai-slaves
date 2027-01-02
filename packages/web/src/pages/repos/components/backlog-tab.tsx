import type { TaskView } from "@my-ai-slaves/shared";
import { BacklogRow } from "./backlog-row";

interface BacklogTabProps {
  items: TaskView[];
  /** The task list has arrived (until then an empty list means nothing). */
  loaded: boolean;
}

/** The repo's drafts kept for later, off the Queue page. */
export function BacklogTab({ items, loaded }: BacklogTabProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="mb-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
        Drafts kept for later. They stay off the queue until you move them back to drafts.
      </p>
      {!loaded ? (
        <p className="text-[13px] text-muted-foreground">Connecting…</p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-rule-strong p-4 text-[13px] text-muted-foreground">
          Nothing in the backlog. Press &ldquo;Add to backlog&rdquo; on one of this repo&apos;s drafts on the Queue page to keep it here.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {items.map((task) => (
            <BacklogRow key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
