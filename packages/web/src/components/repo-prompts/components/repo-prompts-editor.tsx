import { FolderGit2Icon, PlusIcon } from "lucide-react";
import type { ReactElement } from "react";
import { NewRepoPrompt } from "@/components/repo-prompts/components/new-repo-prompt";
import { RepoPromptRow } from "@/components/repo-prompts/components/repo-prompt-row";
import { useRepoPromptsEditor } from "@/components/repo-prompts/use-repo-prompts-editor";
import { SortableList } from "@/components/sortable-list";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";

export interface RepoPromptsEditorProps {
  repoId: string;
  /** The repo is unreachable: prompts can be opened and read, not changed. */
  readOnly?: boolean;
}

/** No row can be dragged (read-only). */
const NONE = new Set<string>();

/**
 * A repo's prompts. When you queue a task you tick which ones it sends; "default" ones come
 * pre-ticked. Sent as written, in this order, after the global base prompt.
 */
export function RepoPromptsEditor({ repoId, readOnly = false }: RepoPromptsEditorProps): ReactElement {
  const { prompts, adding, setAdding, expanded, toggle, replace, reorder, reload, created } = useRepoPromptsEditor(repoId);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center gap-2">
        <Label>Repo prompts</Label>
        {prompts && prompts.length > 0 && <span className="num text-[11px] text-muted-foreground">{prompts.length}</span>}
        {!adding && !readOnly && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setAdding(true)}>
            <PlusIcon /> Add prompt
          </Button>
        )}
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        Tick which ones to send when you queue a task. <span className="font-medium text-ink-2">Default</span> ones come
        pre-ticked. Sent in this order, after the global base prompt.
      </p>

      {adding && !readOnly && (
        <NewRepoPrompt repoId={repoId} first={prompts?.length === 0} onCancel={() => setAdding(false)} onCreated={created} />
      )}

      {prompts?.length === 0 && readOnly && (
        <span className="text-[13px] text-muted-foreground">No prompts yet.</span>
      )}

      {prompts?.length === 0 && !adding && !readOnly && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex cursor-pointer flex-col items-start gap-1.5 rounded-lg border border-dashed border-rule-strong p-4 text-left transition-colors hover:border-ink/30 hover:bg-paper-2/60"
        >
          <FolderGit2Icon className="size-4 text-muted-foreground" />
          <span className="text-[13px] text-muted-foreground">
            No prompts yet. Add one per kind of work, e.g. &ldquo;Frontend conventions&rdquo; or &ldquo;API rules&rdquo;.
          </span>
        </button>
      )}

      {prompts && prompts.length > 0 && (
        <SortableList
          items={prompts}
          getId={(p) => p.id}
          onReorder={(ids) => void reorder(ids)}
          sortableIds={readOnly ? NONE : undefined}
          className="gap-1.5"
          renderItem={(p, handle) => (
            <RepoPromptRow
              repoId={repoId}
              prompt={p}
              handle={handle}
              expanded={expanded.has(p.id)}
              onToggle={() => toggle(p.id)}
              onSaved={replace}
              onDeleted={() => void reload()}
              readOnly={readOnly}
            />
          )}
        />
      )}

      <span className="text-[11px] text-muted-foreground">Stored in .data/knowledge/{repoId}.json</span>
    </div>
  );
}
