import type { RepoSkill } from "@my-ai-slaves/shared";

/** The repo's skills as the message box uses them (from `useRepoSkills`). */
export interface InputSkills {
  skills: RepoSkill[];
  loaded: boolean;
  reload: () => void;
}

/** The "/word" at the caret while the skill menu is open, and where the box is on screen. */
export interface SlashState {
  start: number;
  query: string;
  anchor: DOMRect;
}
