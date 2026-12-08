import type { ScriptRun, ServerMessage } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { appendChunks, updatedRun } from "@/components/repo-scripts/repo-scripts.utils";
import { ws } from "@/lib/store";
import { isWindowActive } from "@/lib/window-active";

/**
 * The latest run of each script of a repo, kept live over the WebSocket while `active`. New output
 * is applied 10 times a second in the active window, once a second otherwise.
 */
export function useScriptRuns(repoId: string, active: boolean): Record<string, ScriptRun> {
  const [runs, setRuns] = useState<Record<string, ScriptRun>>({});
  useEffect(() => {
    if (!active) return;
    const pending = new Map<string, string>(); // runId → output not yet applied
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      if (!pending.size) return;
      const chunks = new Map(pending);
      pending.clear();
      setRuns((prev) => appendChunks(prev, chunks));
    };
    const off = ws.addListener((msg: ServerMessage) => {
      if (!("repoId" in msg) || msg.repoId !== repoId) return;
      if (msg.type === "scripts.closed") {
        // The repo was hidden: its runs (and their output) are no longer shown.
        pending.clear();
        setRuns({});
      } else if (msg.type === "scripts.replay") {
        pending.clear();
        setRuns(Object.fromEntries(msg.runs.map((r) => [r.script, r])));
      } else if (msg.type === "script.updated") {
        flush();
        setRuns((prev) => updatedRun(prev, msg.run));
      } else if (msg.type === "script.output") {
        pending.set(msg.runId, (pending.get(msg.runId) ?? "") + msg.chunk);
        timer ??= setTimeout(flush, isWindowActive() ? 100 : 1000);
      }
    });
    const unsubscribe = ws.subscribeRepoScripts(repoId);
    return () => {
      off();
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [repoId, active]);
  return runs;
}
