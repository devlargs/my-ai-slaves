/** One tickable row of a filter dropdown. */
export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
  /** How many tasks it keeps. */
  count: number;
}

/** A repo and its number of tasks in the list being filtered. */
export interface RepoCount {
  id: string;
  count: number;
}
