import type { Repo, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

interface RepoBranchFieldProps {
  repo: Repo;
  onSave: (body: UpdateRepoRequest) => Promise<unknown>;
}

/** The base branch a task's diff compares to. */
export function RepoBranchField({ repo, onSave }: RepoBranchFieldProps) {
  const [branch, setBranch] = useState(repo.defaultBranch);
  useEffect(() => setBranch(repo.defaultBranch), [repo.defaultBranch]);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`branch-${repo.id}`}>Base branch (a task&apos;s diff compares to it when the agent moves to another branch)</Label>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (branch.trim() && branch !== repo.defaultBranch) void onSave({ defaultBranch: branch.trim() });
        }}
      >
        <Input
          id={`branch-${repo.id}`}
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          className="font-mono text-xs"
        />
        <Button type="submit" variant="outline" disabled={!branch.trim() || branch === repo.defaultBranch}>
          Save
        </Button>
      </form>
    </div>
  );
}
