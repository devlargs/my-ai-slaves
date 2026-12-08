import { NO_REPO_NAME } from "@my-ai-slaves/shared";
import { CheckIcon, MessageCircleQuestionIcon } from "lucide-react";
import type { ReactElement } from "react";
import { OptionMark } from "@/components/repo-picker/components/option-mark";

export interface NoRepoOptionProps {
  on: boolean;
  onPick: () => void;
}

/** The first option: a question that needs no repository. */
export function NoRepoOption({ on, onPick }: NoRepoOptionProps): ReactElement {
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={on}
        onClick={onPick}
        title="Ask a question that needs no repository: it runs read-only in an empty folder, on the subscription you pick"
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-md py-1.5 pr-2 pl-2 text-left transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
      >
        <OptionMark on={on}>
          {on ? <CheckIcon className="size-3" /> : <MessageCircleQuestionIcon className="size-3 text-muted-foreground" />}
        </OptionMark>
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
          {NO_REPO_NAME}
          <span className="text-[11px] text-muted-foreground"> · Ask only</span>
        </span>
      </button>
    </li>
  );
}
