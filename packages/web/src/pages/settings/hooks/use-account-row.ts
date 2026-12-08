import type { AccountView } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api, attempt } from "@/lib/api";
import { refreshAccounts } from "./refresh-accounts";

export interface AccountRowState {
  checking: boolean;
  check: () => Promise<void>;
  clearLimit: () => Promise<void>;
  remove: () => Promise<void>;
}

export function useAccountRow(account: AccountView): AccountRowState {
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    await attempt(api.checkAccount(account.id));
    await refreshAccounts();
    setChecking(false);
  };

  const clearLimit = async () => {
    await attempt(api.clearLimit(account.id));
    await refreshAccounts();
  };

  const remove = async () => {
    await attempt(api.deleteAccount(account.id));
    await refreshAccounts();
  };

  return { checking, check, clearLimit, remove };
}
