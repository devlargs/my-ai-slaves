import { useEffect, useState } from "react";
import { isWindowActive, onWindowActive } from "@/lib/window-active";

/**
 * The current time, moving once a second while `on` and the window is the active one (a background
 * window doesn't re-render for a clock nobody sees; it catches up when it's looked at again).
 */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => {
      if (isWindowActive()) setNow(Date.now());
    }, 1000);
    const unsubscribe = onWindowActive((active) => {
      if (active) setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [on]);
  return now;
}
