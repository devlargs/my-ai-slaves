import { type ClipboardEvent, type ClipboardEventHandler, type KeyboardEvent, type RefObject, useRef, useState } from "react";
import { addPaste, shouldCollapse } from "@/lib/pasted-text";
import { storageGet, storageRemove, storageSet } from "@/lib/utils";
import { draftKey } from "../drafts";
import { insertText } from "./insert-text";
import type { InputSkills } from "./message-input.types";
import { type SkillHighlight, useSkillHighlight } from "./use-skill-highlight";
import { type SlashMenu, useSlashMenu } from "./use-slash-menu";

type MessageInputOptions = {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  onHasText: (hasText: boolean) => void;
  onText?: (text: string) => void;
  onSubmit: () => void;
  onPaste: ClipboardEventHandler<HTMLTextAreaElement>;
  skills?: InputSkills;
};

export interface MessageInputState {
  /** The saved draft the box starts with. */
  initial: string;
  wrap: RefObject<HTMLDivElement | null>;
  highlight: SkillHighlight;
  menu: SlashMenu;
  onInput: (text: string) => void;
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}

/** The message box's behaviour: its draft, the skill highlight and "/" menu, pastes and Enter to send. */
export function useMessageInput({ inputRef, draft, onHasText, onText, onSubmit, onPaste, skills }: MessageInputOptions): MessageInputState {
  const [initial] = useState(() => storageGet(draftKey(draft)) ?? "");
  const wrap = useRef<HTMLDivElement>(null);
  const skillsNow = useRef(skills);
  skillsNow.current = skills;
  const highlight = useSkillHighlight(inputRef, skills, skillsNow);
  const menu = useSlashMenu(inputRef, wrap, skills, skillsNow);

  return {
    initial,
    wrap,
    highlight,
    menu,
    onInput: (text) => {
      // An empty box keeps its pastes: cut + paste back or undo can bring the markers back.
      // The sender clears them once the message is sent.
      if (text) storageSet(draftKey(draft), text);
      else storageRemove(draftKey(draft));
      onHasText(text.trim().length > 0);
      onText?.(text);
      if (skills) {
        highlight.paint();
        menu.updateSlash();
      }
    },
    onPaste: (e) => {
      onPaste(e);
      if (e.defaultPrevented) return;
      // Long text shows as "[Pasted text #1 +204 lines]"; the full text is sent in its place.
      const text = e.clipboardData.getData("text/plain");
      if (!shouldCollapse(text)) return;
      e.preventDefault();
      insertText(e.currentTarget, addPaste(draftKey(draft), text));
    },
    onKeyDown: (e) => {
      if (menu.onMenuKey(e)) return;
      // Enter sends; Shift+Enter adds a new line. Skip while an IME is composing.
      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        onSubmit();
      }
    },
  };
}
