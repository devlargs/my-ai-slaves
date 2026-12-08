import { PREVIEWABLE_IMAGE_TYPES } from "@my-ai-slaves/shared";
import { LibraryBigIcon, PaperclipIcon } from "lucide-react";
import { AttachmentList } from "@/components/attachments";
import { Markdown } from "@/components/markdown";
import { SkillMark } from "@/components/skill-picker";
import type { UserItem, UserLabels } from "./live-rows.types";
import { hasExtras } from "./live-rows.utils";
import { PromptTimer } from "./prompt-timer";

type UserRowProps = { item: UserItem; labels: UserLabels; full: boolean; ticking: boolean };

/** Your message (the task's or a reply), with what was sent alongside it. */
export function UserRow({ item, labels, full, ticking }: UserRowProps) {
  return (
    <div className="my-1.5 ml-auto flex w-fit max-w-[85%] min-w-0 flex-col gap-1.5 rounded-lg border border-rule-strong bg-paper-3 px-3 py-2">
      <div className="flex items-center justify-between gap-4">
        <span className="label-mono text-[10px] text-muted-foreground">{item.reply ? labels.reply : labels.first}</span>
        <PromptTimer at={item.at} endedAt={item.endedAt} ticking={ticking} />
      </div>
      <Markdown>{item.text}</Markdown>
      {hasExtras(item) && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <SkillMark skills={item.skills} />
          {item.prompts.length > 0 && (
            <span className="flex min-w-0 items-center gap-1" title="Prompts sent with it">
              <LibraryBigIcon className="size-3 shrink-0" />
              <span className={full ? "break-words" : "truncate"}>{item.prompts.join(", ")}</span>
            </span>
          )}
          {item.attachments.length > 0 && (
            <span className="flex min-w-0 items-center gap-1" title="Attached files">
              <PaperclipIcon className="size-3 shrink-0" />
              <span className={full ? "break-all" : "truncate"}>{item.attachments.map((a) => a.name).join(", ")}</span>
            </span>
          )}
        </div>
      )}
      <AttachmentList files={item.attachments.filter((a) => PREVIEWABLE_IMAGE_TYPES.includes(a.mime))} />
    </div>
  );
}
