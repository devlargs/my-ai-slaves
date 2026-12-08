import type { TaskStatus } from "@my-ai-slaves/shared";
import { NAV, type QueueTally, type Route } from "@/components/app-shell/app-shell.types";

/** The page a location hash names ("#/repos?repo=x" opens a page at one item); the queue for anything else. */
export function routeFromHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  return NAV.some((n) => n.route === r) ? (r as Route) : "queue";
}

/** The queue's size, and how many of its tasks are running or waiting for review. */
export function queueTally(tasks: readonly { status: TaskStatus }[]): QueueTally {
  return {
    total: tasks.length,
    running: tasks.filter((t) => t.status === "running").length,
    review: tasks.filter((t) => t.status === "needs-review").length,
  };
}

/** The queue count's tooltip: "3 in the queue · 1 waiting for review". */
export function queueCountsTitle(total: number, review: number): string {
  return [`${total} in the queue`, review > 0 && `${review} waiting for review`].filter(Boolean).join(" · ");
}
