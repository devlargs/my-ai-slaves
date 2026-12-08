import { skillRefs, type TaskMode } from "@my-ai-slaves/shared";
import { type RefObject, useEffect, useRef, useState } from "react";
import { type AttachmentsState, useAttachments } from "@/components/attachments";
import { type BoundPrompts, type PromptSource, useBoundPrompts, usePromptLibrary } from "@/components/prompt-picker";
import { useRepoSkills, useSkillRefs } from "@/components/skill-picker";
import { api, attempt } from "@/lib/api";
import { storageGet } from "@/lib/utils";
import { draftKey, forgetDraft, readMessage, replyDraft, unsendableReason } from "./drafts";
import { replyModeDefault } from "./modes";

export interface ReplyBoxState {
  input: RefObject<HTMLTextAreaElement | null>;
  mode: TaskMode;
  setMode: (mode: TaskMode) => void;
  setHasText: (hasText: boolean) => void;
  blocked: string | null;
  setBlocked: (reason: string | null) => void;
  files: AttachmentsState;
  library: PromptSource;
  bound: BoundPrompts;
  repoSkills: ReturnType<typeof useRepoSkills>;
  skillUse: ReturnType<typeof useSkillRefs>;
  canSend: boolean;
  send: () => Promise<void>;
}

/** The reply box's state: its text (kept as a draft), files, prompts, skills and mode, and sending it. */
export function useReplyBox(taskId: string, repo: string, taskMode: TaskMode, onSent?: () => void): ReplyBoxState {
  const input = useRef<HTMLTextAreaElement>(null);
  // The mode for this reply's run (and the task's from then on): a plan is approved in Auto.
  const [mode, setMode] = useState<TaskMode>(() => replyModeDefault(taskMode));
  useEffect(() => setMode(replyModeDefault(taskMode)), [taskMode]);
  const [hasText, setHasText] = useState(() => Boolean(storageGet(draftKey(replyDraft(taskId)))?.trim()));
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const files = useAttachments([], draftKey(replyDraft(taskId)));
  const library = usePromptLibrary();
  const bound = useBoundPrompts();
  const repoSkills = useRepoSkills(repo);
  const skillUse = useSkillRefs(repoSkills.skills, input);
  const canSend = (hasText || files.files.length > 0) && !busy && !files.uploading && !files.failed;
  const send = async () => {
    const message = readMessage(input, replyDraft(taskId));
    if (!canSend || (!message.trim() && files.ids.length === 0)) return;
    const reason = unsendableReason(input, replyDraft(taskId));
    setBlocked(reason);
    if (reason) return;
    setBusy(true);
    const ok = await attempt(api.replyTask(taskId, message, files.ids, bound.ids, mode, skillRefs(message, repoSkills.skills.map((s) => s.name))));
    setBusy(false);
    if (ok !== undefined) {
      if (input.current) input.current.value = "";
      forgetDraft(replyDraft(taskId));
      setHasText(false);
      skillUse.track("");
      files.clear();
      bound.setIds([]);
      onSent?.();
    }
  };
  return { input, mode, setMode, setHasText, blocked, setBlocked, files, library, bound, repoSkills, skillUse, canSend, send };
}
