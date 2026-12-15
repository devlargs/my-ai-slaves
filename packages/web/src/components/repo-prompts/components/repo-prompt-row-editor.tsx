import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import { SaveIcon } from "lucide-react";
import type { ReactElement } from "react";
import { AttachmentTray, DropZone, MissingFilesNote, PromptFiles } from "@/components/attachments";
import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { isSaveShortcut } from "@/components/repo-prompts/repo-prompts.utils";
import type { RepoPromptRowModel } from "@/components/repo-prompts/use-repo-prompt-row";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";

export interface RepoPromptRowEditorProps {
  repoId: string;
  prompt: RepoPrompt;
  expanded: boolean;
  row: RepoPromptRowModel;
  /** Read-only: the text (selectable) and files, nothing to edit or save. */
  readOnly?: boolean;
}

/** An opened repo prompt: its name, text, files, the fullscreen editor and Save. */
export function RepoPromptRowEditor({ repoId, prompt, expanded, row, readOnly = false }: RepoPromptRowEditorProps): ReactElement {
  const { name, setName, body, setBody, busy, fullscreen, setFullscreen, files, dirty, canSave, save } = row;
  if (readOnly) {
    return (
      <div hidden={!expanded} className="flex flex-col gap-2.5 border-t border-rule p-3">
        <Textarea aria-label={`${prompt.name} text`} value={prompt.body} readOnly className="min-h-36 font-mono text-xs" />
        {files.files.length > 0 && <AttachmentTray attachments={files} readOnly />}
        <MissingFilesNote prompt={prompt} />
        <span className="font-mono text-[11px] text-muted-foreground">id: {prompt.id}</span>
      </div>
    );
  }
  return (
    <div hidden={!expanded} className="flex flex-col gap-2.5 border-t border-rule p-3">
      <Input aria-label="Prompt name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      <DropZone attachments={files}>
        <Textarea
          aria-label={`${prompt.name} text`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onPaste={files.onPaste}
          onKeyDown={(e) => {
            if (isSaveShortcut(e)) {
              e.preventDefault();
              void save();
            }
          }}
          className="min-h-36 font-mono text-xs"
        />
        <span className="absolute top-1.5 right-1.5">
          <FullscreenButton onClick={() => setFullscreen(true)} />
        </span>
      </DropZone>
      <PromptFiles attachments={files} />
      <MissingFilesNote prompt={prompt} />
      <FullscreenEditor
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={`Repo prompt: ${prompt.name}`}
        note={`Stored in .data/knowledge/${repoId}.json as "${prompt.id}"`}
        value={body}
        onChange={setBody}
        dirty={dirty}
        saving={busy}
        onSave={() => void save()}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-muted-foreground">id: {prompt.id}</span>
        <Button size="sm" disabled={!canSave} onClick={() => void save()}>
          <SaveIcon /> Save
        </Button>
      </div>
    </div>
  );
}
