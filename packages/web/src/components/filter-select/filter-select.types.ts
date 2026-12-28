import type { StatusTone } from "@/components/status.utils";

/** One tickable row of a filter dropdown. */
export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
  /** How many tasks it keeps. */
  count: number;
  /** Its colour, for options that have one (statuses). */
  tone?: StatusTone;
}

/** A repo and its number of tasks in the list being filtered. */
export interface RepoCount {
  id: string;
  count: number;
}
