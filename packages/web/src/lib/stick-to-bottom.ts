import { useCallback, useEffect, useRef } from "react";

/** Within this many pixels of the end counts as "at the bottom". */
export const BOTTOM_SLACK = 40;
/** A scroll this soon after a wheel / touch / key event is the user's own. */
const INTENT_MS = 300;

/**
 * Whether the view keeps following new output after a scroll event. Only the user scrolling away
 * from the end lets go: a scroll the page caused itself (rows taking their real height after
 * `content-visibility`, an image loading, output landing between our scroll and its event) never
 * does. Scrolling back to the end follows again.
 */
export function stickAfterScroll(distanceFromBottom: number, byUser: boolean, sticking: boolean): boolean {
  if (distanceFromBottom < BOTTOM_SLACK) return true;
  return byUser ? false : sticking;
}

/**
 * Keeps a scrolling element at its bottom while its content grows, unless the user scrolls up
 * (wheel, touch, keys or the scrollbar); scrolling back down follows again. Content growth is seen
 * by a ResizeObserver on the element's children, so it costs nothing while nothing changes.
 * `pin()` scrolls down now if following; `release()` stops following (e.g. "show earlier").
 */
export function useStickToBottom<T extends HTMLElement>(resetKey?: unknown) {
  const ref = useRef<T>(null);
  const stick = useRef(true);

  const pin = useCallback(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, []);
  const release = useCallback(() => {
    stick.current = false;
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: follow again when the content is another one
  useEffect(() => {
    stick.current = true;
    pin();
  }, [resetKey, pin]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let intentUntil = 0;
    let held = false; // a pointer is down on it: dragging the scrollbar, or selecting text
    const intent = () => {
      intentUntil = performance.now() + INTENT_MS;
    };
    const down = () => {
      held = true;
    };
    const up = () => {
      held = false;
    };
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      stick.current = stickAfterScroll(distance, held || performance.now() < intentUntil, stick.current);
      if (stick.current && distance >= BOTTOM_SLACK) el.scrollTop = el.scrollHeight;
    };

    const resize = new ResizeObserver(pin);
    const observeChildren = () => {
      resize.disconnect();
      resize.observe(el);
      for (const child of el.children) resize.observe(child);
    };
    observeChildren();
    // The content's top element is swapped (empty text ↔ output ↔ raw lines): watch the new one.
    const children = new MutationObserver(() => {
      observeChildren();
      pin();
    });
    children.observe(el, { childList: true });

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", intent, { passive: true });
    el.addEventListener("touchmove", intent, { passive: true });
    el.addEventListener("keydown", intent);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
    return () => {
      resize.disconnect();
      children.disconnect();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", intent);
      el.removeEventListener("touchmove", intent);
      el.removeEventListener("keydown", intent);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
    };
  }, [pin]);

  return { ref, pin, release };
}
