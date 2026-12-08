import type { Repo, Settings } from "@my-ai-slaves/shared";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { DEFAULT_COMMITTER } from "../repos.types";
import { committerText, pickedCommitter } from "../repos.utils";

interface CommitterEditorProps {
  repo: Repo;
  onSave: (body: { committerId: string | null }) => Promise<unknown>;
}

/** Author + committer for every commit on this repo's tasks: one of the committers saved in Settings. */
export function CommitterEditor({ repo, onSave }: CommitterEditorProps) {
  const { data: settings } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const committers = settings?.committers ?? [];
  const fallback = committers.find((c) => c.id === settings?.defaultCommitterId);
  // A deleted committer falls back to the default, same as the server does.
  const picked = pickedCommitter(committers, repo.committerId, DEFAULT_COMMITTER);

  return (
    <div className="flex flex-col gap-1.5">
      <Label>Commit as</Label>
      <Select
        aria-label="Commit as"
        value={picked}
        disabled={!settings}
        onValueChange={(v) => void onSave({ committerId: v === DEFAULT_COMMITTER ? null : v })}
        options={[
          {
            value: DEFAULT_COMMITTER,
            label: fallback ? `Default: ${committerText(fallback)}` : "Default: your git config",
          },
          ...committers.map((c) => ({ value: c.id, label: committerText(c) })),
        ]}
      />
      <span className="text-[11px] text-muted-foreground">
        Author and committer of every commit on this repo&apos;s tasks. Add or change committers and the default in{" "}
        <a href="#/settings" className="text-signal-ink hover:underline">
          Settings
        </a>
        .
      </span>
    </div>
  );
}
