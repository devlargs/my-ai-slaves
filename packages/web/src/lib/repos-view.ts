/** How the Repos page shows its repos: a grid of folder tiles (the default) or the list of cards. */
export type ReposView = "grid" | "list";

/** Browser-storage key for the picked view (a per-browser display preference, like the label filter). */
export const REPOS_VIEW_KEY = "slaves.reposView";

/** The saved view; anything but "list" (nothing saved, an old or garbled value) is the grid. */
export function parseReposView(saved: string | null | undefined): ReposView {
  return saved === "list" ? "list" : "grid";
}
