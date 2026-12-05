import type { GraphCommit, PullRequestSummary, RemoteBranch, RepoGraph, StashEntry } from "@my-ai-slaves/shared";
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

export interface TreeNode<T> {
  name: string;
  path: string;
  children: TreeNode<T>[];
  item?: T;
}

/** Splits "fix/announce-banner" style names into folders, folders first, then by name. */
export function buildTree<T>(items: T[], nameOf: (item: T) => string): TreeNode<T>[] {
  const root: TreeNode<T> = { name: "", path: "", children: [] };
  for (const item of items) {
    const parts = nameOf(item).split("/");
    let node = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join("/");
      const leaf = i === parts.length - 1;
      // Each item is its own leaf; folders are shared.
      let next = leaf ? undefined : node.children.find((c) => c.name === part && c.item === undefined);
      if (!next) {
        next = { name: part, path, children: [] };
        node.children.push(next);
      }
      if (leaf) next.item = item;
      node = next;
    });
  }
  const sort = (nodes: TreeNode<T>[]) => {
    nodes.sort((a, b) => Number(a.item !== undefined) - Number(b.item !== undefined) || a.name.localeCompare(b.name));
    for (const n of nodes) sort(n.children);
  };
  sort(root.children);
  return root.children;
}

/**
 * Joins a folder that holds only one folder with it ("openspec" › "changes" › "x" → "openspec/changes/x"), as
 * code editors do, so a deep path takes one row in a narrow list. The joined folder keeps the inner path.
 */
export function compactTree<T>(nodes: TreeNode<T>[]): TreeNode<T>[] {
  return nodes.map((node) => {
    if (node.item !== undefined) return node;
    let folder = node;
    let name = node.name;
    while (folder.children.length === 1 && folder.children[0]!.item === undefined) {
      folder = folder.children[0]!;
      name = `${name}/${folder.name}`;
    }
    return { name, path: folder.path, children: compactTree(folder.children) };
  });
}

/** "WIP on main:59bf2b5 Merge …" → "59bf2b5 Merge …", "On main: my message" → "my message" (as GitKraken lists them). */
export function stashLabel(st: StashEntry): string {
  return st.message.replace(/^(?:WIP on|On) [^:]*: /, "") || st.message;
}

/** A stash as a commit row, for the details pane. */
export function stashCommit(st: StashEntry): GraphCommit {
  return {
    hash: st.hash,
    parents: st.base ? [st.base] : [],
    author: st.author,
    email: st.email,
    avatar: st.avatar,
    date: st.date,
    subject: st.message,
    refs: [],
  };
}

/** A stash's row text, as GitKraken shows it: "WIP on main" for a plain `git stash`, else your message. */
export function stashRowLabel(st: StashEntry): string {
  return /^WIP on [^:]*:/.test(st.message) ? st.message.slice(0, st.message.indexOf(":")) : stashLabel(st);
}

/**
 * The graph's rows with the stashes drawn in (GitKraken's): each one where it was made, above the commit
 * it was made on and among the commits by date (newer ones above it). A stash whose commit isn't shown
 * (not loaded yet, or on a hidden branch) or that is hidden itself isn't drawn.
 */
export function withStashes(commits: GraphCommit[], stashes: StashEntry[], hidden: readonly string[] = []): GraphCommit[] {
  if (stashes.length === 0) return commits;
  const at = new Map(commits.map((c, i) => [c.hash, i]));
  const placed: { before: number; order: number; commit: GraphCommit }[] = [];
  stashes.forEach((st, order) => {
    const base = at.get(st.base);
    if (base === undefined || hidden.includes(st.hash)) return;
    const time = Date.parse(st.date);
    let before = base;
    for (let i = 0; i < base; i++) {
      if (Date.parse(commits[i]!.date) <= time) {
        before = i;
        break;
      }
    }
    placed.push({ before, order, commit: stashCommit(st) });
  });
  if (placed.length === 0) return commits;
  placed.sort((a, b) => a.before - b.before || a.order - b.order);
  const out: GraphCommit[] = [];
  let k = 0;
  commits.forEach((c, i) => {
    while (k < placed.length && placed[k]!.before === i) out.push(placed[k++]!.commit);
    out.push(c);
  });
  return out;
}

/** What was right-clicked: a branch label (local and/or on remotes) or a commit row. */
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

