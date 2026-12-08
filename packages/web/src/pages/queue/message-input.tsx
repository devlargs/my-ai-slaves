import type { ClipboardEventHandler, RefObject } from "react";
import { SkillMenu } from "@/components/skill-picker";
import { cn } from "@/lib/utils";
import type { InputSkills } from "./message-input/message-input.types";
import { useMessageInput } from "./message-input/use-message-input";

export { SendBlockedNote } from "./message-input/send-blocked-note";

type MessageInputProps = {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  onHasText: (hasText: boolean) => void;
  /** Called with the full text on every change (only pass it when something shows the text live). */
  onText?: (text: string) => void;
  onSubmit: () => void;
  onPaste: ClipboardEventHandler<HTMLTextAreaElement>;
  /** The repo's skills: typing "/" lists them, and the `/<name>` words that invoke one are highlighted. */
  skills?: InputSkills;
  className?: string;
  "aria-label": string;
  placeholder: string;
};

/**
 * The message box. Uncontrolled on purpose: a keystroke re-renders nothing (the composer around it,
 * with its pickers and prompt lists, re-renders only when the box goes empty ↔ non-empty), so typing
 * stays instant even while a task streams. Read the text from `inputRef` when sending.
 * The text is saved as a draft under `draft` on every change and restored on mount, so it survives
 * leaving the page; the sender removes the draft once the message is sent.
 */
export function MessageInput({
  inputRef,
  draft,
  onHasText,
  onText,
  onSubmit,
  onPaste,
  skills,
  className,
  ...props
}: MessageInputProps) {
  const box = useMessageInput({ inputRef, draft, onHasText, onText, onSubmit, onPaste, skills });
  const { menu, highlight } = box;

  const textarea = (
    <textarea
      ref={inputRef}
      {...props}
      defaultValue={box.initial}
      aria-autocomplete={skills ? "list" : undefined}
      aria-expanded={skills ? menu.menuOpen : undefined}
      onInput={(e) => box.onInput(e.currentTarget.value)}
      onScroll={skills ? highlight.align : undefined}
      onSelect={skills ? menu.updateSlash : undefined}
      onBlur={skills ? menu.close : undefined}
      onPaste={box.onPaste}
      onKeyDown={box.onKeyDown}
      className={cn(
        "block w-full resize-y bg-transparent px-3 py-2.5 text-[13px] leading-relaxed text-ink placeholder:text-muted-foreground/80 focus:outline-none",
        // The text shows from the layer under it (with the skills highlighted); the box keeps the caret.
        skills && "relative text-transparent caret-ink",
        className,
      )}
    />
  );
  if (!skills) return textarea;
  return (
    <div ref={box.wrap} className="relative">
      <div
        ref={highlight.backdrop}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 overflow-hidden px-3 py-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
      />
      {textarea}
      {menu.menuOpen && menu.slash && (
        <SkillMenu
          anchor={menu.slash.anchor}
          skills={menu.matches}
          loaded={skills.loaded}
          query={menu.slash.query}
          active={menu.active}
          onHover={menu.setActive}
          onPick={menu.pick}
        />
      )}
    </div>
  );
}
