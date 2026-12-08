import { FolderGit2Icon, LibraryBigIcon } from "lucide-react";
import type { BoundPrompts, PromptSection, PromptSource } from "@/components/prompt-picker/prompt-picker.types";

export const repoSection = (repo: string | undefined, source: PromptSource, bound: BoundPrompts): PromptSection => ({
  key: `repo:${repo ?? ""}`,
  title: repo ? `${repo} prompts` : "Repo prompts",
  icon: FolderGit2Icon,
  source,
  bound,
  manageHref: "#/repos",
  empty: "This repo has no prompts yet. Add some on the Repos page.",
});

export const librarySection = (source: PromptSource, bound: BoundPrompts): PromptSection => ({
  key: "library",
  title: "Saved prompts",
  icon: LibraryBigIcon,
  source,
  bound,
  manageHref: "#/prompts",
  empty: "No saved prompts yet. Add some on the Prompts page.",
});
