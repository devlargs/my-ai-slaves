import { matchSkills, type RepoSkill, skillSegments, slashQuery } from "@my-ai-slaves/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SkillMenu } from "@/components/skill-picker";
import { addPaste, shouldCollapse } from "@/lib/pasted-text";
import { cn, storageGet, storageRemove, storageSet } from "@/lib/utils";
import { draftKey } from "./drafts";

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
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  draft: string;
  onHasText: (hasText: boolean) => void;
  /** Called with the full text on every change (only pass it when something shows the text live). */
  onText?: (text: string) => void;
  onSubmit: () => void;
  onPaste: React.ClipboardEventHandler<HTMLTextAreaElement>;
  /** The repo's skills: typing "/" lists them, and the `/<name>` words that invoke one are highlighted. */
  skills?: { skills: RepoSkill[]; loaded: boolean; reload: () => void };
  className?: string;
  "aria-label": string;
  placeholder: string;
}) {
  const [initial] = useState(() => storageGet(draftKey(draft)) ?? "");
  const wrap = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const skillsNow = useRef(skills);
  skillsNow.current = skills;
  // The "/word" at the caret while the menu is open, the row the arrow keys are on, and a "/" closed with Esc.
  const [slash, setSlash] = useState<{ start: number; query: string; anchor: DOMRect } | null>(null);
  const slashNow = useRef(slash);
  slashNow.current = slash;
  const [active, setActive] = useState(0);
  const dismissed = useRef<number | null>(null);
  const hasSkills = Boolean(skills);
  const matches = slash && skills ? matchSkills(skills.skills, slash.query) : [];

  /** Keeps the highlight layer (the text as you see it) under the box: same size, same scroll. */
  const align = useCallback(() => {
    const box = inputRef.current;
    const back = backdrop.current;
    if (!box || !back) return;
    back.style.width = `${box.clientWidth}px`;
    back.style.height = `${box.clientHeight}px`;
    back.scrollTop = box.scrollTop;
  }, [inputRef]);
  /** Redraws the text with the `/<name>` words that invoke a skill highlighted. */
  const paint = useCallback(() => {
    const box = inputRef.current;
    const back = backdrop.current;
    if (!box || !back) return;
    const names = (skillsNow.current?.skills ?? []).map((s) => s.name);
    const parts: (string | Node)[] = [];
    for (const part of skillSegments(box.value, names)) {
      if (!part.skill) {
        parts.push(part.text);
        continue;
      }
      const mark = document.createElement("mark");
      mark.className = "rounded-[3px] bg-signal-soft text-signal-ink shadow-[0_0_0_1.5px_var(--color-signal-soft)]";
      mark.textContent = part.text;
      parts.push(mark);
    }
    // A last empty line still takes its height, as in the box.
    parts.push("\u200b");
    back.replaceChildren(...parts);
    align();
  }, [inputRef, align]);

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
    if (prev && prev.start === next.start && prev.query === next.query) return;
    if (!prev) skillsNow.current.reload();
    setActive(0);
    setSlash({ ...next, anchor: (wrap.current ?? box).getBoundingClientRect() });
  }, [inputRef]);

  // The text is also set from outside (a draft opened, the box cleared once sent) without an input
  // event: redraw the highlight then too.
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!box || !hasSkills) return;
    // React keeps its own value tracker on the element: wrap whichever setter is there, and put it back.
    const mine = Object.getOwnPropertyDescriptor(box, "value");
    const own = mine ?? Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
    if (!own?.set || !own.get) return;
    Object.defineProperty(box, "value", {
      configurable: true,
      get() {
        return own.get?.call(this);
      },
      set(v: string) {
        own.set?.call(this, v);
        paint();
      },
    });
    const resize = new ResizeObserver(align);
    resize.observe(box);
    return () => {
      resize.disconnect();
      if (mine) Object.defineProperty(box, "value", mine);
      else delete (box as { value?: string }).value;
    };
  }, [inputRef, hasSkills, paint, align]);
  // The repo's list arrived or changed: a restored draft may already invoke some.
  // biome-ignore lint/correctness/useExhaustiveDependencies: redrawn when the repo's skills change
  useLayoutEffect(paint, [skills?.skills, paint]);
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
  }, [slash, inputRef]);

  const pick = (name: string) => {
    const box = inputRef.current;
    if (!box || !slash) return;
    const end = slash.start + 1 + slash.query.length;
    const spaced = /\s/.test(box.value.charAt(end));
    box.focus();
    box.setSelectionRange(slash.start, end);
    insertText(box, spaced ? `/${name}` : `/${name} `);
    if (spaced) box.setSelectionRange(box.selectionStart + 1, box.selectionStart + 1);
    setSlash(null);
  };
  const menuOpen = Boolean(slash && (matches.length > 0 || !slash.query));

  const textarea = (
    <textarea
      ref={inputRef}
      {...props}
      defaultValue={initial}
      aria-autocomplete={skills ? "list" : undefined}
      aria-expanded={skills ? menuOpen : undefined}
      onInput={(e) => {
        const text = e.currentTarget.value;
        // An empty box keeps its pastes: cut + paste back or undo can bring the markers back.
        // The sender clears them once the message is sent.
        if (text) storageSet(draftKey(draft), text);
        else storageRemove(draftKey(draft));
        onHasText(text.trim().length > 0);
        onText?.(text);
        if (skills) {
          paint();
          updateSlash();
        }
      }}
      onScroll={skills ? align : undefined}
      onSelect={skills ? updateSlash : undefined}
      onBlur={skills ? () => setSlash(null) : undefined}
      onPaste={(e) => {
        onPaste(e);
        if (e.defaultPrevented) return;
        // Long text shows as "[Pasted text #1 +204 lines]"; the full text is sent in its place.
        const text = e.clipboardData.getData("text/plain");
        if (!shouldCollapse(text)) return;
        e.preventDefault();
        insertText(e.currentTarget, addPaste(draftKey(draft), text));
      }}
      onKeyDown={(e) => {
        if (menuOpen && slash && !e.nativeEvent.isComposing) {
          const count = matches.length;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            dismissed.current = slash.start;
            setSlash(null);
            return;
          }
          if (count > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setActive((i) => (i + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
            return;
          }
          const chosen = matches[Math.min(active, count - 1)];
          if (chosen && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
            e.preventDefault();
            pick(chosen.name);
            return;
          }
        }
        // Enter sends; Shift+Enter adds a new line. Skip while an IME is composing.
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onSubmit();
        }
      }}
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
    <div ref={wrap} className="relative">
      <div
        ref={backdrop}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 overflow-hidden px-3 py-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
      />
      {textarea}
      {menuOpen && slash && (
        <SkillMenu
          anchor={slash.anchor}
          skills={matches}
          loaded={skills.loaded}
          query={slash.query}
          active={active}
          onHover={setActive}
          onPick={pick}
        />
      )}
    </div>
  );
}

/** Why the box above wasn't sent (a paste marker whose text is gone), shown right under it. */
export function SendBlockedNote({ reason }: { reason: string | null }) {
  if (!reason) return null;
  return (
    <p aria-live="polite" className="px-3 pb-2 text-[11px] text-danger-ink">
      {reason}
    </p>
  );
}

/** Type `text` at the cursor: keeps undo working and fires the box's input handler. */
function insertText(box: HTMLTextAreaElement, text: string) {
  box.focus();
  if (document.execCommand("insertText", false, text)) return;
  box.setRangeText(text, box.selectionStart, box.selectionEnd, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
