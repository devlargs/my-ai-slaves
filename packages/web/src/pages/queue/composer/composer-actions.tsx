import { SaveIcon, SendIcon } from "lucide-react";
import { AttachButton } from "@/components/attachments";
import { PromptPicker } from "@/components/prompt-picker";
import { SkillsButton } from "@/components/skill-picker";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { COMPOSER_DRAFT, readMessage } from "../drafts";
import type { ComposerState } from "./use-composer";

type ComposerActionsProps = { composer: ComposerState; editing: boolean };

/** The row under the message: attach, prompts, skills, the preview switch, then Mark as draft and Queue. */
export function ComposerActions({ composer: c, editing }: ComposerActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 border-t border-rule px-1.5 py-1.5">
      <AttachButton attachments={c.files} />
      <PromptPicker
        sections={c.sections}
        footer={
          c.bare
            ? "Sent in order: global base prompt, the ticked saved prompts, then your message."
            : "Sent in order: global base prompt, the ticked repo prompts, the ticked saved prompts, then your message."
        }
      />
      <SkillsButton inputRef={c.input} used={c.skillUse.refs} />
      <label className="ml-1 flex cursor-pointer items-center gap-2 text-xs whitespace-nowrap text-muted-foreground select-none">
        <Switch
          checked={c.preview}
          onCheckedChange={(on) => {
            c.setPreview(on);
            if (on) c.setPreviewText(readMessage(c.input, COMPOSER_DRAFT));
          }}
        />
        Preview prompt
      </label>
      <span className="ml-auto hidden text-[11px] whitespace-nowrap text-muted-foreground sm:inline">
        <kbd className="font-mono">↵</kbd> to queue · <kbd className="font-mono">⇧↵</kbd> new line
      </span>
      {/* One group, so the two actions stay together when the row wraps (a narrow window or panel). */}
      <span className="ml-auto flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          disabled={!c.canSend}
          title={editing ? "Save the changes to this draft" : "Keep it in the queue as a draft: it never runs until you open it and queue it"}
          onClick={() => void c.submit(true)}
        >
          <SaveIcon /> {editing ? "Save draft" : "Mark as draft"}
        </Button>
        <Button size="sm" variant="signal" disabled={!c.canSend} onClick={() => void c.submit()}>
          <SendIcon /> {c.files.uploading ? "Uploading…" : "Queue"}
        </Button>
      </span>
    </div>
  );
}