/** What the graph's loading overlay says while a toolbar or menu action runs. */
export function workingLabel(action: { op: string; ref?: string; branch?: string; name?: string; pop?: boolean } | string): string {
  if (typeof action === "string") {
    const verbs: Record<string, string> = {
      undo: "Undoing",
      redo: "Redoing",
      pull: "Pulling",
      push: "Pushing",
      stash: "Stashing changes",
      pop: "Popping stash",
      branch: "Creating branch",
      commit: "Committing",
    };
    return `${verbs[action] ?? "Working"}…`;
  }
  const on = (verb: string, what: string | undefined) => (what ? `${verb} ${what}…` : `${verb}…`);
  switch (action.op) {
    case "checkout":
      return on("Checking out", action.ref);
    case "merge":
      return on("Merging", action.ref);
    case "merge-abort":
      return "Aborting merge…";
    case "rebase":
    case "interactive-rebase":
      return on("Rebasing onto", action.ref);
    case "pull":
      return on("Pulling", action.branch);
    case "push":
      return on("Pushing", action.branch);
    case "create-branch":
      return on("Creating branch", action.name);
    case "delete-branch":
      return on("Deleting", action.ref);
    case "rename-branch":
      return on("Renaming", action.branch);
    case "cherry-pick":
      return "Cherry-picking…";
    case "revert":
      return "Reverting…";
    case "reset":
      return "Resetting…";
    case "stash-save":
      return "Stashing changes…";
    case "stash-apply":
      return action.pop ? "Popping stash…" : "Applying stash…";
    case "stash-drop":
      return "Deleting stash…";
    default:
      return "Working…";
  }
}

/** The corner alert's title once an action is done: "Pulled main" when it worked, "Pull failed" when it didn't. */
export function outcomeLabel(
  action: { op: string; ref?: string; branch?: string; name?: string; pop?: boolean; mode?: string } | string,
  ok: boolean,
): string {
  const done = (verb: string, what?: string) => (what ? `${verb} ${what}` : verb);
  if (typeof action === "string") {
    const labels: Record<string, [string, string]> = {
      undo: ["Undone", "Undo failed"],
      redo: ["Redone", "Redo failed"],
      pull: ["Pulled", "Pull failed"],
      push: ["Pushed", "Push failed"],
      stash: ["Changes stashed", "Stash failed"],
      pop: ["Stash popped", "Pop failed"],
      branch: ["Branch created", "Couldn't create branch"],
      commit: ["Committed", "Commit failed"],
    };
    const pair = labels[action];
    return pair ? pair[ok ? 0 : 1] : ok ? "Done" : "Failed";
  }
  const pick = (success: string, failure: string) => (ok ? success : failure);
  switch (action.op) {
    case "checkout":
      return pick(done("Checked out", action.ref), "Checkout failed");
    case "merge":
      return pick(done("Merged", action.ref), "Merge Failed");
    case "merge-abort":
      return pick("Merge aborted", "Couldn't abort the merge");
    case "rebase":
    case "interactive-rebase":
      return pick(done("Rebased onto", action.ref), "Rebase failed");
    case "pull":
      return pick(done("Pulled", action.branch), "Pull failed");
    case "push":
      return pick(done("Pushed", action.branch), "Push failed");
    case "set-upstream":
      return pick(done("Upstream set for", action.branch), "Couldn't set the upstream");
    case "create-branch":
      return pick(done("Created branch", action.name), "Couldn't create branch");
    case "delete-branch":
      return pick(done("Deleted", action.ref), "Delete failed");
    case "rename-branch":
      return pick(done("Renamed to", action.name), "Rename failed");
    case "cherry-pick":
      return pick("Cherry-picked", "Cherry-pick failed");
    case "revert":
      return pick("Reverted", "Revert failed");
    case "reset":
      return pick(action.mode ? `Reset (${action.mode})` : "Reset", "Reset failed");
    case "tag":
      return pick(done("Tagged", action.name), "Couldn't create tag");
    case "stash-save":
      return pick("Changes stashed", "Stash failed");
    case "stash-apply":
      return action.pop ? pick("Stash popped", "Pop failed") : pick("Stash applied", "Apply failed");
    case "stash-drop":
      return pick("Stash deleted", "Delete failed");
    case "stash-rename":
      return pick("Stash message saved", "Couldn't edit the stash message");
    default:
      return ok ? "Done" : "Failed";
  }
}
