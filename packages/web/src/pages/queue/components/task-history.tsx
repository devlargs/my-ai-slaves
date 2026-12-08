import { ActivityTimeline } from "@/components/activity-timeline";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";

type TaskHistoryProps = { taskId: string; version?: string };

export function TaskHistory({ taskId, version }: TaskHistoryProps) {
  const { data, loading } = useApi(() => api.taskHistory(taskId), [taskId, version], `task-history:${taskId}`);
  if (loading && !data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return <ActivityTimeline entries={data ?? []} />;
}
