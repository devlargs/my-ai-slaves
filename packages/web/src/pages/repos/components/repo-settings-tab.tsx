import type { Repo, RepoView, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { cn } from "@/lib/utils";
import { ChainEditor } from "./chain-editor";
import { CommitterEditor } from "./committer-editor";
import { LabelsEditor } from "./labels-editor";
import { RepoBranchField } from "./repo-branch-field";
import { RepoFolderEditor } from "./repo-folder-editor";
import { RepoNameField } from "./repo-name-field";

interface RepoSettingsTabProps {
  repo: RepoView;
  allLabels: string[];
  locked: boolean;
  /** Offers the Folder row (a local repo with a folder here). */
  showFolder: boolean;
  /** Classes of a locked group. */
  lockedClass: string;
  onPatch: (body: UpdateRepoRequest) => Promise<Repo | undefined>;
  onChange: (repo: RepoView) => void;
}

/** What is set once per repo: name, labels, base branch, accounts, committer and its folder. */
export function RepoSettingsTab({ repo, allLabels, locked, showFolder, lockedClass, onPatch, onChange }: RepoSettingsTabProps) {
  return (
    <div className="-my-4 divide-y divide-rule">
      <fieldset disabled={locked} className={cn("min-w-0 divide-y divide-rule", lockedClass)}>
        <RepoNameField repo={repo} onSave={onPatch} />
        <LabelsEditor repo={repo} allLabels={allLabels} onSave={(labels) => onPatch({ labels })} />
        <RepoBranchField repo={repo} onSave={onPatch} />
        <ChainEditor repo={repo} onSave={(accountChain) => onPatch({ accountChain })} />
        <CommitterEditor repo={repo} onSave={onPatch} />
      </fieldset>
      {/* Outside the locked settings: a folder that moved (unreachable) is fixed right here. */}
      {showFolder && <RepoFolderEditor repo={repo} onChange={onChange} />}
    </div>
  );
}
