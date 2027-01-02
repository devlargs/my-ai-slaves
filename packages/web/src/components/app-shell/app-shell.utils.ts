import { isAnswered, type TaskMode, type TaskStatus } from "@my-ai-slaves/shared";
import { NAV, type QueueTally, type Route } from "@/components/app-shell/app-shell.types";

/** The page a location hash names ("#/repos?repo=x" opens a page at one item); the queue for anything else. */
export function routeFromHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  return NAV.some((n) => n.route === r) ? (r as Route) : "queue";
}

/** The queue's size (a repo's backlog isn't on it), and how many of its tasks are running, waiting for review or answered. */
export function queueTally(tasks: readonly { status: TaskStatus; mode: TaskMode; backlog?: boolean }[]): QueueTally {
  return {
    total: tasks.filter((t) => !t.backlog).length,
    running: tasks.filter((t) => t.status === "running").length,
    review: tasks.filter((t) => t.status === "needs-review" && !isAnswered(t)).length,
    answered: tasks.filter(isAnswered).length,
  };
}

/** The queue count's tooltip: "3 in the queue · 1 waiting for review · 1 answered". */
export function queueCountsTitle(total: number, review: number, answered: number): string {
  return [`${total} in the queue`, review > 0 && `${review} waiting for review`, answered > 0 && `${answered} answered`].filter(Boolean).join(" · ");
}
