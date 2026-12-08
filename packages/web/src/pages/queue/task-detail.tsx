import type { TaskView } from "@my-ai-slaves/shared";
import { DiffPanel, ReviewActions } from "@/components/diff-panel";
import { LiveOutput } from "@/components/live-output";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PromptReceived } from "./components/prompt-received";
import { ReplyBox } from "./components/reply-box";
import { TaskHeader } from "./components/task-header";
import { TaskHistory } from "./components/task-history";
import { TaskMessage } from "./components/task-message";
import { TaskTabsList } from "./components/task-tabs-list";
import { useTaskDetail } from "./use-task-detail";

export { DiscardTaskButton } from "./components/discard-task-button";
export { PinTaskButton } from "./components/pin-task-button";
export { ReplyBox } from "./components/reply-box";
export { TaskHistory } from "./components/task-history";

type TaskDetailProps = { task: TaskView };

export function TaskDetail({ task }: TaskDetailProps) {
  const detail = useTaskDetail(task);
  const { tab, setTab, readOnly, reviewable, awaitingReview } = detail;

  return (
    // Narrow windows: the pane scrolls as one page (the queue page's wrapper), so the title block can
    // scroll away; the tab area keeps a fixed share of the window and the reply box stays at the bottom.
    // Wide windows: everything above the reply box scrolls inside the pane (the tab area keeps a minimum height)
    // and the reply box never shrinks, so a short window still shows the box to reply in.
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-0">
      <div className="scroll-quiet flex flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      <TaskHeader task={task}>
        <PromptReceived entries={detail.history} attachments={task.attachments} />
        <Tabs value={tab} onValueChange={setTab} className="mt-3">
          <TaskTabsList className="border-b-0" readOnly={readOnly} reviewable={reviewable} />
        </Tabs>
      </TaskHeader>
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col px-4 lg:px-6 py-4 max-lg:h-[70dvh] max-lg:flex-none lg:min-h-56">
        <TaskTabsList className="hidden" readOnly={readOnly} reviewable={reviewable} />
        <TabsContent value="live" className="flex min-h-0 flex-col gap-3">
          {readOnly && awaitingReview && !task.pinned && (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <ReviewActions task={task} onDone={() => setTab("history")} />
            </div>
          )}
          <LiveOutput taskId={task.id} running={task.status === "running"} />
        </TabsContent>
        <TabsContent value="diff" className="flex min-h-0 flex-col">
          {reviewable && (
            <DiffPanel
              taskId={task.id}
              version={task.updatedAt}
              actions={task.pinned ? undefined : <ReviewActions task={task} onDone={() => setTab("history")} />}
            />
          )}
        </TabsContent>
        <TabsContent value="history" className="scroll-quiet min-h-0 overflow-auto">
          <TaskHistory taskId={task.id} version={task.updatedAt} />
        </TabsContent>
      </Tabs>
      {detail.history && !detail.ranOnce && <TaskMessage task={task} />}
      </div>
      {task.pinned ? (
        <p className="mx-4 mb-3 text-xs text-muted-foreground lg:mx-6">Pinned. Unpin it to reply, mark it finished or discard it.</p>
      ) : (
        detail.replyable && <ReplyBox key={task.id} taskId={task.id} repo={task.repo} taskMode={task.mode} />
      )}
    </div>
  );
}
