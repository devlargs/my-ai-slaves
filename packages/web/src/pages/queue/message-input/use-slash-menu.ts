import { matchSkills, type RepoSkill, slashQuery } from "@my-ai-slaves/shared";
import { type KeyboardEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { insertText } from "./insert-text";
import type { InputSkills, SlashState } from "./message-input.types";
import { sameSlash, slashReplacement, stepActive } from "./message-input.utils";

export interface SlashMenu {
  slash: SlashState | null;
  close: () => void;
  matches: RepoSkill[];
  active: number;
  setActive: (index: number) => void;
  menuOpen: boolean;
  /** Opens, moves or closes the menu for the "/word" at the caret. */
  updateSlash: () => void;
  /** Types the picked skill in place of the "/word". */
  pick: (name: string) => void;
  /** Esc, arrows, Tab and Enter while the menu is open; true when the key was the menu's. */
  onMenuKey: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
}

/** The "/" skill menu of the message box: which "/word" it is for, its matches and the row the arrow keys are on. */
export function useSlashMenu(
  inputRef: RefObject<HTMLTextAreaElement | null>,
  wrap: RefObject<HTMLDivElement | null>,
  skills: InputSkills | undefined,
  skillsNow: RefObject<InputSkills | undefined>,
): SlashMenu {
  // The "/word" at the caret while the menu is open, the row the arrow keys are on, and a "/" closed with Esc.
  const [slash, setSlash] = useState<SlashState | null>(null);
  const slashNow = useRef(slash);
  slashNow.current = slash;
  const [active, setActive] = useState(0);
  const dismissed = useRef<number | null>(null);
  const matches = slash && skills ? matchSkills(skills.skills, slash.query) : [];

  /** Opens, moves or closes the menu for the "/word" at the caret. */
  const updateSlash = useCallback(() => {
    const box = inputRef.current;
    if (!box || !skillsNow.current) return;
    const at = box.selectionStart === box.selectionEnd ? slashQuery(box.value, box.selectionStart) : null;
    if (at?.start !== dismissed.current) dismissed.current = null;
    const next = at && dismissed.current === null ? at : null;
    const prev = slashNow.current;
    if (!next) {
      if (prev) setSlash(null);
      return;
    }
    if (sameSlash(prev, next)) return;
    if (!prev) skillsNow.current.reload();
    setActive(0);
    setSlash({ ...next, anchor: (wrap.current ?? box).getBoundingClientRect() });
  }, [inputRef, wrap, skillsNow]);

  // The page scrolled or resized under the open menu: it would point at the wrong place.
  useEffect(() => {
    if (!slash) return;
    const close = () => setSlash(null);
    // Only a scroll that moves the box closes it (the page, or a panel the box is in). Anything else keeps
    // it open: the menu's own list, and the live output that scrolls itself down as a running task streams.
    const scrolled = (e: Event) => {
      const box = wrap.current ?? inputRef.current;
      const target = e.target;
      if (target instanceof Node && box && target !== document && !target.contains(box)) return;
      close();
    };
    window.addEventListener("resize", close);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [slash, inputRef, wrap]);

  const pick = (name: string) => {
    const box = inputRef.current;
    if (!box || !slash) return;
    const { end, text, spaced } = slashReplacement(box.value, slash.start, slash.query, name);
    box.focus();
    box.setSelectionRange(slash.start, end);
    insertText(box, text);
    if (spaced) box.setSelectionRange(box.selectionStart + 1, box.selectionStart + 1);
    setSlash(null);
  };
  const menuOpen = Boolean(slash && (matches.length > 0 || !slash.query));

  const onMenuKey = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!menuOpen || !slash || e.nativeEvent.isComposing) return false;
    const count = matches.length;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      dismissed.current = slash.start;
      setSlash(null);
      return true;
    }
    if (count > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setActive((i) => stepActive(i, e.key === "ArrowDown", count));
      return true;
    }
    const chosen = matches[Math.min(active, count - 1)];
    if (chosen && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
      e.preventDefault();
      pick(chosen.name);
      return true;
    }
    return false;
  };

  return { slash, close: () => setSlash(null), matches, active, setActive, menuOpen, updateSlash, pick, onMenuKey };
}
