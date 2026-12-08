import { type RefObject, useEffect, useRef, useState } from "react";

export interface NearView {
  /** The box to watch. */
  box: RefObject<HTMLDivElement | null>;
  /** True once the box came within 800px of the scroller's view (or right away when `eager`). Stays true. */
  draw: boolean;
}

/** Whether a diff file has come near enough to the view to build its rows. */
export function useNearView(eager: boolean, scroller: RefObject<HTMLDivElement | null>): NearView {
  const [near, setNear] = useState(eager);
  const box = useRef<HTMLDivElement>(null);
  const draw = near || eager;

  useEffect(() => {
    const el = box.current;
    if (draw || !el) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
      root: scroller.current,
      rootMargin: "800px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [draw, scroller]);

  return { box, draw };
}
