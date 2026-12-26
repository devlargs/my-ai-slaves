import type { ServerMessage } from "@my-ai-slaves/shared";
import { useEffect, useRef, useState } from "react";
import type { TerminalStatus } from "@/components/repo-terminal/repo-terminal.types";
import type { TerminalScreen } from "@/components/repo-terminal/xterm";
import { api } from "@/lib/api";
import { ws } from "@/lib/store";

export interface RepoTerminalModel {
  /** The element the terminal is drawn in. */
  setHost: (el: HTMLElement | null) => void;
  status: TerminalStatus;
  exitCode: number | null;
  error: string | null;
  /** End or Start again is waiting on the server. */
  busy: boolean;
  end: () => Promise<void>;
  startAgain: () => Promise<void>;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A repo's terminal while its element is on the page: joins the running shell, or starts one. */
export function useRepoTerminal(repoId: string): RepoTerminalModel {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<TerminalStatus>("starting");
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const screenRef = useRef<TerminalScreen | null>(null);

  useEffect(() => {
    if (!host) return;
    let gone = false;
    const cleanups: (() => void)[] = [];
    setStatus("starting");
    setError(null);

    const open = async () => {
      const { openScreen } = await import("@/components/repo-terminal/xterm");
      if (gone) return;
      const screen = await openScreen(host, {
        onInput: (data) => ws.send({ type: "terminal.input", repoId, data }),
        onResize: (size) => ws.send({ type: "terminal.resize", repoId, ...size }),
      });
      if (gone) return screen.dispose();
      screenRef.current = screen;
      cleanups.push(() => screen.dispose());

      // The first answer says whether a shell is running already. Starting one only after it means every
      // byte of a new shell arrives live, so what it asks the terminal at startup gets its answer.
      let joined = false;
      const onMessage = (msg: ServerMessage) => {
        if (!("repoId" in msg) || msg.repoId !== repoId) return;
        if (msg.type === "terminal.output") screen.write(msg.chunk);
        else if (msg.type === "terminal.closed") setStatus("closed");
        else if (msg.type === "terminal.ended") {
          setStatus("ended");
          setExitCode(msg.exitCode);
        } else if (msg.type === "terminal.replay") {
          const first = !joined;
          joined = true;
          if (msg.terminal?.running) {
            screen.replay(msg.terminal.output);
            setStatus("running");
            setError(null);
            ws.send({ type: "terminal.resize", repoId, ...screen.size() });
            screen.focus();
          } else if (first) {
            api.startRepoTerminal(repoId, screen.size()).catch((e) => {
              if (gone) return;
              setStatus("ended");
              setExitCode(null);
              setError(messageOf(e));
            });
          } else {
            // Reconnected to a server that was restarted: its terminals are gone.
            setStatus("ended");
            setExitCode(msg.terminal?.exitCode ?? null);
          }
        }
      };
      cleanups.push(ws.addListener(onMessage), ws.subscribeRepoTerminal(repoId));
    };
    open().catch((e) => {
      if (gone) return;
      setStatus("ended");
      setError(messageOf(e));
    });

    return () => {
      gone = true;
      screenRef.current = null;
      for (const cleanup of cleanups) cleanup();
    };
  }, [host, repoId]);

  const request = async (send: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await send();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return {
    setHost,
    status,
    exitCode,
    error,
    busy,
    end: () => request(() => api.stopRepoTerminal(repoId)),
    startAgain: () => request(() => api.startRepoTerminal(repoId, screenRef.current?.size() ?? { cols: 80, rows: 24 })),
  };
}
