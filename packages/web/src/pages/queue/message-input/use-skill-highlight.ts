import { skillSegments } from "@my-ai-slaves/shared";
import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";
import type { InputSkills } from "./message-input.types";

export interface SkillHighlight {
  backdrop: RefObject<HTMLDivElement | null>;
  /** Keeps the highlight layer under the box: same size, same scroll. */
  align: () => void;
  /** Redraws the text with the `/<name>` words that invoke a skill highlighted. */
  paint: () => void;
}

/**
 * The layer under the message box that shows its text with the skill words highlighted (the box itself
 * is transparent and keeps the caret). Redrawn on typing, on text set from outside, and when the
 * repo's skills change.
 */
export function useSkillHighlight(
  inputRef: RefObject<HTMLTextAreaElement | null>,
  skills: InputSkills | undefined,
  skillsNow: RefObject<InputSkills | undefined>,
): SkillHighlight {
  const backdrop = useRef<HTMLDivElement>(null);
  const hasSkills = Boolean(skills);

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
    parts.push("​");
    back.replaceChildren(...parts);
    align();
  }, [inputRef, align, skillsNow]);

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

  return { backdrop, align, paint };
}
