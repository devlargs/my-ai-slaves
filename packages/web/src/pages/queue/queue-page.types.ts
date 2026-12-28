import type { QueueFilterStatus } from "@/lib/queue-order";

export const STATUS_LABELS: Record<QueueFilterStatus, string> = {
  pinned: "Pinned",
  running: "Running",
  pending: "Pending",
  "needs-review": "Review",
  answered: "Answered",
  interrupted: "Interrupted",
  draft: "Draft",
};
