import type { SavedPromptView } from "@my-ai-slaves/shared";
import { useState } from "react";
import { type AttachmentsState, useAttachments } from "@/components/attachments";
import { api, attempt } from "@/lib/api";

export interface NewPromptModel {
  name: string;
  setName: (name: string) => void;
  body: string;
  setBody: (body: string) => void;
  fullscreen: boolean;
  setFullscreen: (open: boolean) => void;
  files: AttachmentsState;
  canAdd: boolean;
  add: () => Promise<void>;
}

/** The New prompt form: its fields, its files, and Add (which clears the form when it worked). */
export function useNewPrompt(onCreated: (p: SavedPromptView) => void): NewPromptModel {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const files = useAttachments();
  const canAdd = name.trim() !== "" && !busy && !files.uploading && !files.failed;

  const add = async () => {
    if (!canAdd) return;
    setBusy(true);
    const created = await attempt(api.createPrompt({ name: name.trim(), body, attachmentIds: files.ids }));
    setBusy(false);
    if (created) {
      setName("");
      setBody("");
      files.clear();
      onCreated(created);
    }
  };

  return { name, setName, body, setBody, fullscreen, setFullscreen, files, canAdd, add };
}
