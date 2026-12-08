import { ChevronRightIcon, Loader2Icon } from "lucide-react";
import type { ReactElement } from "react";
import { ScriptRow } from "@/components/repo-scripts/components/script-row";
import { useRepoScripts } from "@/components/repo-scripts/use-repo-scripts";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface RepoScriptsPanelProps {
  repoId: string;
  active: boolean;
}

/**
 * The scripts of a repo's package.json (`npm run dev`, …): run one in the repo's folder, watch its
 * output, stop it. Only loads and listens while the repo is expanded (`active`).
 */
export function RepoScriptsPanel({ repoId, active }: RepoScriptsPanelProps): ReactElement {
  const { data, loading, error, runs, open, setOpenFor, busy, sectionOpen, setSectionOpen, run, stop, scripts, pm, runningCount } =
    useRepoScripts(repoId, active);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <button
        type="button"
        aria-expanded={sectionOpen}
        onClick={() => setSectionOpen((v) => !v)}
        className="-mx-1 flex min-w-0 cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-paper-2/60"
      >
        <ChevronRightIcon
          className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", sectionOpen && "rotate-90")}
        />
        <span className="text-xs font-medium text-ink-2">Scripts</span>
        {scripts.length > 0 && <span className="num text-[11px] text-muted-foreground">{scripts.length}</span>}
        {runningCount > 0 && (
          <Badge variant="signal" className="shrink-0">
            {runningCount} running
          </Badge>
        )}
      </button>
      {sectionOpen && (
        <>
          <p className="text-[11px] leading-snug text-muted-foreground">
            From the repo&apos;s package.json. Runs in the repo&apos;s folder{data ? <> with {pm}</> : null}; stops when the app quits.
          </p>

          {!data && loading && (
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2Icon className="size-3 animate-spin" /> Reading package.json…
            </span>
          )}
          {error && !data && <span className="text-[11px] text-danger-ink">{error}</span>}
          {data && !data.found && <span className="text-[11px] text-muted-foreground">No package.json at the repo&apos;s root.</span>}
          {data?.found && scripts.length === 0 && (
            <span className="text-[11px] text-muted-foreground">package.json has no scripts.</span>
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
        </>
      )}
    </div>
  );
}
