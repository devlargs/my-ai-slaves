import type { RepoView } from "@my-ai-slaves/shared";

/** A repo tasks can run in here: reachable, its folder found on this computer and its path set here. */
export function repoUsable(repo: Pick<RepoView, "availability" | "needsPath">): boolean {
  return !repo.needsPath && repo.availability.state !== "unreachable" && repo.availability.state !== "path-missing";
}

/**
 * The accounts Settings lists: those in the chain of at least one usable repo, plus `keep` (just added on the
 * page). With no repos (or none known yet) every account is listed.
 */
export function usedAccountIds(
  accountIds: string[],
  repos: Pick<RepoView, "availability" | "needsPath" | "accountChain">[] | undefined,
  keep: ReadonlySet<string> = new Set(),
): Set<string> {
  if (!repos || repos.length === 0) return new Set(accountIds);
  const used = new Set<string>(keep);
  for (const repo of repos) if (repoUsable(repo)) for (const id of repo.accountChain) used.add(id);
  return new Set(accountIds.filter((id) => used.has(id)));
}

/** The full account order after the shown accounts were dragged into `shownOrder`: the others keep their places. */
export function mergeShownOrder(allIds: string[], shownOrder: string[]): string[] {
  const shown = new Set(shownOrder);
  let i = 0;
  return allIds.map((id) => (shown.has(id) ? (shownOrder[i++] as string) : id));
}
