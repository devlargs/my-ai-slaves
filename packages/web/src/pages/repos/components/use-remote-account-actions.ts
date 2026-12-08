import type { AccountView, ProviderId, Repo } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api, attempt } from "@/lib/api";
import { useStore } from "@/lib/store";
import { missingProviders, remoteAccountLabel } from "../repos.utils";

export interface RemoteAccountActionsState {
  host: string;
  onHost: AccountView[];
  missing: ProviderId[];
  /** The provider whose account is being created. */
  busy: string | null;
  add: (provider: ProviderId) => Promise<void>;
}

export function useRemoteAccountActions(repo: Repo, onAdded: (accountId: string) => void): RemoteAccountActionsState {
  const accounts = useStore((s) => s.accounts);
  const host = repo.host as string;
  const onHost = accounts.filter((a) => a.host === host);
  const missing = missingProviders(onHost);
  const [busy, setBusy] = useState<string | null>(null);

  const add = async (provider: ProviderId) => {
    const label = remoteAccountLabel(host, provider, accounts);
    setBusy(provider);
    const account = await attempt(api.createAccount({ label, provider, host }));
    setBusy(null);
    if (account) onAdded(account.id);
  };

  return { host, onHost, missing, busy, add };
}
