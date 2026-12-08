import type { LucideIcon } from "lucide-react";
import type { Dispatch, ReactNode, SetStateAction } from "react";

export interface PromptOption {
  id: string;
  name: string;
  body: string;
  /** Saved prompts: the files sent with it (a prompt with only a screenshot isn't blank). */
  attachments?: readonly unknown[];
  /** Repo prompts: pre-ticked on new tasks. */
  default?: boolean;
}

export interface PromptSource {
  prompts: PromptOption[];
  /** Which list `prompts` belongs to (the repo id, or "library"); null until the first load. */
  loadedFor: string | null;
  reload(): void;
}

export interface BoundPrompts {
  ids: string[];
  setIds: Dispatch<SetStateAction<string[]>>;
}

/** One group in the picker: a prompt list and what's ticked from it. */
export interface PromptSection {
  key: string;
  title: string;
  icon: LucideIcon;
  source: PromptSource;
  bound: BoundPrompts;
  manageHref: string;
  /** Shown when the list is empty. */
  empty: ReactNode;
}

/** A ticked prompt's chip: its section, its id, and the prompt (unless it's gone from the list). */
export interface BoundChip {
  section: PromptSection;
  id: string;
  prompt: PromptOption | undefined;
}
