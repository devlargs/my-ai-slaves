import { NO_REPO, type TaskMode } from "@my-ai-slaves/shared";
import { SendIcon } from "lucide-react";
import { AttachButton, AttachmentTray, DropZone } from "@/components/attachments";
import { BoundPromptChips, librarySection, PromptPicker } from "@/components/prompt-picker";
import { SkillsButton } from "@/components/skill-picker";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { replyDraft } from "../drafts";
import { replyNote } from "../queue-list.utils";
import { MessageInput, SendBlockedNote } from "../message-input";
import { MODE_OPTIONS, MODE_TITLE, NO_REPO_MODE_TITLE } from "../modes";
import { useReplyBox } from "../use-reply-box";

type ReplyBoxProps = {
  taskId: string;
  /** The task's main repo: its skills / commands can be used in the reply. */
  repo: string;
  taskMode: TaskMode;
  resumes?: boolean;
  /** The task is pending or running: the reply waits for its run to end. */
  waits?: boolean;
  onSent?: () => void;
};

/**
 * The reply box under a task. `resumes` = false when the task's session wasn't recorded (an older task in
 * History): the reply then starts a new session as the task's message. `onSent` runs after it is queued.
 */
export function ReplyBox({ taskId, repo, taskMode, resumes = true, waits = false, onSent }: ReplyBoxProps) {
  const reply = useReplyBox(taskId, repo, taskMode, onSent);
  const { input, files, library, bound, skillUse } = reply;
  const hint = resumes
    ? "The session already has the base and repo prompts from its first run."
    : "This task's session wasn't recorded, so the reply starts a new session and gets the base and repo prompts.";
  return (
    <div className="shrink-0 border-t border-rule bg-paper px-4 lg:px-6 py-3 max-lg:sticky max-lg:bottom-0 max-lg:z-10">
      <DropZone attachments={files}>
        <div className="rounded-lg border border-rule-strong bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-signal/60 focus-within:ring-3 focus-within:ring-signal/10">
          {bound.ids.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-2.5 pt-2">
              <BoundPromptChips sections={[librarySection(library, bound)]} />
            </div>
          )}
          <MessageInput
            inputRef={input}
            skills={reply.repoSkills}
            draft={replyDraft(taskId)}
            aria-label="Reply"
            onHasText={reply.setHasText}
            onText={(text) => {
              reply.setBlocked(null);
              skillUse.track(text);
            }}
            onPaste={files.onPaste}
            onSubmit={() => void reply.send()}
            placeholder={
              waits
                ? "Reply now: it's sent to this session once the current run ends."
                : resumes
                ? "Reply to continue this session, e.g. answer its plan or ask for changes."
                : "Reply to queue this task again with a new message."
            }
            className="max-h-56 min-h-16 [@media(max-height:640px)]:max-h-28 [@media(max-height:640px)]:min-h-10"
          />
          <SendBlockedNote reason={reply.blocked} />
          {files.files.length > 0 && (
            <div className="px-2.5 pb-2">
              <AttachmentTray attachments={files} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1 border-t border-rule px-1.5 py-1.5">
            <AttachButton attachments={files} />
            <PromptPicker
              sections={[librarySection(library, bound)]}
              footer={`Sent before your reply. ${hint}`}
            />
            <SkillsButton inputRef={input} used={skillUse.refs} />
            <span className="flex max-w-full min-w-0" title={repo === NO_REPO ? NO_REPO_MODE_TITLE : MODE_TITLE}>
              <Select
                aria-label="Mode"
                value={repo === NO_REPO ? "ask" : reply.mode}
                disabled={repo === NO_REPO}
                onValueChange={(v) => reply.setMode(v as TaskMode)}
                className="h-7 min-w-0 border-transparent bg-transparent text-xs whitespace-nowrap hover:bg-paper-2"
                options={MODE_OPTIONS}
              />
            </span>
            <span className="min-w-0 flex-1 basis-32 truncate text-[11px] text-muted-foreground" title={hint}>
              {replyNote(resumes, waits)}
            </span>
            <Button size="sm" variant="signal" className="ml-auto" disabled={!reply.canSend} onClick={() => void reply.send()}>
              <SendIcon /> {files.uploading ? "Uploading…" : "Reply"}
            </Button>
          </div>
        </div>
      </DropZone>
    </div>
  );
}
