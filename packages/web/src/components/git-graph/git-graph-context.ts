import { createContext, useContext } from "react";
import type { GitGraphModel } from "@/components/git-graph/use-git-graph";

/** The open commit graph's state and actions, for the dialog's parts (scoped to one dialog). */
export const GitGraphContext = createContext<GitGraphModel | null>(null);

export function useGitGraphContext(): GitGraphModel {
  const model = useContext(GitGraphContext);
  if (!model) throw new Error("useGitGraphContext must be used inside GitGraphDialog");
  return model;
}
