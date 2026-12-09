import type { RepoView } from "@my-ai-slaves/shared";
import { NO_REPO_NAME } from "@my-ai-slaves/shared";
import { ChevronDownIcon } from "lucide-react";
import type { ReactElement } from "react";
import { LabelFilterBar } from "@/components/repo-picker/components/label-filter-bar";
import { NoRepoOption } from "@/components/repo-picker/components/no-repo-option";
import { RepoOption } from "@/components/repo-picker/components/repo-option";
import type { RepoSelection } from "@/components/repo-picker/repo-picker.types";
import { triggerText } from "@/components/repo-picker/repo-picker.utils";
import { useRepoPicker } from "@/components/repo-picker/use-repo-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLabelColor } from "@/lib/hooks";

export interface RepoPickerProps {
  repos: RepoView[];
  value: RepoSelection;
  onChange: (next: RepoSelection) => void;
}

/**
 * Single-select for the composer: picking a repo makes it the task's repo (and drops any other repos
 * a draft carried over) and closes the list.
 */
export function RepoPicker({ repos, value, onChange }: RepoPickerProps): ReactElement {
  const { open, setOpen, main, extras, bare, labels, hasUnlabelled, activeFilter, shown, pickFilter, pick, pickNoRepo } =
    useRepoPicker(repos, value, onChange);
  const colorOf = useLabelColor();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Repositories"
          className="flex h-7 max-w-full min-w-0 flex-initial cursor-pointer items-center justify-between gap-2 rounded-md border border-transparent px-2.5 text-xs font-medium text-ink transition-colors hover:bg-paper-2 focus-visible:border-signal/70 focus-visible:ring-3 focus-visible:ring-signal/15 focus-visible:outline-none data-[state=open]:border-signal/70"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{triggerText(main, bare, NO_REPO_NAME)}</span>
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
          <LabelFilterBar labels={labels} hasUnlabelled={hasUnlabelled} activeFilter={activeFilter} onPick={pickFilter} />
        )}
        <ul className="scroll-quiet max-h-72 overflow-auto p-1" role="listbox" aria-label="Repositories">
          <NoRepoOption on={bare} onPick={pickNoRepo} />
          {shown.length > 0 && <li aria-hidden className="mx-2 my-1 border-t border-rule" />}
          {shown.map((repo) => (
            <RepoOption key={repo.id} repo={repo} on={repo.id === main?.id} colorOf={colorOf} onPick={pick} />
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
