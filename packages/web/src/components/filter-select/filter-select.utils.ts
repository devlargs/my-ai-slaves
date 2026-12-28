import type { FilterOption, RepoCount } from "@/components/filter-select/filter-select.types";
import { cn } from "@/lib/utils";

/** `value` ticked or unticked, keeping the options' order. */
export function toggleValue<T extends string>(options: readonly FilterOption<T>[], picked: readonly T[], value: T): T[] {
  return options.map((o) => o.value).filter((v) => (v === value ? !picked.includes(v) : picked.includes(v)));
}

/** What the closed dropdown says after its name: nothing (all), the one pick, or how many. */
export function pickedText<T extends string>(options: readonly FilterOption<T>[], picked: readonly T[]): string | null {
  if (picked.length === 0) return null;
  if (picked.length === 1) return options.find((o) => o.value === picked[0])?.label ?? "1";
  return String(picked.length);
}

/** The ticked options that have a colour, in the options' order: the closed dropdown's dots. */
export function pickedTones<T extends string>(options: readonly FilterOption<T>[], picked: readonly T[]): Pick<Required<FilterOption<T>>, "value" | "tone">[] {
  return options.flatMap((o) => (o.tone && picked.includes(o.value) ? [{ value: o.value, tone: o.tone }] : []));
}

/** The repos by name; a ticked one whose last task has left the list stays, with 0, so it can be unticked. */
export function repoOptions(repos: readonly RepoCount[], picked: readonly string[], repoName: (id: string) => string): FilterOption[] {
  const gone = picked.filter((id) => !repos.some((r) => r.id === id)).map((id) => ({ id, count: 0 }));
  return [...repos, ...gone]
    .map((r) => ({ value: r.id, label: repoName(r.id), count: r.count }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true }));
}

/** The pill of a filter dropdown or toggle; `active` = it narrows or sorts the list. */
export function filterTriggerClass(active: boolean): string {
  return cn(
    "inline-flex h-6 max-w-full min-w-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
    active ? "border-signal/55 bg-signal-soft text-signal-ink" : "border-rule text-ink-2 hover:border-rule-strong hover:text-ink",
  );
}
