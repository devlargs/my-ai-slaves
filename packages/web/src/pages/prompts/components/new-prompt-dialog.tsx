import type { SavedPromptView } from "@my-ai-slaves/shared";
import { PlusIcon } from "lucide-react";
import { DropZone, PromptFiles } from "@/components/attachments";
import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { useNewPrompt } from "@/pages/prompts/components/use-new-prompt";
import { NEW_PROMPT_PLACEHOLDER } from "@/pages/prompts/prompts.types";
import { isModShortcut } from "@/pages/prompts/prompts.utils";

interface NewPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (p: SavedPromptView) => void;
}

export function NewPromptDialog({ open, onOpenChange, onCreated }: NewPromptDialogProps) {
  const { name, setName, body, setBody, fullscreen, setFullscreen, files, canAdd, add } = useNewPrompt(onCreated);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>New prompt</DialogTitle>
        <DialogDescription className="text-[13px]">
          Sent exactly as written whenever you bind it to a task or reply.
        </DialogDescription>
        <form
          className="flex min-h-0 flex-col gap-3 overflow-y-auto"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-prompt-name">Name</Label>
            <Input
              id="new-prompt-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Analyze Jira ticket"
              maxLength={120}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Label htmlFor="new-prompt-body">Prompt</Label>
              <span className="ml-auto">
                <FullscreenButton onClick={() => setFullscreen(true)} />
              </span>
            </div>
            <DropZone attachments={files}>
              <Textarea
                id="new-prompt-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onPaste={files.onPaste}
                onKeyDown={(e) => {
                  if (isModShortcut(e, "Enter")) {
                    e.preventDefault();
                    void add();
                  }
                }}
                placeholder={NEW_PROMPT_PLACEHOLDER}
                className="min-h-40 font-mono text-xs"
              />
            </DropZone>
            <PromptFiles attachments={files} />
          </div>
          <FullscreenEditor
            open={fullscreen}
            onOpenChange={setFullscreen}
            title={name.trim() ? `New prompt: ${name.trim()}` : "New prompt"}
            value={body}
            onChange={setBody}
            placeholder={NEW_PROMPT_PLACEHOLDER}
          />
          <DialogFooter className="flex-wrap">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="signal" disabled={!canAdd}>
              <PlusIcon /> Add prompt
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
