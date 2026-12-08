import { type HistoryItem, NO_REPO } from "@my-ai-slaves/shared";
import { ActivityIcon, FileDiffIcon, HistoryIcon, Undo2Icon } from "lucide-react";
import { DiffPanel } from "@/components/diff-panel";
import { LiveOutput } from "@/components/live-output";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { openTaskInQueue } from "@/lib/open-task";
import { formatTime } from "@/lib/utils";
import { TaskMessage } from "@/pages/history/components/task-message";
import { useHistoryDetail } from "@/pages/history/use-history-detail";
import { ReplyBox, TaskHistory } from "@/pages/queue/task-detail";

interface HistoryDetailProps {
  item: HistoryItem;
}

/** An ended task: the same Live / Diff / History tabs as the queue's task view, read-only. */
export function HistoryDetail({ item }: HistoryDetailProps) {
  const { tab, setTab, loaded, resumes, mode, restore } = useHistoryDetail(item.taskId);
  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-0">
      <div className="border-b border-rule px-4 pt-4 lg:px-6">
        <div className="flex flex-wrap items-start justify-end gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="title-display text-lg leading-snug wrap-anywhere">{item.title}</h2>
            <div className="mt-1 font-mono text-[11px] text-muted-foreground">
              {item.taskId} · queued {formatTime(item.queuedAt)} · ended {formatTime(item.endedAt)}
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="whitespace-nowrap"
            title="Take it out of History and put it back on the queue as it was"
            onClick={restore}
          >
            <Undo2Icon /> Back to queue
          </Button>
        </div>
        <Tabs value={tab} onValueChange={setTab} className="mt-3">
          <TabsList className="border-b-0">
            <TabsTrigger value="live">
              <ActivityIcon /> Live
            </TabsTrigger>
            <TabsTrigger value="diff" disabled={item.repo === NO_REPO} title={item.repo === NO_REPO ? "No repository, so nothing to diff" : undefined}>
              <FileDiffIcon /> Diff
            </TabsTrigger>
            <TabsTrigger value="history">
              <HistoryIcon /> History
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col px-4 py-4 max-lg:h-[70dvh] max-lg:flex-none lg:px-6">
        <TabsContent value="live" className="flex min-h-0 flex-col">
          <LiveOutput taskId={item.taskId} emptyText="No output was logged for this task." />
        </TabsContent>
        <TabsContent value="diff" className="flex min-h-0 flex-col">
          {tab === "diff" && <DiffPanel taskId={item.taskId} />}
        </TabsContent>
        <TabsContent value="history" className="scroll-quiet min-h-0 overflow-auto">
          <TaskHistory taskId={item.taskId} />
        </TabsContent>
      </Tabs>
      <TaskMessage message={item.message} />
      {loaded && (
        <ReplyBox key={item.taskId} taskId={item.taskId} repo={item.repo} taskMode={mode} resumes={resumes} onSent={() => openTaskInQueue(item.taskId)} />
      )}
    </div>
  );
}
