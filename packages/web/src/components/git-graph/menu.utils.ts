import type { RepoGraph } from "@my-ai-slaves/shared";
import type { Field, RefMenuModel } from "@/components/git-graph/menu.types";
import { type GraphView, type MenuTarget, targetKeys, targetName } from "@/components/git-graph/view-state";

/** A branch name short enough for one menu line: the middle of a long one is cut out. */
export function shortRef(name: string, max = 36): string {
  if (name.length <= max) return name;
  const head = Math.ceil((max - 1) / 2);
  return `${name.slice(0, head)}…${name.slice(name.length - (max - 1 - head))}`;
}

/** Everything the right-click menu shows, worked out from the clicked target. */
export function refMenuModel(t: MenuTarget, graph: RepoGraph, view: GraphView): RefMenuModel {
  const name = targetName(t);
  const currentBranch = graph.local.find((b) => b.current) ?? null;
  const here = currentBranch?.name ?? "HEAD";
  const keys = targetKeys(t);
  return {
    target: t,
    name,
    here,
    headCommit: currentBranch?.commit ?? graph.commits.find((c) => c.refs.includes("HEAD"))?.hash ?? null,
    isCurrent: !!t.local && t.local === currentBranch?.name,
    local: t.local ? graph.local.find((b) => b.name === t.local) : undefined,
    short: t.commit.slice(0, 7),
    nameLabel: name ? shortRef(name) : "",
    hereLabel: shortRef(here),
    keys,
    hidden: keys.length > 0 && keys.every((k) => view.hidden.includes(k)),
    soloed: keys.length > 0 && keys.every((k) => view.solo.includes(k)),
    pinned: view.pinned !== null && keys.includes(view.pinned),
    remoteRefs: graph.remote.map((r) => r.ref),
    defaultRemote: graph.remote.some((r) => r.remote === "origin") ? "origin" : (graph.remote[0]?.remote ?? "origin"),
  };
}

const without = (list: string[], keys: string[]): string[] => list.filter((k) => !keys.includes(k));

/** Hide (or Show) these refs; hiding one takes it out of Solo. */
export function toggleHidden(view: GraphView, keys: string[], hidden: boolean): GraphView {
  return { ...view, hidden: hidden ? without(view.hidden, keys) : [...without(view.hidden, keys), ...keys], solo: without(view.solo, keys) };
}

/** Solo (or Unsolo) these refs; soloing one takes it out of Hide. */
export function toggleSolo(view: GraphView, keys: string[], soloed: boolean): GraphView {
  return { ...view, solo: soloed ? without(view.solo, keys) : [...without(view.solo, keys), ...keys], hidden: without(view.hidden, keys) };
}

/** Pin the first ref to the left (or unpin it). */
export function togglePinned(view: GraphView, keys: string[], pinned: boolean): GraphView {
  return { ...view, pinned: pinned ? null : keys[0]! };
}

/** A dialog's starting values. */
export function initialValues(fields: Field[] | undefined): Record<string, string> {
  return Object.fromEntries((fields ?? []).map((f) => [f.key, f.initial ?? ""]));
}

/** Every required field has something in it. */
export function fieldsReady(fields: Field[] | undefined, values: Record<string, string>): boolean {
  return (fields ?? []).every((f) => f.optional || !!values[f.key]?.trim());
}

/** The values with surrounding whitespace removed. */
export function trimValues(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
}
