import { api, attempt } from "@/lib/api";
import { setAccounts } from "@/lib/store";

/** Reloads the accounts into the store (after a login, check, limit clear or delete). */
export async function refreshAccounts(): Promise<void> {
  const accounts = await attempt(api.getAccounts());
  if (accounts) setAccounts(accounts);
}
