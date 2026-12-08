import type { QueueFilterStatus } from "@/lib/queue-order";

export const STATUS_LABELS: Record<QueueFilterStatus, string> = {
  pinned: "Pinned",
  running: "Running",
  pending: "Pending",
  "needs-review": "Review",
  interrupted: "Interrupted",
  draft: "Draft",
};

/** One of the queue's filter chips (`key` null = All). */
export interface StatusChip {
  key: QueueFilterStatus | null;
  label: string;
  count: number;
}
