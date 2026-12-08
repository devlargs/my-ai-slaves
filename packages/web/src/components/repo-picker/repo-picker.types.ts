/** The repos a task works in: the first is the main one (the CLI runs there), the rest are opened as they are. */
export interface RepoSelection {
  main: string | undefined;
  extras: string[];
}

export const FILTER_KEY = "slaves.repoPickerLabelFilter";
/** Filter value for repos without any label (labels can't contain control characters, so no clash). */
export const NO_LABEL = "\u0000none";
