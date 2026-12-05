import type { TaskView } from "@my-ai-slaves/shared";
import { clearDraftFiles } from "@/lib/draft-files";
import { clearPastes, expandPastes, loadPastes, missingPastes } from "@/lib/pasted-text";
import { storageGet, storageRemove } from "@/lib/utils";

export const CHAIN = "__chain__";
export const REPO_KEY = "slaves.lastRepo";
export const EXTRA_REPOS_KEY = "slaves.lastExtraRepos";
/** The composer's last picked model and effort (Claude Code), kept for the next task. */
export const MODEL_KEY = "slaves.lastModel";
export const EFFORT_KEY = "slaves.lastEffort";
/** Select value for "no pick": the Settings model / the CLI's own effort. */
export const DEFAULT_PICK = "__default__";
/** Unsent text of a message box, kept so it survives switching pages (and restarts). */
export const draftKey = (box: string) => `slaves.draft.${box}`;
export const COMPOSER_DRAFT = "composer";
/**
 * The draft loaded into the composer. Kept like the composer's text, so leaving the Queue page (or restarting)
 * doesn't cut the link: Queue / Save draft still replace that draft instead of adding a second task.
 */
export const EDITING_DRAFT_KEY = "slaves.editingDraft";
export const replyDraft = (taskId: string) => `reply.${taskId}`;
/** The box's text with every collapsed paste marker put back to the full pasted text. */
export const fullText = (text: string, box: string) => expandPastes(text, loadPastes(draftKey(box)));
export const readMessage = (input: React.RefObject<HTMLTextAreaElement | null>, box: string) =>
  fullText(input.current?.value ?? "", box);
/**
 * Why the box can't be sent yet, or null: a paste marker whose text is gone would reach the CLI as
 * the literal "[Pasted text #1 …]" instead of what was pasted.
 */
export function unsendableReason(input: React.RefObject<HTMLTextAreaElement | null>, box: string): string | null {
  const missing = missingPastes(input.current?.value ?? "", loadPastes(draftKey(box)));
  if (missing.length === 0) return null;
  return `The text behind ${missing.join(", ")} is gone. Paste it again or remove the marker.`;
}
/** Remove a box's saved draft, its pastes and its attached files. */
export function forgetDraft(box: string) {
  storageRemove(draftKey(box));
  clearPastes(draftKey(box));
  clearDraftFiles(draftKey(box));
}

export const promptCount = (task: TaskView) =>
  task.promptIds.length + (task.repoPromptIds?.length ?? 0) + task.extraRepos.reduce((n, x) => n + x.promptIds.length, 0);

export function storedExtras(): string[] {
  try {
    const list: unknown = JSON.parse(storageGet(EXTRA_REPOS_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
