import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import { PlusIcon } from "lucide-react";
import type { ReactElement } from "react";
import { DropZone, PromptFiles } from "@/components/attachments";
import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { useNewRepoPrompt } from "@/components/repo-prompts/use-new-repo-prompt";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export interface NewRepoPromptProps {
  repoId: string;
  first: boolean;
  onCancel: () => void;
  onCreated: (p: RepoPrompt) => void;
}

/** The form that adds a repo prompt. */
export function NewRepoPrompt({ repoId, first, onCancel, onCreated }: NewRepoPromptProps): ReactElement {
  const { name, setName, body, setBody, isDefault, setIsDefault, fullscreen, setFullscreen, files, canAdd, add } =
    useNewRepoPrompt(repoId, first, onCreated);

  return (
    <form
      className="flex flex-col gap-2.5 rounded-lg border border-rule-strong bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <Input
        aria-label="Prompt name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name, e.g. Frontend conventions"
        maxLength={120}
        autoFocus
      />
      <DropZone attachments={files}>
        <Textarea
          aria-label="Prompt text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onPaste={files.onPaste}
          placeholder="Exactly what should be sent when this prompt is ticked."
          className="min-h-28 font-mono text-xs"
        />
        <span className="absolute top-1.5 right-1.5">
          <FullscreenButton onClick={() => setFullscreen(true)} />
        </span>
      </DropZone>
      <PromptFiles attachments={files} />
      <FullscreenEditor
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={name.trim() ? `New repo prompt: ${name.trim()}` : "New repo prompt"}
        value={body}
        onChange={setBody}
        placeholder="Exactly what should be sent when this prompt is ticked."
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2 select-none">
          <Switch checked={isDefault} onCheckedChange={setIsDefault} />
          Default (pre-ticked on new tasks)
        </label>
        <span className="ml-auto flex gap-1.5">
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!canAdd}>
            <PlusIcon /> Add
          </Button>
        </span>
      </div>
    </form>
  );
}
