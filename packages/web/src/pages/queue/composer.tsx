import { NO_REPO, type TaskView } from "@my-ai-slaves/shared";
import { AttachmentTray, DropZone } from "@/components/attachments";
import { BoundPromptChips } from "@/components/prompt-picker";
import { ComposerActions } from "./composer/composer-actions";
import { ComposerNotes } from "./composer/composer-notes";
import { ComposerPickers } from "./composer/composer-pickers";
import { EditingDraftBar } from "./composer/editing-draft-bar";
import { NoReposNote } from "./composer/no-repos-note";
import { PromptPreview } from "./composer/prompt-preview";
import { useComposer } from "./composer/use-composer";
import { COMPOSER_DRAFT, fullText } from "./drafts";
import { MessageInput, SendBlockedNote } from "./message-input";

type ComposerProps = {
  editingDraft: TaskView | null;
  onEditingDraftChange: (id: string | null) => void;
};

export function Composer({ editingDraft, onEditingDraftChange }: ComposerProps) {
  const c = useComposer(editingDraft, onEditingDraftChange);
  const { repo, repos, bare, files, bound, repoSets } = c;

  if (repos && repos.length === 0 && !bare) {
    return (
      <NoReposNote
        hasRepos={Boolean(c.allRepos && c.allRepos.length > 0)}
        onAskWithoutRepo={() => c.selectRepos({ main: NO_REPO, extras: [] })}
      />
    );
  }

  return (
    <div className="scroll-quiet flex min-h-0 flex-col gap-2 overflow-y-auto border-t border-rule bg-paper p-3">
      <DropZone attachments={files}>
        <div className="rounded-lg border border-rule-strong bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-signal/60 focus-within:ring-3 focus-within:ring-signal/10">
          <ComposerPickers picks={c} repos={repos} />
          {editingDraft && <EditingDraftBar title={editingDraft.title} onStop={() => onEditingDraftChange(null)} />}
          {bound.ids.length + repoSets.count > 0 && (
            <div className="flex flex-wrap gap-1.5 px-2.5 pt-2">
              <BoundPromptChips sections={c.sections} />
            </div>
          )}
          <MessageInput
            inputRef={c.input}
            skills={c.repoSkills}
            draft={COMPOSER_DRAFT}
            aria-label="Task message"
            onHasText={c.setHasText}
            onText={(text) => {
              c.setBlocked(null);
              c.skillUse.track(text);
              if (c.preview) c.setPreviewText(fullText(text, COMPOSER_DRAFT));
            }}
            onPaste={files.onPaste}
            onSubmit={() => void c.submit()}
            placeholder={
              bare
                ? "Ask anything: no repository, read-only. Type / for skills. Paste or drop screenshots and files."
                : "Describe the task. Type / for skills. Paste or drop screenshots and files."
            }
            className="max-h-72 min-h-24 max-lg:max-h-40 max-lg:min-h-16 [@media(max-height:640px)]:max-h-28 [@media(max-height:640px)]:min-h-10"
          />
          <SendBlockedNote reason={c.blocked} />
          {files.files.length > 0 && (
            <div className="px-2.5 pb-2">
              <AttachmentTray attachments={files} />
            </div>
          )}
          <ComposerActions composer={c} editing={Boolean(editingDraft)} />
        </div>
      </DropZone>
      <ComposerNotes downRepo={c.downRepo} needsAccount={c.needsAccount} chainEmpty={c.chainEmpty} />
      {c.preview && repo && (
        <PromptPreview
          repo={repo}
          message={c.previewText}
          attachmentIds={files.ids}
          promptIds={bound.ids}
          repoPromptIds={bare ? undefined : repoSets.tickedFor(repo)}
          extraRepos={bare ? [] : c.extras}
          extraRepoPromptIds={bare ? {} : c.extraRepoPromptIds}
        />
      )}
    </div>
  );
}
