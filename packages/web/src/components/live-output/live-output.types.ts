import type { UserLabels } from "@/components/live-rows";

/** Rows rendered at first; a long run's earlier rows load on demand, so the page stays light. */
export const ITEM_WINDOW = 150;
export const RAW_WINDOW = 1000;

export const TASK_LABELS: UserLabels = { first: "Your task", reply: "Your reply" };

/** The "Full view" switch is remembered across tasks and reloads. */
export const FULL_VIEW_KEY = "live-output-full-view";

/** The CLI wrote nothing for this long: said so, in the warning colour, so a stuck run is noticed. */
export const QUIET_MS = 2 * 60 * 1000;
