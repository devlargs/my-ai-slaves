import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { type AttachmentsState, sameFiles, useAttachments } from "@/components/attachments";
import { api, attempt } from "@/lib/api";

export interface RepoPromptRowModel {
  name: string;
  setName: Dispatch<SetStateAction<string>>;
  body: string;
  setBody: Dispatch<SetStateAction<string>>;
  busy: boolean;
  fullscreen: boolean;
  setFullscreen: Dispatch<SetStateAction<boolean>>;
  files: AttachmentsState;
  dirty: boolean;
  canSave: boolean;
  save: () => Promise<void>;
  setDefault: (value: boolean) => Promise<void>;
  remove: () => Promise<void>;
}

/** One saved repo prompt: its edits, saving them, its Default switch and deleting it. */
export function useRepoPromptRow(
  repoId: string,
  prompt: RepoPrompt,
  onSaved: (p: RepoPrompt) => void,
  onDeleted: () => void,
): RepoPromptRowModel {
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
    const saved = await attempt(
      api.updateRepoPrompt(repoId, prompt.id, { name: name.trim(), body, attachmentIds: files.ids }),
    );
    setBusy(false);
    if (saved) onSaved(saved);
  };

  const setDefault = async (value: boolean) => {
    onSaved({ ...prompt, default: value });
    const saved = await attempt(api.updateRepoPrompt(repoId, prompt.id, { default: value }));
    onSaved(saved ?? prompt);
  };

  const remove = async () => {
    if (await attempt(api.deleteRepoPrompt(repoId, prompt.id))) onDeleted();
  };

  return { name, setName, body, setBody, busy, fullscreen, setFullscreen, files, dirty, canSave, save, setDefault, remove };
}
