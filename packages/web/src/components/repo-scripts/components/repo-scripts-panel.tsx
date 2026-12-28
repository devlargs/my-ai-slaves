import { Loader2Icon } from "lucide-react";
import type { ReactElement } from "react";
import { ScriptRow } from "@/components/repo-scripts/components/script-row";
import type { RepoScriptsModel } from "@/components/repo-scripts/use-repo-scripts";

export interface RepoScriptsPanelProps {
  /** From `useRepoScripts`: the caller shows the counts too. */
  model: RepoScriptsModel;
}

/**
 * The scripts of a repo's package.json (`npm run dev`, …): run one in the repo's folder, watch its
 * output, stop it.
 */
export function RepoScriptsPanel({ model }: RepoScriptsPanelProps): ReactElement {
  const { data, loading, error, runs, open, setOpenFor, busy, run, stop, scripts, pm } = model;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="mb-1 text-xs leading-relaxed text-muted-foreground">
        From the repo&apos;s package.json. Runs in the repo&apos;s folder{data ? <> with {pm}</> : null}; stops when the app quits.
      </p>

      {!data && loading && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2Icon className="size-3 animate-spin" /> Reading package.json…
        </span>
      )}
      {error && !data && <span className="text-xs text-danger-ink">{error}</span>}
      {data && !data.found && <span className="text-xs text-muted-foreground">No package.json at the repo&apos;s root.</span>}
      {data?.found && scripts.length === 0 && (
        <span className="text-xs text-muted-foreground">package.json has no scripts.</span>
      )}

      {scripts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {scripts.map((s) => (
            <ScriptRow
              key={s.name}
              script={s}
              pm={pm}
              run={runs[s.name]}
              outputOpen={open.has(s.name)}
              busy={busy === s.name}
              onToggleOutput={() => setOpenFor(s.name, !open.has(s.name))}
              onRun={() => void run(s.name)}
              onStop={() => void stop(s.name)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
