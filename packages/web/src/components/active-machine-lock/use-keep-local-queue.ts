import { useState } from "react";
import { errorText } from "@/components/active-machine-lock/active-machine-lock.utils";
import { api } from "@/lib/api";
import { setCloudStatus } from "@/lib/store";

export interface KeepLocalQueue {
  busy: boolean;
  error: string | null;
  keepThisCopy: () => Promise<void>;
}

/** "Use this copy anyway": stop waiting for the other computer's queue changes. */
export function useKeepLocalQueue(): KeepLocalQueue {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keepThisCopy = async () => {
    setBusy(true);
    setError(null);
    try {
      setCloudStatus(await api.cloudUseLocalQueue());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, keepThisCopy };
}
