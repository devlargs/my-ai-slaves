import type { TaskView } from "@my-ai-slaves/shared";
import { CheckCheckIcon, ClockIcon, CornerDownRightIcon, PencilIcon, PinIcon, RotateCcwIcon, SendIcon, XIcon } from "lucide-react";
import { useMemo } from "react";
import { SortableList } from "@/components/sortable-list";
import { SkillMark } from "@/components/skill-picker";
import { TaskStatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";
import { useRepoName } from "@/lib/hooks";
import { getState, setTasks } from "@/lib/store";
import { cn, formatTime } from "@/lib/utils";
import { promptCount } from "./drafts";
import { DiscardTaskButton, PinTaskButton } from "./task-detail";

export function QueueList({
  tasks,
  selectedId,
  editingDraftId,
  onSelect,
  onOpenDraft,
  reorderable = true,
}: {
  tasks: TaskView[];
  selectedId: string | null;
  editingDraftId: string | null;
  onSelect: (id: string) => void;
  /** A draft opens in the composer instead of the detail pane. */
  onOpenDraft: (id: string) => void;
  /** Off while a search or status filter narrows the list: an order of only the shown tasks would drop the others. */
  reorderable?: boolean;
}) {
  const repoName = useRepoName();
  const pendingIds = useMemo(
    () => new Set(reorderable ? tasks.filter((t) => t.status === "pending").map((t) => t.id) : []),
    [tasks, reorderable],
  );

  const reorder = async (ids: string[]) => {
    const byId = new Map(getState().tasks.map((t) => [t.id, t]));
    const previous = getState().tasks;
    setTasks(ids.map((id) => byId.get(id)).filter((t): t is TaskView => Boolean(t)));
    const ok = await attempt(api.orderTasks(ids));
    if (ok === undefined) setTasks(previous);
  };

  return (
    <SortableList
      items={tasks}
      getId={(t) => t.id}
      sortableIds={pendingIds}
      onReorder={reorder}
      renderItem={(task, handle) => {
        const draft = task.status === "draft";
        const open = () => (draft ? onOpenDraft(task.id) : onSelect(task.id));
        const current = draft ? editingDraftId === task.id : selectedId === task.id;
        return (
        <div
          role="button"
          tabIndex={0}
          onClick={open}
          onKeyDown={(e) => {
            if (e.key === "Enter") open();
          }}
          title={draft ? "Draft: never runs. Click to load it into the composer." : undefined}
          aria-current={current ? "true" : undefined}
          className={cn(
            "group flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2.5 transition-[border-color,box-shadow] duration-150",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
            draft ? "border-dashed bg-paper" : "bg-surface",
            current
              ? "border-signal/55 ring-3 ring-signal/10"
              : draft
                ? "border-rule-strong hover:border-ink-2/40"
                : "border-rule hover:border-rule-strong",
          )}
        >
          <div className="pt-0.5">{handle}</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink" title={task.message}>
                {task.title || task.message}
              </span>
              {task.pinned && (
                <PinIcon aria-label="Pinned" className="mt-0.5 size-3.5 shrink-0 fill-signal/25 text-signal" />
              )}
              <TaskStatusBadge status={task.status} className="shrink-0" />
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
              <span className="truncate" title={[task.repo, ...task.extraRepos.map((x) => x.repo)].map(repoName).join(" + ")}>
                {repoName(task.repo)}
                {task.extraRepos.length > 0 && ` +${task.extraRepos.length}`}
              </span>
              {task.currentAccount && (
                <>
                  <span aria-hidden>·</span>
                  <span className="truncate">{task.currentAccount}</span>
                </>
              )}
              {promptCount(task) > 0 && (
                <>
                  <span aria-hidden>·</span>
                  <span className="shrink-0" title={[...(task.repoPromptIds ?? []), ...task.promptIds].join(", ")}>
                    {promptCount(task)} prompt
                    {promptCount(task) === 1 ? "" : "s"}
                  </span>
                </>
              )}
              {task.skills?.length ? (
                <>
                  <span aria-hidden>·</span>
                  <SkillMark skills={task.skills} className="shrink" />
                </>
              ) : null}
              {task.attachments.length > 0 && (
                <>
                  <span aria-hidden>·</span>
                  <span className="shrink-0">
                    {task.attachments.length} file{task.attachments.length === 1 ? "" : "s"}
                  </span>
                </>
              )}
              <span className="num ml-auto shrink-0">{formatTime(task.createdAt)}</span>
            </div>
            {task.waitingNote && (
              <div className="mt-1.5 flex items-start gap-1 text-[11px] leading-snug text-warning-ink">
                <ClockIcon className="mt-px size-3 shrink-0" /> {task.waitingNote}
              </div>
            )}
            {task.pendingReply && (
              <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground" title={task.pendingReply}>
                <CornerDownRightIcon className="size-3 shrink-0" />
                <span className="truncate">Reply queued: {task.pendingReply}</span>
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <PinTaskButton task={task} />
            {!task.pinned && editable(task) && (
              <Button
                size="icon-sm"
                variant="ghost"
                title={
                  task.status === "running"
                    ? "Edit: stop the run and put the message back in the composer as a draft (the repo is left as it is)"
                    : "Edit: put the message back in the composer as a draft, off the queue until you queue it again"
                }
                aria-label={`Edit ${task.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void attempt(api.editTask(task.id)).then((draft) => {
                    if (draft) onOpenDraft(draft.id);
                  });
                }}
              >
                <PencilIcon />
              </Button>
            )}
            {draft && !current && (
              <Button
                size="icon-sm"
                variant="ghost"
                title="Queue it as it was saved, without opening it"
                aria-label={`Queue ${task.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void attempt(api.queueDraft(task.id));
                }}
              >
                <SendIcon />
              </Button>
            )}
            {task.status === "running" && (
              <Button
                size="icon-sm"
                variant="ghost"
                title="Stop (what it changed so far stays in the repo; you can retry or discard)"
                aria-label="Stop"
                onClick={(e) => {
                  e.stopPropagation();
                  void attempt(api.cancelTask(task.id));
                }}
              >
                <span aria-hidden className="block size-2.5 rounded-xs bg-ink" />
              </Button>
            )}
            {task.status === "pending" && task.pendingReply !== null && (
              <Button
                size="icon-sm"
                variant="ghost"
                title="Cancel the queued reply (keeps the earlier work)"
                aria-label="Cancel queued reply"
                onClick={(e) => {
                  e.stopPropagation();
                  void attempt(api.cancelTask(task.id));
                }}
              >
                <XIcon />
              </Button>
            )}
            {task.status === "interrupted" && !task.pinned && (
              <Button
                size="icon-sm"
                variant="ghost"
                title="Run it again in a new session (the repo is left as it is)"
                aria-label="Retry"
                onClick={(e) => {
                  e.stopPropagation();
                  void attempt(api.retryTask(task.id));
                }}
              >
                <RotateCcwIcon />
              </Button>
            )}
            {(task.status === "needs-review" || task.status === "interrupted") && !task.pinned && (
              <Button
                size="icon-sm"
                variant="ghost"
                className="text-muted-foreground hover:bg-success-soft hover:text-success-ink"
                title="Mark as finished: off the queue, into History as done. Nothing in the repo is touched."
                aria-label={`Mark ${task.title} as finished`}
                onClick={(e) => {
                  e.stopPropagation();
                  void attempt(api.finishTask(task.id));
                }}
              >
                <CheckCheckIcon />
              </Button>
            )}
            {!task.pinned && <DiscardTaskButton task={task} />}
          </div>
        </div>
        );
      }}
    />
  );
}

/** A message sent too soon can go back to the composer until the conversation has moved on (a reply). */
const editable = (task: TaskView) =>
  ["pending", "running", "interrupted"].includes(task.status) &&
  task.replies.length === 0 &&
  task.pendingReply === null;
