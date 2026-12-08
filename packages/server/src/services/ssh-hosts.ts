import type { SshHosts } from "@my-ai-slaves/shared";
import { listRemoteHosts } from "../remote/hosts";
import { assertHost, setSshAliases } from "../remote/machine";
import type { DataStores } from "../storage/data-stores";
import { hiddenHere } from "./visibility";

/**
 * A repo's or subscription's `host` is the ~/.ssh/config alias of the computer that added it. A data
 * folder (or cloud sync) shared by a Mac and a PC can see the same server under two names: the PC
 * maps the Mac's `dev` to its own `tinsel.dev` here, kept in this computer's `ssh-hosts.json` only.
 */

/** Read this computer's names into machine.ts, so every ssh command uses them. */
export async function applySshAliases(stores: Pick<DataStores, "sshHosts">): Promise<void> {
  setSshAliases((await stores.sshHosts.read()).aliases);
}

/** The saved hosts in use (by shown repos and subscriptions) and what each is called here. */
export async function readSshHosts(
  stores: Pick<DataStores, "sshHosts" | "repos" | "accounts">,
  options: { sshConfig?: string } = {},
): Promise<SshHosts> {
  const [{ aliases }, { repos }, { accounts }, local] = await Promise.all([
    stores.sshHosts.read(),
    stores.repos.read(),
    stores.accounts.read(),
    listRemoteHosts({ sshConfig: options.sshConfig, editorStorageDirs: [] }),
  ]);
  const inConfig = local.map((h) => ({ host: h.host, hostname: h.hostname }));
  const known = new Set(inConfig.map((h) => h.host));
  const used = new Map<string, string[]>();
  const use = (host: string | null | undefined, name: string) => {
    if (!host) return;
    const names = used.get(host) ?? [];
    names.push(name);
    used.set(host, names);
  };
  for (const r of repos) if (!hiddenHere(r)) use(r.host, r.name);
  for (const a of accounts) if (!a.hidden) use(a.host, a.label);
  return {
    hosts: [...used].map(([host, usedBy]) => ({ host, alias: aliases[host] ?? null, inConfig: known.has(host), usedBy })),
    local: inConfig,
  };
}

/** Set (or clear, with null or the same name) what `host` is called on this computer. */
export async function setSshAlias(stores: Pick<DataStores, "sshHosts">, host: string, alias: string | null): Promise<void> {
  assertHost(host);
  if (alias) assertHost(alias);
  const next = await stores.sshHosts.update((file) => {
    if (!alias || alias === host) delete file.aliases[host];
    else file.aliases[host] = alias;
  });
  setSshAliases(next.aliases);
}
