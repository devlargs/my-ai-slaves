import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * GitKraken's bar for a double-clicked remote branch whose same-named local branch is somewhere else (ahead of
 * it or diverged): check it out under a new name, move the local branch to it, or leave things as they are.
 */
export function LocalExistsBar({
  name,
  busy,
  onCreate,
  onReset,
  onCancel,
}: {
  /** The local branch's name ("main"). */
  name: string;
  busy: boolean;
  onCreate: (branch: string) => void;
  onReset: () => void;
  onCancel: () => void;
}) {
  const [branch, setBranch] = useState("");
  const create = () => branch.trim() && onCreate(branch.trim());
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-rule bg-paper-2 px-3 py-2 text-[13px]">
      <span className="whitespace-nowrap text-ink">
        A local <span className="font-mono">'{name}'</span> already exists.
      </span>
      <Input
        autoFocus
        value={branch}
        disabled={busy}
        placeholder="branch name"
        aria-label="New branch name"
        onChange={(e) => setBranch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") create();
        }}
        className="h-7 w-48 min-w-0 rounded-md px-2 font-mono text-xs"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy || !branch.trim()} onClick={create}>
          Create Branch Here
        </Button>
        <Button size="sm" variant="destructive" className="whitespace-nowrap" disabled={busy} onClick={onReset}>
          Reset Local to Here
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
