import type { RefGroup } from "@/components/git-graph/view-state";

/**
 * The author's GitHub picture, else Gravatar (by SHA-256 email hash), fetched through this app's server so
 * the browser never contacts a third party. Only used when Settings → "Show author avatars" is on.
 */
export const avatarUrl = (hash: string, size: number): string => `/api/avatars/${hash}?s=${size}`;

/** A branch label's tooltip detail: checked out, local, and which remotes have it. */
export function refPillTitle(group: RefGroup): string {
  return group.kind === "tag"
    ? `Tag ${group.name}`
    : group.kind === "detached"
      ? "Detached HEAD"
      : [group.head && "checked out", group.local && "local", ...group.remotes.map((r) => `on ${r}`)].filter(Boolean).join(" · ");
}

/** The labels drawn as pills (the first, plus a tag when the first isn't one) and the rest, folded into "+n". */
export function splitRefGroups(groups: RefGroup[]): { shown: RefGroup[]; rest: RefGroup[] } {
  const [first] = groups;
  if (!first) return { shown: [], rest: [] };
  // A tag gets its own pill next to the branch, rather than hiding behind "+n".
  const tag = first.kind === "tag" ? undefined : groups.find((g) => g.kind === "tag");
  const shown = tag ? [first, tag] : [first];
  return { shown, rest: groups.filter((g) => !shown.includes(g)) };
}
