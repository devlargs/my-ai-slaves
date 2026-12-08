import type { RunningScript, ServerMessage } from "@my-ai-slaves/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useStore, ws } from "@/lib/store";
import { isWindowActive, onWindowActive } from "@/lib/window-active";
import { PORTS_REFRESH_MS } from "@/pages/scripts/scripts.types";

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
