import type { CloudLock, CloudStatus } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import type { LockAction } from "@/components/active-machine-lock/active-machine-lock.types";
import { errorText } from "@/components/active-machine-lock/active-machine-lock.utils";
import { api } from "@/lib/api";
import { openTaskInQueue } from "@/lib/open-task";
import { setCloudStatus, useStore } from "@/lib/store";

export interface ActiveMachineLockModel {
  cloud: CloudStatus | null;
  lock: CloudLock | undefined;
  locked: boolean;
  catchingUp: CloudLock["catchingUp"];
  watching: boolean;
  setWatching: (watching: boolean) => void;
  confirming: boolean;
  setConfirming: (confirming: boolean) => void;
  busy: LockAction | null;
  error: string | null;
  call: (kind: LockAction) => Promise<void>;
  takeOver: () => void;
  /** Watch this machine's running tasks read-only, the first one open. */
  watch: () => void;
}

/** The cloud lock's state, and Take over here / Sign out / Watch them read-only. */
export function useActiveMachineLock(): ActiveMachineLockModel {
  const cloud = useStore((s) => s.cloud);
  const lock = cloud?.lock;
  const locked = lock?.locked === true;
  const catchingUp = !locked ? (lock?.catchingUp ?? null) : null;
  const [watching, setWatching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<LockAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The socket sends the status on connect; fetch it once too, so a locked machine never shows unlocked.
  useEffect(() => {
    if (!cloud) void api.cloudStatus().then(setCloudStatus).catch(() => {});
  }, [cloud]);

  useEffect(() => {
    if (locked) return;
    setWatching(false);
    setConfirming(false);
    setError(null);
  }, [locked]);

  const call = async (kind: LockAction) => {
    setBusy(kind);
    setError(null);
    try {
      setCloudStatus(await (kind === "take-over" ? api.cloudTakeOver() : api.cloudSignOut()));
      setConfirming(false);
    } catch (e) {
      setError(errorText(e));
      // Lost to another machine: show who is active now.
      void api.cloudStatus().then(setCloudStatus).catch(() => {});
    } finally {
      setBusy(null);
    }
  };

  const takeOver = () => {
    // Tasks still running on the active machine: say they'll finish there first.
    if ((lock?.active?.runningTasks ?? 0) > 0 && !confirming) setConfirming(true);
    else void call("take-over");
  };

  const watch = () => {
    setWatching(true);
    const first = lock?.running[0];
    if (first) openTaskInQueue(first.id);
  };

  return {
    cloud,
    lock,
    locked,
    catchingUp,
    watching,
    setWatching,
    confirming,
    setConfirming,
    busy,
    error,
    call,
    takeOver,
    watch,
  };
}
