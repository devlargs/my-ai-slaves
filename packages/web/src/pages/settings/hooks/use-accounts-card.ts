import type { AccountView, ProviderId, RepoView } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { mergeShownOrder, usedAccountIds } from "@/lib/account-usage";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { getState, setAccounts, useStore } from "@/lib/store";
import { THIS_MAC } from "../settings.types";
import { defaultLabelForHost, hasAccountOn, isValidLabel } from "../settings.utils";
import { refreshAccounts } from "./refresh-accounts";

export interface AccountsCardState {
  accounts: AccountView[];
  shown: AccountView[];
  unusedCount: number;
  showUnused: boolean;
  toggleUnused: () => void;
  loginFor: string | null;
  setLoginFor: (id: string | null) => void;
  closeLogin: () => void;
  label: string;
  setLabel: (label: string) => void;
  labelValid: boolean;
  provider: ProviderId;
  setProvider: (provider: ProviderId) => void;
  runsOn: string;
  pickRunsOn: (value: string) => void;
  hosts: string[];
  remoteHost: string | null;
  hasCursor: boolean;
  hasGemini: boolean;
  busy: boolean;
  create: () => Promise<void>;
  reorder: (shownIds: string[]) => Promise<void>;
}

export function useAccountsCard(): AccountsCardState {
  const accounts = useStore((s) => s.accounts);
  const [loginFor, setLoginFor] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [provider, setProvider] = useState<ProviderId>("claude-code");
  const [runsOn, setRunsOn] = useState<string>(THIS_MAC);
  const [hosts, setHosts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Accounts no usable repo chains are folded; ones added here stay shown.
  const { data: repos } = useApi<RepoView[]>(() => api.getRepos(), [], "repos");
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  const [showUnused, setShowUnused] = useState(false);
  const used = usedAccountIds(
    accounts.map((a) => a.id),
    repos,
    added,
  );
  const unusedCount = accounts.length - used.size;
  const shown = showUnused ? accounts : accounts.filter((a) => used.has(a.id));
  const remoteHost = runsOn === THIS_MAC ? null : runsOn;
  // This Mac: one Cursor and one Gemini account (each keeps one login in the keychain). A host: one account per CLI
  // (it uses the server's login).
  const hasCursor = hasAccountOn(accounts, remoteHost, "cursor-agent");
  const hasGemini = hasAccountOn(accounts, remoteHost, "antigravity");

  useEffect(() => {
    void api
      .getRemoteHosts()
      .then((list) => setHosts(list.map((h) => h.host)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if ((hasCursor && provider === "cursor-agent") || (hasGemini && provider === "antigravity")) setProvider("claude-code");
  }, [hasCursor, hasGemini, provider]);

  const labelValid = isValidLabel(label);

  const create = async () => {
    if (!labelValid) return;
    setBusy(true);
    const account = await attempt(api.createAccount({ label, provider, host: remoteHost }));
    setBusy(false);
    if (account) {
      setLabel("");
      setAdded((prev) => new Set([...prev, account.id]));
      await refreshAccounts();
      // Remote accounts use the server's existing login; local ones log in now.
      if (!account.host) setLoginFor(account.id);
    }
  };

  const reorder = async (shownIds: string[]) => {
    const previous = getState().accounts;
    const byId = new Map(previous.map((a) => [a.id, a]));
    const ids = mergeShownOrder(
      previous.map((a) => a.id),
      shownIds,
    );
    setAccounts(ids.map((id) => byId.get(id)).filter((a): a is AccountView => Boolean(a)));
    if ((await attempt(api.orderAccounts(ids))) === undefined) setAccounts(previous);
  };

  const pickRunsOn = (v: string) => {
    setRunsOn(v);
    if (v !== THIS_MAC && !label) setLabel(defaultLabelForHost(v));
  };

  const closeLogin = () => {
    setLoginFor(null);
    void refreshAccounts();
  };

  return {
    accounts,
    shown,
    unusedCount,
    showUnused,
    toggleUnused: () => setShowUnused((v) => !v),
    loginFor,
    setLoginFor,
    closeLogin,
    label,
    setLabel,
    labelValid,
    provider,
    setProvider,
    runsOn,
    pickRunsOn,
    hosts,
    remoteHost,
    hasCursor,
    hasGemini,
    busy,
    create,
    reorder,
  };
}
