import type { GraphCommit, PullRequestSummary, RemoteBranch, RepoGraph } from "@my-ai-slaves/shared";
import { storageGet } from "@/lib/utils";

/** One label on a commit: a branch shown once even when it's both local and on remotes (laptop + cloud icons). */
export interface RefGroup {
  name: string;
  kind: "branch" | "tag" | "detached";
  local: boolean;
  remotes: string[];
  /** The checked-out branch. */
  head: boolean;
}

export function groupRefs(refs: string[], remoteRefs: Map<string, RemoteBranch>): RefGroup[] {
  const groups = new Map<string, RefGroup>();
  const branch = (name: string) => {
    let g = groups.get(`b:${name}`);
    if (!g) {
      g = { name, kind: "branch", local: false, remotes: [], head: false };
      groups.set(`b:${name}`, g);
    }
    return g;
  };
  for (const label of refs) {
    if (label === "HEAD") groups.set("HEAD", { name: "HEAD", kind: "detached", local: true, remotes: [], head: true });
    else if (label.startsWith("HEAD -> ")) Object.assign(branch(label.slice(8)), { local: true, head: true });
    else if (label.startsWith("tag: ")) groups.set(`t:${label}`, { name: label.slice(5), kind: "tag", local: false, remotes: [], head: false });
    else if (remoteRefs.has(label)) {
      const r = remoteRefs.get(label)!;
      branch(r.name).remotes.push(r.remote);
    } else if (!label.endsWith("/HEAD")) branch(label).local = true;
  }
  const rank = (g: RefGroup) => (g.head ? 0 : g.kind === "branch" ? (g.local ? 1 : 2) : g.kind === "tag" ? 3 : 4);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b));
}

/**
 * The branch a pull request comes from, when it's in this checkout: the local branch of that name, else
 * origin's (any remote's when there's no origin). A fork's branch isn't here, so null.
 */
export function pullBranch(graph: RepoGraph, pr: PullRequestSummary): { ref: string; commit: string } | null {
  if (pr.fork) return null;
  const local = graph.local.find((b) => b.name === pr.head);
  if (local) return { ref: local.name, commit: local.commit };
  const remotes = graph.remote.filter((b) => b.name === pr.head);
  const remote = remotes.find((b) => b.remote === "origin") ?? remotes[0];
  return remote ? { ref: remote.ref, commit: remote.commit } : null;
}

/** What was right-clicked: a branch label (local and/or on remotes) or a commit row. */
export interface MenuTarget {
  commit: string;
  /** Local branch name, when the label is (or has) a local branch. */
  local: string | null;
  /** Remote-tracking refs on the label ("origin/main"). */
  remotes: string[];
}
export const targetName = (t: MenuTarget) => t.local ?? t.remotes[0] ?? null;
/** The refs Hide / Solo / Pin act on: the local branch and its remote copies. */
export const targetKeys = (t: MenuTarget) => [...(t.local ? [t.local] : []), ...t.remotes];

/** Which branches the graph shows (GitKraken's Hide / Solo / Pin to Left), remembered per repo. */
export interface GraphView {
  hidden: string[];
  solo: string[];
  pinned: string | null;
  /** Stash commit hashes hidden from the sidebar's Stashes group and the graph (the stash's Hide). */
  hiddenStashes: string[];
}
const EMPTY_VIEW: GraphView = { hidden: [], solo: [], pinned: null, hiddenStashes: [] };
export const viewKey = (repoId: string) => `git-graph.view.${repoId}`;
export function storedView(repoId: string): GraphView {
  try {
    const v = JSON.parse(storageGet(viewKey(repoId)) ?? "null") as Partial<GraphView> | null;
    if (!v) return EMPTY_VIEW;
    const list = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : []);
    return {
      hidden: list(v.hidden),
      solo: list(v.solo),
      pinned: typeof v.pinned === "string" ? v.pinned : null,
      hiddenStashes: list(v.hiddenStashes),
    };
  } catch {
    return EMPTY_VIEW;
  }
}

/** The ref key ("main", "origin/main") → its commit. */
export function refCommits(graph: RepoGraph): Map<string, string> {
  return new Map([...graph.local.map((b) => [b.name, b.commit] as const), ...graph.remote.map((b) => [b.ref, b.commit] as const)]);
}

/**
 * The commits to draw with branches hidden or soloed: those reachable (in the loaded page) from the
 * branches still shown, plus tags and the checked-out commit (unless soloing).
 */
export function visibleCommits(graph: RepoGraph, view: GraphView): GraphCommit[] {
  if (view.hidden.length === 0 && view.solo.length === 0) return graph.commits;
  const tips = new Set<string>();
  const byRef = refCommits(graph);
  if (view.solo.length > 0) {
    for (const key of view.solo) {
      const c = byRef.get(key);
      if (c) tips.add(c);
    }
  } else {
    const hidden = new Set(view.hidden);
    for (const [key, c] of byRef) if (!hidden.has(key)) tips.add(c);
    for (const c of graph.commits) {
      if (c.refs.some((r) => r === "HEAD" || r.startsWith("HEAD -> ") || r.startsWith("tag: "))) tips.add(c.hash);
    }
  }
  const byHash = new Map(graph.commits.map((c) => [c.hash, c]));
  const seen = new Set<string>();
  const stack = [...tips];
  while (stack.length) {
    const h = stack.pop()!;
    if (seen.has(h)) continue;
    const c = byHash.get(h);
    if (!c) continue;
    seen.add(h);
    stack.push(...c.parents);
  }
  return graph.commits.filter((c) => seen.has(c.hash));
}
