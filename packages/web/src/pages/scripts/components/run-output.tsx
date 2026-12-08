import { ScriptOutput, useScriptRuns } from "@/components/repo-scripts";

interface RunOutputProps {
  repoId: string;
  script: string;
}

/** The run's live output (only while its row is open). */
export function RunOutput({ repoId, script }: RunOutputProps) {
  const runs = useScriptRuns(repoId, true);
  return <ScriptOutput output={runs[script]?.output ?? ""} />;
}
