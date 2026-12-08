import type { RepoView } from "@my-ai-slaves/shared";
import { AlertTriangleIcon } from "lucide-react";

type ComposerNotesProps = {
  downRepo: RepoView | undefined;
  needsAccount: boolean;
  chainEmpty: boolean | undefined;
};

/** Notes under the composer: a repo that can't be reached, a no-repo task's subscription, an empty chain. */
export function ComposerNotes({ downRepo, needsAccount, chainEmpty }: ComposerNotesProps) {
  return (
    <>
      {downRepo && (
        <div className="flex items-start gap-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-warning-ink">
          <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
          <span>
            Unable to load {downRepo.name} at this time
            {downRepo.availability.message ? ` (${downRepo.availability.message})` : ""}. You can still queue: the task
            waits and starts once the repo is reachable.
          </span>
        </div>
      )}
      {needsAccount && (
        <div className="flex items-start gap-1.5 rounded-md bg-paper-2 px-2.5 py-1.5 text-xs text-muted-foreground">
          <span>No repository: pick the subscription to ask with. It runs read-only (Ask) in an empty folder.</span>
        </div>
      )}
      {chainEmpty && (
        <div className="flex items-start gap-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-warning-ink">
          <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
          <span>
            This repo has no account chain.{" "}
            <a href="#/repos" className="font-medium underline underline-offset-2">
              Set one on Repos
            </a>{" "}
            or pick an account.
          </span>
        </div>
      )}
    </>
  );
}
