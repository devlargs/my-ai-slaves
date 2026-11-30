import type { RunningScript, ServerMessage } from "@my-ai-slaves/shared";
import { ChevronRightIcon, ExternalLinkIcon, Loader2Icon, RefreshCwIcon, ServerIcon, SquareIcon, TerminalIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { ScriptOutput, useScriptRuns } from "@/components/repo-scripts";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";
import { useStore, ws } from "@/lib/store";
import { cn, formatTime } from "@/lib/utils";
import { isWindowActive, onWindowActive } from "@/lib/window-active";

/** How often the ports are read again while the page is open in the active window (a dev server opens one a little after it starts). */
const PORTS_REFRESH_MS = 5000;

/**
 * Every repo script running right now, fetched again whenever one starts or ends (the `scripts` topic).
 * With `ports`, each one's listening ports are read too, and again every few seconds while the window is the active one.
 */
export function useRunningScripts(ports: boolean): { scripts: RunningScript[] | null; reload: () => Promise<void> } {
  const [scripts, setScripts] = useState<RunningScript[] | null>(null);
  const connected = useStore((s) => s.connected);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const res = await api.runningScripts(ports);
      if (mine === seq.current) setScripts(res.scripts);
    } catch {
      // keep the last list
    }
  }, [ports]);

  useEffect(() => {
    if (!connected) return;
    void reload();
    const off = ws.addListener((msg: ServerMessage) => {
      if (msg.type === "scripts.changed") void reload();
    });
    const unsubscribe = ws.subscribeScripts();
    return () => {
      off();
      unsubscribe();
    };
  }, [connected, reload]);

  const any = (scripts?.length ?? 0) > 0;
  useEffect(() => {
    if (!ports || !any || !connected) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      timer ??= setInterval(() => void reload(), PORTS_REFRESH_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (isWindowActive()) start();
    const off = onWindowActive((active) => {
      if (active) {
        void reload();
        start();
      } else stop();
    });
    return () => {
      off();
      stop();
    };
  }, [ports, any, connected, reload]);

  return { scripts, reload };
}

export function ScriptsPage() {
  const { scripts, reload } = useRunningScripts(true);
  const [open, setOpen] = useState<string | null>(null);
  const [stopping, setStopping] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);

  const stop = async (s: RunningScript) => {
    setStopping((prev) => new Set(prev).add(s.id));
    await attempt(api.stopRepoScript(s.repoId, s.script));
    setStopping((prev) => {
      const next = new Set(prev);
      next.delete(s.id);
      return next;
    });
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-5 lg:px-8 lg:py-8">
      <PageHeader
        title="Running Scripts"
        description="The repo scripts started from the Repos page that are running now, and the ports they listen on."
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await reload();
              setRefreshing(false);
            }}
          >
            <RefreshCwIcon className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        }
      />

      {scripts === null ? (
        <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Loader2Icon className="size-3.5 animate-spin" /> Loading…
        </span>
      ) : scripts.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-rule px-6 py-12 text-center">
          <TerminalIcon className="size-5 text-muted-foreground" />
          <p className="text-[13px] text-ink-2">No scripts are running.</p>
          <p className="max-w-sm text-[12px] text-muted-foreground">
            Start one from a repo&apos;s Scripts on the{" "}
            <a href="#/repos" className="text-signal-ink underline underline-offset-2 hover:no-underline">
              Repos
            </a>{" "}
            page.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {scripts.map((s) => (
            <ScriptRow
              key={s.id}
              script={s}
              expanded={open === s.id}
              onToggle={() => setOpen((cur) => (cur === s.id ? null : s.id))}
              stopping={stopping.has(s.id)}
              onStop={() => void stop(s)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ScriptRow({
  script: s,
  expanded,
  onToggle,
  stopping,
  onStop,
}: {
  script: RunningScript;
  expanded: boolean;
  onToggle: () => void;
  stopping: boolean;
  onStop: () => void;
}) {
  return (
    <div className="rounded-lg border border-rule bg-surface">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={`Output of ${s.commandLine} in ${s.repoName}`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          <ChevronRightIcon
            className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-90")}
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-mono text-[12.5px] text-ink">{s.commandLine}</span>
            <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <span className="truncate">{s.repoName}</span>
              {s.host && (
                <span className="flex shrink-0 items-center gap-1" title={`Runs on ${s.host}`}>
                  <ServerIcon className="size-3" /> {s.host}
                </span>
              )}
              <span className="shrink-0">· since {formatTime(s.startedAt)}</span>
            </span>
          </span>
        </button>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Ports script={s} />
          <Badge variant="signal" className="shrink-0">
            <Loader2Icon className="pause-when-inactive size-3 animate-spin" /> running
          </Badge>
          <a href={`#/repos?repo=${encodeURIComponent(s.repoId)}`} className={buttonVariants({ size: "sm", variant: "ghost" })}>
            Repo
          </a>
          <Button size="sm" variant="outline" disabled={stopping} onClick={onStop}>
            {stopping ? <Loader2Icon className="animate-spin" /> : <SquareIcon />} Stop
          </Button>
        </div>
      </div>
      {expanded && <RunOutput repoId={s.repoId} script={s.script} />}
    </div>
  );
}

/** The ports it listens on: links to http://localhost:<port> for a script on this computer. */
function Ports({ script: s }: { script: RunningScript }) {
  if (s.ports === null) {
    return (
      <span className="text-[11.5px] text-muted-foreground" title="The ports couldn't be read">
        port unknown
      </span>
    );
  }
  if (s.ports.length === 0) return <span className="text-[11.5px] text-muted-foreground">no port</span>;
  return (
    <>
      {s.ports.map((port) =>
        s.host ? (
          <Badge key={port} variant="outline" className="num shrink-0 font-mono" title={`Port ${port} on ${s.host}`}>
            :{port}
          </Badge>
        ) : (
          <a
            key={port}
            href={`http://localhost:${port}`}
            target="_blank"
            rel="noreferrer"
            title={`Open http://localhost:${port}`}
            className="num inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-rule px-2 font-mono text-[11px] text-ink-2 hover:border-signal hover:text-signal-ink"
          >
            :{port} <ExternalLinkIcon className="size-3" />
          </a>
        ),
      )}
    </>
  );
}

/** The run's live output (only while its row is open). */
function RunOutput({ repoId, script }: { repoId: string; script: string }) {
  const runs = useScriptRuns(repoId, true);
  return <ScriptOutput output={runs[script]?.output ?? ""} />;
}
