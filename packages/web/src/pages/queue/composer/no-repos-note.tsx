import { thisMachine } from "@/lib/machine";

type NoReposNoteProps = {
  /** Some repos are registered, just not set up on this computer. */
  hasRepos: boolean;
  onAskWithoutRepo: () => void;
};

/** In place of the composer while no repo can be picked: where to register one, or ask without one. */
export function NoReposNote({ hasRepos, onAskWithoutRepo }: NoReposNoteProps) {
  return (
    <div className="m-3 rounded-lg border border-dashed border-rule-strong p-4 text-[13px] text-muted-foreground">
      {hasRepos ? `Set your repos' paths on ${thisMachine} first, on the` : "Register a repository first on the"}{" "}
      <a href="#/repos" className="font-medium text-signal-ink underline-offset-4 hover:underline">
        Repos
      </a>{" "}
      page, or{" "}
      <button
        type="button"
        className="cursor-pointer font-medium text-signal-ink underline-offset-4 hover:underline"
        onClick={onAskWithoutRepo}
      >
        ask without a repository
      </button>
      .
    </div>
  );
}
