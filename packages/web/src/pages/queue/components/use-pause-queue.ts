import { useState } from "react";
import { ApiRequestError, api } from "@/lib/api";
import { setQueuePaused, useStore } from "@/lib/store";

export interface PauseQueueState {
  paused: boolean;
  busy: boolean;
  error: string | null;
  toggle: () => Promise<void>;
}

/** Pauses the whole queue or resumes it; a failure (other than a signed-out 401) is kept to show. */
export function usePauseQueue(): PauseQueueState {
  const paused = useStore((s) => s.queuePaused);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      setQueuePaused((await api.pauseQueue(!paused)).paused);
    } catch (e) {
      if (!(e instanceof ApiRequestError && e.status === 401)) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { paused, busy, error, toggle };
}
