import { z } from "zod";
import { Timestamp } from "./common";

/** What one run of a task changed in its main repo, between the run's start and its end. */
export const RecordedRun = z.object({
  /** When the run started. */
  at: Timestamp,
  /** Which of the task's prompts it ran: 0 = its message, n = its nth reply. */
  prompt: z.int().min(0),
  /** The start of that prompt's text, to tell the runs apart. */
  text: z.string(),
  /** The branch checked out when the run ended (or the commit, when detached). */
  ref: z.string(),
  /** Where the checkout was when it started; null in a repo without commits. */
  startedOn: z.object({ ref: z.string(), commit: z.string() }).nullable(),
  patch: z.string(),
  /** Part of the patch was over the size limit and left out. */
  truncated: z.boolean().optional(),
});
export type RecordedRun = z.infer<typeof RecordedRun>;

/** `.data/diffs/<task id>.json`: what each run of the task changed, oldest first. */
export const TaskDiffsFile = z.object({ runs: z.array(RecordedRun).default([]) });
export type TaskDiffsFile = z.infer<typeof TaskDiffsFile>;
