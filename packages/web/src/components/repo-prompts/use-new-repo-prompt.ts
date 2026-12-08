import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useState } from "react";
import { type AttachmentsState, useAttachments } from "@/components/attachments";
import { api, attempt } from "@/lib/api";

export interface NewRepoPromptModel {
  name: string;
  setName: Dispatch<SetStateAction<string>>;
  body: string;
  setBody: Dispatch<SetStateAction<string>>;
  isDefault: boolean;
  setIsDefault: Dispatch<SetStateAction<boolean>>;
  fullscreen: boolean;
  setFullscreen: Dispatch<SetStateAction<boolean>>;
  files: AttachmentsState;
  canAdd: boolean;
  add: () => Promise<void>;
}

/** The new repo prompt form. The first prompt is usually the repo's general rules: it starts as a default. */
export function useNewRepoPrompt(repoId: string, first: boolean, onCreated: (p: RepoPrompt) => void): NewRepoPromptModel {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  // The first prompt is usually the repo's general rules: send it unless you untick it.
  const [isDefault, setIsDefault] = useState(first);
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const files = useAttachments();
  const canAdd = name.trim() !== "" && !busy && !files.uploading && !files.failed;

  const add = async () => {
    if (!canAdd) return;
    setBusy(true);
    const created = await attempt(
      api.createRepoPrompt(repoId, { name: name.trim(), body, default: isDefault, attachmentIds: files.ids }),
    );
    setBusy(false);
    if (created) onCreated(created);
  };

  return { name, setName, body, setBody, isDefault, setIsDefault, fullscreen, setFullscreen, files, canAdd, add };
}
