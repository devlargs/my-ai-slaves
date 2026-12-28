import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import { ChevronRightIcon, Trash2Icon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { firstLine } from "@/components/prompt-picker/prompt-picker.utils";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export interface RepoPromptRowHeaderProps {
  prompt: RepoPrompt;
  handle: ReactNode;
  expanded: boolean;
  dirty: boolean;
  onToggle: () => void;
  onDefault: (value: boolean) => void;
  onDelete: () => Promise<void>;
  /** Read-only: a "Default" mark instead of the switch, and no Delete. */
  readOnly?: boolean;
}

/** A repo prompt's row: drag handle, name (and first line while closed), Default switch, Delete. */
export function RepoPromptRowHeader({ prompt, handle, expanded, dirty, onToggle, onDefault, onDelete, readOnly = false }: RepoPromptRowHeaderProps): ReactElement {
  return (
    <div className="flex min-w-0 items-center gap-1 py-1 pr-1.5 pl-1">
      {handle}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md py-1 text-left focus-visible:outline-2 focus-visible:outline-(--color-focus)"
      >
        <ChevronRightIcon
          className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-90")}
        />
        <span className="min-w-0 truncate text-[13px] font-medium text-ink sm:shrink-0" title={prompt.name}>{prompt.name}</span>
        {dirty && <Badge variant="warning">unsaved</Badge>}
        {!expanded && <span className="min-w-0 truncate text-[11px] text-muted-foreground max-sm:hidden">{firstLine(prompt.body)}</span>}
        {!expanded && prompt.attachments.length > 0 && (
          <span className="num shrink-0 text-[11px] text-muted-foreground">
            · {prompt.attachments.length} file{prompt.attachments.length === 1 ? "" : "s"}
          </span>
        )}
      </button>
      {readOnly ? (
        prompt.default && (
          <span
            className="shrink-0 px-1 text-[11px] text-muted-foreground"
            title="Default prompts come pre-ticked when you queue a task on this repo"
          >
            Default
          </span>
        )
      ) : (
        <>
          <label
            className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-[11px] text-muted-foreground select-none"
            title="Default prompts come pre-ticked when you queue a task on this repo"
          >
            <Switch checked={prompt.default} onCheckedChange={onDefault} aria-label={`${prompt.name}: default`} />
            Default
          </label>
          <ConfirmButton
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
            aria-label={`Delete ${prompt.name}`}
            title={`Delete “${prompt.name}”?`}
            description="It disappears from this repo's prompts. Tasks already queued with it won't send it; their history says so."
            confirmLabel="Delete prompt"
            onConfirm={onDelete}
          >
            <Trash2Icon />
          </ConfirmButton>
        </>
      )}
    </div>
  );
}
