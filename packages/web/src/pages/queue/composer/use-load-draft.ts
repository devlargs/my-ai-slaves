import type { TaskView } from "@my-ai-slaves/shared";
import { type RefObject, useEffect, useRef } from "react";
import type { AttachmentsState } from "@/components/attachments";
import type { BoundPrompts, useRepoPromptSets } from "@/components/prompt-picker";
import { storageGet } from "@/lib/utils";
import { CHAIN, DEFAULT_PICK, EDITING_DRAFT_KEY } from "../drafts";
import type { ComposerPicks } from "./use-composer-picks";

type LoadDraftOptions = {
  editingDraft: TaskView | null;
  picks: ComposerPicks;
  setMessage: (text: string) => void;
  files: AttachmentsState;
  bound: BoundPrompts;
  repoSets: ReturnType<typeof useRepoPromptSets>;
  input: RefObject<HTMLTextAreaElement | null>;
};

/**
 * A draft clicked in the queue: put its message, repos, account, prompts and files back in the composer.
 * Coming back to a draft that was loaded before (another page, a restart): its text, files and repos are still
 * in the composer (unsaved edits included), so only the picks the composer doesn't keep are put back.
 */
export function useLoadDraft({ editingDraft, picks, setMessage, files, bound, repoSets, input }: LoadDraftOptions): void {
  const loadedDraft = useRef<string | null>(storageGet(EDITING_DRAFT_KEY));
  const resumingDraft = useRef(loadedDraft.current !== null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once per draft opened
  useEffect(() => {
    if (!editingDraft) {
      // Still linked (the queue hasn't loaded yet): keep it, so it resumes rather than reloads.
      if (storageGet(EDITING_DRAFT_KEY) === null) {
        loadedDraft.current = null;
        resumingDraft.current = false;
      }
      return;
    }
    const t = editingDraft;
    const resume = loadedDraft.current === t.id;
    if (resume && !resumingDraft.current) return;
    resumingDraft.current = false;
    loadedDraft.current = t.id;
    if (!resume) {
      picks.selectRepos({ main: t.repo, extras: t.extraRepos.map((x) => x.repo) });
      setMessage(t.message);
      files.reset(t.attachments);
    }
    picks.setAccount(t.accountOverride && picks.accounts.some((a) => a.id === t.accountOverride) ? t.accountOverride : CHAIN);
    picks.setModel(t.model ?? DEFAULT_PICK);
    picks.setEffort(t.effort ?? DEFAULT_PICK);
    picks.setMode(t.mode);
    bound.setIds(t.promptIds);
    repoSets.preset({
      ...(t.repoPromptIds ? { [t.repo]: t.repoPromptIds } : {}),
      ...Object.fromEntries(t.extraRepos.map((x) => [x.repo, x.promptIds])),
    });
    if (!resume) input.current?.focus();
  }, [editingDraft?.id]);
}
