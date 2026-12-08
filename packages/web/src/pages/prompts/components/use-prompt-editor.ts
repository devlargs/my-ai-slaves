import type { SavedPromptView } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { type AttachmentsState, sameFiles, useAttachments } from "@/components/attachments";
import { api, attempt } from "@/lib/api";

export interface PromptEditorModel {
  name: string;
  setName: (name: string) => void;
  body: string;
  setBody: (body: string) => void;
  busy: boolean;
  fullscreen: boolean;
  setFullscreen: (open: boolean) => void;
  files: AttachmentsState;
  dirty: boolean;
  canSave: boolean;
  save: () => Promise<void>;
}

/** A saved prompt's edit form: its fields follow the saved copy, and Save sends the changes. */
export function usePromptEditor(prompt: SavedPromptView, onSaved: (p: SavedPromptView) => void): PromptEditorModel {
  const [name, setName] = useState(prompt.name);
  const [body, setBody] = useState(prompt.body);
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const files = useAttachments(prompt.attachments);
  const { reset } = files;
  useEffect(() => {
    setName(prompt.name);
    setBody(prompt.body);
  }, [prompt.name, prompt.body]);
  const savedFiles = prompt.attachments.map((a) => a.id).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the saved files change
  useEffect(() => reset(prompt.attachments), [savedFiles, reset]);
  const dirty = name.trim() !== prompt.name || body !== prompt.body || !sameFiles(files, prompt.attachments);
  const canSave = dirty && Boolean(name.trim()) && !busy && !files.uploading && !files.failed;

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const saved = await attempt(api.updatePrompt(prompt.id, { name: name.trim(), body, attachmentIds: files.ids }));
    setBusy(false);
    if (saved) onSaved(saved);
  };

  return { name, setName, body, setBody, busy, fullscreen, setFullscreen, files, dirty, canSave, save };
}
