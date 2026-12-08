import { AttachButton } from "./attach-button";
import { AttachmentTray } from "./attachment-tray";
import type { AttachmentsState } from "./attachments.types";

type PromptFilesProps = { attachments: AttachmentsState };

/** Screenshots / files saved with a prompt: the paperclip plus the tray (paste or drop them too). */
export function PromptFiles({ attachments }: PromptFilesProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <AttachButton attachments={attachments} />
      {attachments.files.length === 0 ? (
        <span className="text-[11px] text-muted-foreground">Paste, drop or attach screenshots to send with this prompt</span>
      ) : (
        <AttachmentTray attachments={attachments} />
      )}
    </div>
  );
}
