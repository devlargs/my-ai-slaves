import { useState } from "react";
import { toggleKey } from "@/components/git-graph/files.utils";

export interface ToggleSet<T> {
  /** The keys toggled off (e.g. the folders or sections that are closed). */
  closed: Set<T>;
  toggle: (key: T) => void;
}

/** A set of closed folders / sections: a click toggles one. */
export function useToggleSet<T>(): ToggleSet<T> {
  const [closed, setClosed] = useState<Set<T>>(new Set());
  const toggle = (key: T): void => setClosed((prev) => toggleKey(prev, key));
  return { closed, toggle };
}
