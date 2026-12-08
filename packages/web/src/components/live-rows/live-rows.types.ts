import type { LiveItem } from "@/lib/store";

/** What your messages are labelled in the output (a task's first message and replies). */
export interface UserLabels {
  first: string;
  reply: string;
}

export type UserItem = Extract<LiveItem, { type: "user" }>;
export type ToolItem = Extract<LiveItem, { type: "tool" }>;
