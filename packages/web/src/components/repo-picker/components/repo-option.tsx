import type { LabelColor, RepoView } from "@my-ai-slaves/shared";
import { CheckIcon } from "lucide-react";
import type { ReactElement } from "react";
import { labelColorAttr } from "@/components/label-badge";
import { OptionMark } from "@/components/repo-picker/components/option-mark";
import { whereText } from "@/components/repo-picker/repo-picker.utils";
import { thisMachine } from "@/lib/machine";

export interface RepoOptionProps {
  repo: RepoView;
  on: boolean;
  colorOf: (label: string) => LabelColor;
  onPick: (repo: RepoView) => void;
}

/** One repo in the list: its name, machine, labels and whether it can run here. */
export function RepoOption({ repo, on, colorOf, onPick }: RepoOptionProps): ReactElement {
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={on}
        onClick={() => onPick(repo)}
        title={repo.host ? `${repo.path} ${whereText(repo, thisMachine)}` : repo.path}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-md py-1.5 pr-2 pl-2 text-left transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
      >
        <OptionMark on={on}>{on && <CheckIcon className="size-3" />}</OptionMark>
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
          {repo.availability.state === "unreachable" && <span className="text-warning-ink"> (unreachable)</span>}
          {repo.availability.state === "path-missing" && <span className="text-warning-ink"> (path not set here)</span>}
        </span>
      </button>
    </li>
  );
}
