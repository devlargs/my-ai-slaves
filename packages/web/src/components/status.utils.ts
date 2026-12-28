import type { BadgeVariant } from "@/components/ui/badge";

const taskVariants: Record<string, BadgeVariant> = {
  draft: "secondary",
  pending: "outline",
  running: "signal",
  "needs-review": "review",
  answered: "answered",
  interrupted: "destructive",
  done: "success",
  failed: "destructive",
  discarded: "secondary",
  cancelled: "secondary",
};

/** The badge a task status is shown with. */
export const taskVariant = (status: string): BadgeVariant => taskVariants[status] ?? "outline";

/** A badge's colour without its pill: the text class, and whether its dot is hollow (the outlined badge). */
export interface StatusTone {
  text: string;
  hollow?: boolean;
}

const variantTones: Record<BadgeVariant, StatusTone> = {
  default: { text: "text-ink-2" },
  signal: { text: "text-signal-ink" },
  secondary: { text: "text-muted-foreground" },
  outline: { text: "text-muted-foreground", hollow: true },
  success: { text: "text-success-ink" },
  review: { text: "text-review-ink" },
  answered: { text: "text-answered-ink" },
  warning: { text: "text-warning-ink" },
  destructive: { text: "text-danger-ink" },
};

/** The colour of a status where it isn't a badge (the Status filter); anything else ("pinned") is neutral. */
export const statusTone = (status: string): StatusTone =>
  variantTones[status in taskVariants ? taskVariant(status) : "default"];
