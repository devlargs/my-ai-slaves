import type { Repo, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { folderNameOf } from "../repos.utils";
import { RepoSettingRow } from "./repo-setting-row";

interface RepoNameFieldProps {
  repo: Repo;
  onSave: (body: UpdateRepoRequest) => Promise<unknown>;
}

/** The repo's display name in this app (blank goes back to its folder's name). */
export function RepoNameField({ repo, onSave }: RepoNameFieldProps) {
  const [name, setName] = useState(repo.name);
  useEffect(() => setName(repo.name), [repo.name]);
  const changed = name.trim() !== repo.name;
  return (
    <RepoSettingRow label="Name" htmlFor={`name-${repo.id}`} hint="Only in this app. Blank uses the folder's name.">
      <form
        className="flex w-full gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) void onSave({ name: name.trim() });
        }}
      >
        <Input
          id={`name-${repo.id}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={folderNameOf(repo)}
          maxLength={100}
          className="max-w-sm"
        />
        {changed && <Button type="submit">Save</Button>}
      </form>
    </RepoSettingRow>
  );
}
