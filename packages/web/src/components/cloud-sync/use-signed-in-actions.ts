import { useState } from "react";
import type { SignedInAction } from "@/components/cloud-sync/cloud-sync.types";
import { runCloud } from "@/components/cloud-sync/use-cloud";
import { api } from "@/lib/api";

export interface SignedInActions {
  busy: SignedInAction | null;
  error: string | null;
  act: (kind: SignedInAction) => Promise<void>;
}

/** Sync now / Sign out. */
export function useSignedInActions(): SignedInActions {
  const [busy, setBusy] = useState<SignedInAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (kind: SignedInAction) => {
    setBusy(kind);
    setError(await runCloud(kind === "sync" ? api.cloudSync : api.cloudSignOut));
    setBusy(null);
  };
  return { busy, error, act };
}
