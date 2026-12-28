import type { Repo, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RepoSettingRow } from "./repo-setting-row";

interface RepoBranchFieldProps {
  repo: Repo;
  onSave: (body: UpdateRepoRequest) => Promise<unknown>;
}

/** The base branch a task's diff compares to. */
export function RepoBranchField({ repo, onSave }: RepoBranchFieldProps) {
  const [branch, setBranch] = useState(repo.defaultBranch);
  useEffect(() => setBranch(repo.defaultBranch), [repo.defaultBranch]);
  const changed = branch.trim() !== repo.defaultBranch;
  return (
    <RepoSettingRow
      label="Base branch"
      htmlFor={`branch-${repo.id}`}
      hint="A task's diff compares to it when the agent moves to another branch."
    >
      <form
        className="flex w-full gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed && branch.trim()) void onSave({ defaultBranch: branch.trim() });
        }}
      >
        <Input
          id={`branch-${repo.id}`}
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          className="max-w-sm font-mono text-xs"
          spellCheck={false}
        />
        {changed && (
          <Button type="submit" disabled={!branch.trim()}>
            Save
          </Button>
        )}
      </form>
    </RepoSettingRow>
  );
}
