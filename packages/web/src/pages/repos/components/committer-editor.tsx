import type { Repo, Settings } from "@my-ai-slaves/shared";
import { Select } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { DEFAULT_COMMITTER } from "../repos.types";
import { committerText, pickedCommitter } from "../repos.utils";
import { RepoSettingRow } from "./repo-setting-row";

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
    <RepoSettingRow
      label="Commit as"
      hint={
        <>
          Author of every commit on this repo&apos;s tasks. Change the choices in{" "}
          <a href="#/settings" className="text-signal-ink hover:underline">
            Settings
          </a>
          .
        </>
      }
    >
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
    </RepoSettingRow>
  );
}
