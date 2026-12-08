import type { BadgeVariant } from "@/components/ui/badge";
import type { BackgroundTask } from "@/lib/store";

/** Steps rendered at first in a background task's view; earlier ones load on demand. */
export const STEP_WINDOW = 150;

export const KIND_LABEL: Record<BackgroundTask["kind"], string> = { agent: "Agent", command: "Command", other: "Task" };

export const STATUS_LABEL: Record<BackgroundTask["status"], string> = {
  running: "Running",
  completed: "Done",
  failed: "Failed",
  stopped: "Stopped",
};

export const STATUS_BADGE: Record<BackgroundTask["status"], BadgeVariant> = {
  running: "signal",
  completed: "success",
  failed: "destructive",
  stopped: "secondary",
};
