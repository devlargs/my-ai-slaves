import type { SavedPromptView } from "@my-ai-slaves/shared";
import { ChevronRightIcon, Trash2Icon } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { api, attempt } from "@/lib/api";
import { cn } from "@/lib/utils";
import { PromptEditor } from "@/pages/prompts/components/prompt-editor";
import { usePromptEditor } from "@/pages/prompts/components/use-prompt-editor";
import { filesLabel, firstLine } from "@/pages/prompts/prompts.utils";

interface PromptRowsProps {
  prompt: SavedPromptView;
  expanded: boolean;
  onToggle: () => void;
  onSaved: (p: SavedPromptView) => void;
  onDeleted: () => void;
}

/** A saved prompt's two table rows: its summary (a click opens it) and, when open, its edit form. */
export function PromptRows({ prompt, expanded, onToggle, onSaved, onDeleted }: PromptRowsProps) {
  const editor = usePromptEditor(prompt, onSaved);

  return (
    <>
      <tr className="border-t border-rule first:border-t-0">
        <td className="px-2 py-1.5" colSpan={2}>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
          >
            <ChevronRightIcon
              className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-90")}
            />
            <span className="flex w-[calc(38%-1rem)] min-w-0 shrink-0 items-center gap-2 max-sm:flex-1">
              <span className="truncate font-medium">{prompt.name}</span>
              {editor.dirty && <Badge variant="warning">unsaved</Badge>}
            </span>
            <span className="min-w-0 flex-1 truncate pl-3 text-xs text-muted-foreground max-sm:hidden">
              {firstLine(prompt.body)}
            </span>
            {prompt.attachments.length > 0 && (
              <span className="num shrink-0 text-[11px] text-muted-foreground">{filesLabel(prompt.attachments.length)}</span>
            )}
          </button>
        </td>
        <td className="px-2 py-1.5 text-right">
          <ConfirmButton
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
            aria-label={`Delete ${prompt.name}`}
            title={`Delete “${prompt.name}”?`}
            description="It disappears from the library. Tasks already queued with it won't send it; their history says so."
            confirmLabel="Delete prompt"
            onConfirm={async () => {
              if (await attempt(api.deletePrompt(prompt.id))) onDeleted();
            }}
          >
            <Trash2Icon />
          </ConfirmButton>
        </td>
      </tr>
      <tr hidden={!expanded} className="border-t border-rule">
        <td colSpan={3} className="px-4 py-4">
          <PromptEditor prompt={prompt} editor={editor} />
        </td>
      </tr>
    </>
  );
}
