import { promptHasContent, type RepoView, skillRefs, type TaskEffort, type TaskView } from "@my-ai-slaves/shared";
import { type RefObject, useMemo, useRef, useState } from "react";
import { type AttachmentsState, useAttachments } from "@/components/attachments";
import {
  type BoundPrompts,
  librarySection,
  type PromptSection,
  type PromptSource,
  repoSection,
  useBoundPrompts,
  usePromptLibrary,
  useRepoPromptSets,
} from "@/components/prompt-picker";
import { useRepoSkills, useSkillRefs } from "@/components/skill-picker";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { clearPastes } from "@/lib/pasted-text";
import { storageGet, storageRemove, storageSet } from "@/lib/utils";
import { CHAIN, COMPOSER_DRAFT, DEFAULT_PICK, draftKey, readMessage, unsendableReason } from "../drafts";
import { emptyComposer, extraPromptIds, usableRepos } from "./composer.utils";
import { type ComposerPicks, useComposerPicks } from "./use-composer-picks";
import { useLoadDraft } from "./use-load-draft";

export interface ComposerState extends ComposerPicks {
  allRepos: RepoView[] | undefined;
  repos: RepoView[] | undefined;
  input: RefObject<HTMLTextAreaElement | null>;
  setHasText: (hasText: boolean) => void;
  previewText: string;
  setPreviewText: (text: string) => void;
  preview: boolean;
  setPreview: (on: boolean) => void;
  blocked: string | null;
  setBlocked: (reason: string | null) => void;
  files: AttachmentsState;
  library: PromptSource;
  bound: BoundPrompts;
  repoSkills: ReturnType<typeof useRepoSkills>;
  skillUse: ReturnType<typeof useSkillRefs>;
  repoSets: ReturnType<typeof useRepoPromptSets>;
  sections: PromptSection[];
  extraRepoPromptIds: Record<string, string[]>;
  currentRepo: RepoView | undefined;
  /** A ticked repo that can't be reached right now. */
  downRepo: RepoView | undefined;
  chainEmpty: boolean | undefined;
  canSend: boolean;
  submit: (asDraft?: boolean) => Promise<void>;
  closeDraft: () => void;
}

/** The composer: what is being written, with what, and queueing it (or saving it as a draft). */
export function useComposer(editingDraft: TaskView | null, onEditingDraftChange: (id: string | null) => void): ComposerState {
  const { data: allRepos } = useApi<RepoView[]>(() => api.getRepos(), [], "repos");
  const repos = useMemo(() => usableRepos(allRepos), [allRepos]);
  const picks = useComposerPicks(repos);
  const { repo, extras, bare, account, model, effort, mode, cursorOnly } = picks;
  const input = useRef<HTMLTextAreaElement>(null);
  const [hasText, setHasText] = useState(() => Boolean(storageGet(draftKey(COMPOSER_DRAFT))?.trim()));
  const [previewText, setPreviewText] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const files = useAttachments([], draftKey(COMPOSER_DRAFT));
  const library = usePromptLibrary();
  const bound = useBoundPrompts();
  // The main repo's own Claude Code skills / commands, and the ones the message invokes (`/<name>`).
  const repoSkills = useRepoSkills(repo);
  const skillUse = useSkillRefs(repoSkills.skills, input);
  // Each ticked repo's prompts (main first); a repo's defaults come pre-ticked when it's added.
  const taskRepos = repo && !bare ? [repo, ...extras] : [];
  const repoSets = useRepoPromptSets(taskRepos);
  const sections = [...taskRepos.map((r) => repoSection(r, repoSets.source(r), repoSets.bound(r))), librarySection(library, bound)];
  const extraRepoPromptIds = extraPromptIds(extras, repoSets.tickedFor);

  const currentRepo = repos?.find((r) => r.id === repo);
  const downRepo = repos?.find((r) => (r.id === repo || extras.includes(r.id)) && r.availability.state === "unreachable");
  const chainEmpty = currentRepo && currentRepo.accountChain.length === 0 && account === CHAIN;
  // A pasted image (or any attached file), or a bound saved prompt, on its own is a valid task.
  // A bound prompt that is blank sends nothing, so it doesn't count.
  const boundContent = library.prompts.some((p) => bound.ids.includes(p.id) && promptHasContent(p));
  const hasContent = hasText || files.files.length > 0 || boundContent;
  const canSend = Boolean(repo && hasContent) && !picks.needsAccount && !busy && !files.uploading && !files.failed;

  const setMessage = (text: string) => {
    if (input.current) input.current.value = text;
    clearPastes(draftKey(COMPOSER_DRAFT));
    if (text) storageSet(draftKey(COMPOSER_DRAFT), text);
    else storageRemove(draftKey(COMPOSER_DRAFT));
    setHasText(text.trim().length > 0);
    setBlocked(null);
    setPreviewText(text);
    skillUse.track(text);
  };

  useLoadDraft({ editingDraft, picks, setMessage, files, bound, repoSets, input });

  const empty = () => emptyComposer({ setMessage, files, bound, repoSets, setMode: picks.setMode });
  /** Stop editing the loaded draft: it stays in the queue as saved, and unsaved edits go with the composer's content. */
  const closeDraft = () => {
    onEditingDraftChange(null);
    empty();
  };

  const submit = async (asDraft = false) => {
    const message = readMessage(input, COMPOSER_DRAFT);
    if (!repo || !canSend || (!message.trim() && files.ids.length === 0 && !boundContent)) return;
    const reason = unsendableReason(input, COMPOSER_DRAFT);
    setBlocked(reason);
    if (reason) return;
    setBusy(true);
    const task = await attempt(
      api.createTask({
        repo,
        message,
        accountOverride: account === CHAIN ? null : account,
        model: cursorOnly || model === DEFAULT_PICK ? null : model,
        effort: cursorOnly || effort === DEFAULT_PICK ? null : (effort as TaskEffort),
        mode: bare ? "ask" : mode,
        skills: skillRefs(message, repoSkills.skills.map((s) => s.name)),
        attachmentIds: files.ids,
        promptIds: bound.ids,
        repoPromptIds: bare ? undefined : repoSets.tickedFor(repo),
        extraRepos: bare ? [] : extras,
        extraRepoPromptIds: bare ? {} : extraRepoPromptIds,
        draft: asDraft,
        replacesDraft: editingDraft?.id,
      }),
    );
    setBusy(false);
    if (task) {
      onEditingDraftChange(null);
      empty();
      // A custom model or effort is for this task only: the next one starts on the defaults.
      picks.pickModel(DEFAULT_PICK);
      picks.pickEffort(DEFAULT_PICK);
    }
  };

  return {
    ...picks,
    allRepos,
    repos,
    input,
    setHasText,
    previewText,
    setPreviewText,
    preview,
    setPreview,
    blocked,
    setBlocked,
    files,
    library,
    bound,
    repoSkills,
    skillUse,
    repoSets,
    sections,
    extraRepoPromptIds,
    currentRepo,
    downRepo,
    chainEmpty,
    canSend,
    submit,
    closeDraft,
  };
}
