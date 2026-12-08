import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import type { Route } from "@/components/app-shell/app-shell.types";

/**
 * Narrow windows (below `lg`): the sidebar is a drawer behind the menu button of a slim top bar.
 * Picking a page, Escape, or widening past the breakpoint closes it.
 */
export function useSidebarDrawer(route: Route): [boolean, Dispatch<SetStateAction<boolean>>] {
  const [open, setOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: picking a page closes the drawer
  useEffect(() => setOpen(false), [route]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // Widened past the breakpoint while open: the sidebar is back in place, so nothing is left to close.
    const wide = window.matchMedia("(min-width: 64rem)");
    const onWide = () => wide.matches && setOpen(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);
  return [open, setOpen];
}
