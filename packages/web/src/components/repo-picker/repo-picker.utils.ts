import type { RepoView } from "@my-ai-slaves/shared";
import { NO_LABEL } from "@/components/repo-picker/repo-picker.types";

type Labelled = Pick<RepoView, "labels">;

/** Every label in use (first spelling wins, case-insensitive), sorted by name. */
export function collectLabels(repos: Labelled[]): string[] {
  const byKey = new Map<string, string>();
  for (const repo of repos) for (const label of repo.labels) if (!byKey.has(label.toLowerCase())) byKey.set(label.toLowerCase(), label);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
}

/** By name, then machine (case-insensitive, numbers in order). */
export const byName = (a: Pick<RepoView, "name" | "host">, b: Pick<RepoView, "name" | "host">): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) ||
  (a.host ?? "").localeCompare(b.host ?? "", undefined, { sensitivity: "base", numeric: true });

/** The remembered filter, if it still applies: a label in use (in its current spelling), or "no label" while some repo has none. */
export function resolveFilter(filter: string | null, labels: string[], hasUnlabelled: boolean): string | null {
  return filter === NO_LABEL && hasUnlabelled
    ? NO_LABEL
    : (labels.find((l) => l.toLowerCase() === filter?.toLowerCase()) ?? null);
}

/** Whether a repo passes the label filter (null: every repo). */
export function matchesFilter(repo: Labelled, filter: string | null): boolean {
  return (
    filter === null ||
    (filter === NO_LABEL ? repo.labels.length === 0 : repo.labels.some((l) => l.toLowerCase() === filter.toLowerCase()))
  );
}

/** The one repo a filter leaves, or undefined when it leaves none or several. */
export function onlyMatch<T extends Labelled>(repos: T[], filter: string | null): T | undefined {
  const matches = repos.filter((r) => matchesFilter(r, filter));
  return matches.length === 1 ? matches[0] : undefined;
}

/** The trigger's text: the picked repo (and its machine), the no-repo choice, or "Repository". */
export function triggerText(main: Pick<RepoView, "name" | "host"> | undefined, bare: boolean, noRepoName: string): string {
  return main ? `${main.name}${main.host ? ` · ${main.host}` : ""}` : bare ? noRepoName : "Repository";
}

/** Where a repo lives, for its tooltip. */
export function whereText(repo: Pick<RepoView, "host">, thisMachine: string): string {
  return repo.host ? `on ${repo.host}` : `on ${thisMachine}`;
}
