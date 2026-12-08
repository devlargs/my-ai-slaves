import type { SavedPromptView } from "@my-ai-slaves/shared";
import { SaveIcon } from "lucide-react";
import { DropZone, MissingFilesNote, PromptFiles } from "@/components/attachments";
import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import type { PromptEditorModel } from "@/pages/prompts/components/use-prompt-editor";
import { isModShortcut } from "@/pages/prompts/prompts.utils";

interface PromptEditorProps {
  prompt: SavedPromptView;
  editor: PromptEditorModel;
}

/** An open prompt row: its name, body and files to edit, and Save. */
export function PromptEditor({ prompt, editor }: PromptEditorProps) {
  const { name, setName, body, setBody, busy, fullscreen, setFullscreen, files, dirty, canSave, save } = editor;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`prompt-name-${prompt.id}`}>Name</Label>
        <Input id={`prompt-name-${prompt.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Label htmlFor={`prompt-body-${prompt.id}`}>Prompt</Label>
          <span className="ml-auto">
            <FullscreenButton onClick={() => setFullscreen(true)} />
          </span>
        </div>
        <DropZone attachments={files}>
          <Textarea
            id={`prompt-body-${prompt.id}`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onPaste={files.onPaste}
            onKeyDown={(e) => {
              if (isModShortcut(e, "s")) {
                e.preventDefault();
                void save();
              }
            }}
            className="min-h-36 font-mono text-xs"
          />
        </DropZone>
        <PromptFiles attachments={files} />
        <MissingFilesNote prompt={prompt} />
      </div>
      <FullscreenEditor
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={`Prompt: ${prompt.name}`}
        note={`Stored in .data/prompts.json as "${prompt.id}"`}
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
