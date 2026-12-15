import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import type { ReactElement, ReactNode } from "react";
import { RepoPromptRowEditor } from "@/components/repo-prompts/components/repo-prompt-row-editor";
import { RepoPromptRowHeader } from "@/components/repo-prompts/components/repo-prompt-row-header";
import { useRepoPromptRow } from "@/components/repo-prompts/use-repo-prompt-row";

export interface RepoPromptRowProps {
  repoId: string;
  prompt: RepoPrompt;
  handle: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  onSaved: (p: RepoPrompt) => void;
  onDeleted: () => void;
  /** Read and open only: no Default switch, Delete, editing or Save. */
  readOnly?: boolean;
}

/** One repo prompt: its row, and its editor when opened. */
export function RepoPromptRow({ repoId, prompt, handle, expanded, onToggle, onSaved, onDeleted, readOnly = false }: RepoPromptRowProps): ReactElement {
  const row = useRepoPromptRow(repoId, prompt, onSaved, onDeleted);
  return (
    <div className="rounded-lg border border-rule bg-surface">
      <RepoPromptRowHeader
        prompt={prompt}
        handle={handle}
        expanded={expanded}
        dirty={row.dirty}
        onToggle={onToggle}
        onDefault={(v) => void row.setDefault(v)}
        onDelete={row.remove}
        readOnly={readOnly}
      />
      <RepoPromptRowEditor repoId={repoId} prompt={prompt} expanded={expanded} row={row} readOnly={readOnly} />
    </div>
  );
}
