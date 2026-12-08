import type { Repo, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { folderNameOf } from "../repos.utils";

interface RepoNameFieldProps {
  repo: Repo;
  onSave: (body: UpdateRepoRequest) => Promise<unknown>;
}

/** The repo's display name in this app (blank goes back to its folder's name). */
export function RepoNameField({ repo, onSave }: RepoNameFieldProps) {
  const [name, setName] = useState(repo.name);
  useEffect(() => setName(repo.name), [repo.name]);
  const folderName = folderNameOf(repo);
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() !== repo.name) void onSave({ name: name.trim() });
      }}
    >
      <Label htmlFor={`name-${repo.id}`}>Name</Label>
      <div className="flex gap-2">
        <Input
          id={`name-${repo.id}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={folderName}
          maxLength={100}
        />
        <Button type="submit" variant="outline" disabled={name.trim() === repo.name}>
          Save
        </Button>
      </div>
      <span className="text-[11px] text-muted-foreground">
        Only how it shows in this app; the folder on disk keeps its name. Blank goes back to “{folderName}”.
      </span>
    </form>
  );
}
