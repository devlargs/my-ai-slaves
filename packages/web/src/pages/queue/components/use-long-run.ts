import { useState } from "react";
import { ApiRequestError, api } from "@/lib/api";

export interface LongRunState {
  busy: boolean;
  error: string | null;
  keepRunning: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
}

/** The long-run question's answers and Resume for a task you paused; a failure (other than a signed-out 401) is kept to show. */
export function useLongRun(taskId: string): LongRunState {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (call: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await call();
    } catch (e) {
      if (!(e instanceof ApiRequestError && e.status === 401)) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return {
    busy,
    error,
    keepRunning: () => run(() => api.keepRunning(taskId)),
    pause: () => run(() => api.pauseTask(taskId, true)),
    resume: () => run(() => api.pauseTask(taskId, false)),
  };
}
