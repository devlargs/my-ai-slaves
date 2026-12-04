import { NO_REPO, NO_REPO_NAME, type RepoView } from "@my-ai-slaves/shared";
import { CheckIcon, ChevronDownIcon, MessageCircleQuestionIcon, TagIcon } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { LabelColorsButton, labelColorAttr } from "@/components/label-badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLabelColor } from "@/lib/hooks";
import { thisMachine } from "@/lib/machine";
import { cn, storageGet, storageSet } from "@/lib/utils";

/** The repos a task works in: the first is the main one (the CLI runs there), the rest are opened as they are. */
export interface RepoSelection {
  main: string | undefined;
  extras: string[];
}

const FILTER_KEY = "slaves.repoPickerLabelFilter";
/** Filter value for repos without any label (labels can't contain control characters, so no clash). */
const NO_LABEL = "\u0000none";

/** Every label in use (first spelling wins, case-insensitive), sorted by name. */
function collectLabels(repos: RepoView[]): string[] {
  const byKey = new Map<string, string>();
  for (const repo of repos) for (const label of repo.labels) if (!byKey.has(label.toLowerCase())) byKey.set(label.toLowerCase(), label);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
}

const byName = (a: RepoView, b: RepoView) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) ||
  (a.host ?? "").localeCompare(b.host ?? "", undefined, { sensitivity: "base", numeric: true });

const where = (r: RepoView) => (r.host ? `on ${r.host}` : `on ${thisMachine}`);

/**
 * Single-select for the composer: picking a repo makes it the task's repo (and drops any other repos
 * a draft carried over) and closes the list.
 */
export function RepoPicker({
  repos: unsorted,
  value,
  onChange,
}: {
  repos: RepoView[];
  value: RepoSelection;
  onChange: (next: RepoSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  // Listed alphabetically by name (then machine), whatever order they were added in.
  const repos = useMemo(() => [...unsorted].sort(byName), [unsorted]);
  const colorOf = useLabelColor();
  const main = repos.find((r) => r.id === value.main);
  const extras = value.extras.map((id) => repos.find((r) => r.id === id)).filter((r): r is RepoView => Boolean(r));
  const selected = new Set([value.main]);
  // No repository: an Ask-only question on a picked subscription.
  const bare = value.main === NO_REPO;

  // Filter the list by label (remembered across visits). The picked repo always stays visible.
  const [filter, setFilter] = useState<string | null>(() => storageGet(FILTER_KEY) || null);
  const labels = useMemo(() => collectLabels(repos), [repos]);
  const hasUnlabelled = repos.some((r) => r.labels.length === 0);
  const activeFilter =
    filter === NO_LABEL && hasUnlabelled
      ? NO_LABEL
      : (labels.find((l) => l.toLowerCase() === filter?.toLowerCase()) ?? null);
  const matches = (r: RepoView, f: string | null) =>
    f === null ||
    (f === NO_LABEL ? r.labels.length === 0 : r.labels.some((l) => l.toLowerCase() === f.toLowerCase()));
  const shown = repos.filter((r) => selected.has(r.id) || matches(r, activeFilter));

  // Changing the label clears the selection, so only repos with that label show.
  const pickFilter = (next: string | null) => {
    setFilter(next);
    storageSet(FILTER_KEY, next ?? "");
    if (next === activeFilter) return;
    if (main || bare || value.extras.length > 0) onChange({ main: undefined, extras: [] });
  };

  const pick = (repo: RepoView) => {
    onChange({ main: repo.id, extras: [] });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Repositories"
          className="flex h-7 max-w-full min-w-0 flex-auto cursor-pointer items-center justify-between gap-2 rounded-md border border-transparent px-2.5 text-xs font-medium text-ink transition-colors hover:bg-paper-2 focus-visible:border-signal/70 focus-visible:ring-3 focus-visible:ring-signal/15 focus-visible:outline-none data-[state=open]:border-signal/70"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">
              {main ? `${main.name}${main.host ? ` · ${main.host}` : ""}` : bare ? NO_REPO_NAME : "Repository"}
            </span>
            {extras.length > 0 && (
              <span
                className="num shrink-0 rounded-full bg-ink px-1.5 text-[10px] leading-4 text-paper"
                title={`Also: ${extras.map((r) => r.name).join(", ")}`}
              >
                +{extras.length}
              </span>
            )}
          </span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0">
        {labels.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-1 border-b border-rule p-2"
            role="radiogroup"
            aria-label="Filter by label"
          >
            <FilterChip active={activeFilter === null} onClick={() => pickFilter(null)}>
              All
            </FilterChip>
            {labels.map((label) => (
              <FilterChip key={label} active={activeFilter === label} onClick={() => pickFilter(label)}>
                <TagIcon
                  className={cn("size-3", activeFilter !== label && "label-dot")}
                  {...labelColorAttr(colorOf(label))}
                />
                {label}
              </FilterChip>
            ))}
            {hasUnlabelled && (
              <FilterChip active={activeFilter === NO_LABEL} onClick={() => pickFilter(NO_LABEL)}>
                No label
              </FilterChip>
            )}
            <LabelColorsButton labels={labels} className="ml-auto" />
          </div>
        )}
        <ul className="scroll-quiet max-h-72 overflow-auto p-1" role="listbox" aria-label="Repositories">
          <li>
            <button
              type="button"
              role="option"
              aria-selected={bare}
              onClick={() => {
                onChange({ main: NO_REPO, extras: [] });
                setOpen(false);
              }}
              title="Ask a question that needs no repository: it runs read-only in an empty folder, on the subscription you pick"
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-md py-1.5 pr-2 pl-2 text-left transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full border",
                  bare ? "border-ink bg-ink text-paper" : "border-rule-strong bg-surface",
                )}
                aria-hidden
              >
                {bare ? <CheckIcon className="size-3" /> : <MessageCircleQuestionIcon className="size-3 text-muted-foreground" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                {NO_REPO_NAME}
                <span className="text-[11px] text-muted-foreground"> · Ask only</span>
              </span>
            </button>
          </li>
          {shown.length > 0 && <li aria-hidden className="mx-2 my-1 border-t border-rule" />}
          {shown.map((repo) => {
            const on = repo.id === main?.id;
            return (
              <li key={repo.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => pick(repo)}
                  title={repo.host ? `${repo.path} ${where(repo)}` : repo.path}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-md py-1.5 pr-2 pl-2 text-left transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-surface",
                    )}
                    aria-hidden
                  >
                    {on && <CheckIcon className="size-3" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                    {repo.name}
                    {repo.host && <span className="text-muted-foreground"> · {repo.host}</span>}
                    {repo.labels.length > 0 && (
                      <span className="text-[11px] text-muted-foreground">
                        {" · "}
                        {repo.labels.map((label, i) => (
                          <span key={label}>
                            {i > 0 && ", "}
                            <span className="label-ink" {...labelColorAttr(colorOf(label))}>
                              {label}
                            </span>
                          </span>
                        ))}
                      </span>
                    )}
                    {repo.availability.state === "unreachable" && (
                      <span className="text-warning-ink"> (unreachable)</span>
                    )}
                    {repo.availability.state === "path-missing" && (
                      <span className="text-warning-ink"> (path not set here)</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex h-5 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        active ? "border-ink bg-ink text-paper" : "border-rule bg-surface text-ink-2 hover:border-rule-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
