import { mkdir, rm } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import {
  type Account,
  AccountLabel,
  type AccountView,
  formatLocalIso,
  PROVIDER_SHORT_NAMES,
  type ProviderId,
  SINGLE_LOGIN_PROVIDERS,
  type UsageLimits,
} from "@my-ai-slaves/shared";
import type { AdapterRegistry } from "../providers";
import { clearStaleClaudeLocks } from "../providers/claude-code/stale-locks";
import { runToCompletion } from "../providers/spawn";
import { assertHost, THIS_MACHINE } from "../remote/machine";
import type { AccountContext } from "../providers/types";

import type { DataStores } from "../storage/data-stores";
import { effectiveStatus } from "./account-router";
import { badRequest, type Broadcaster, conflict, notFound } from "./common";
import { reorderWithin } from "./visibility";

/** A server's own command for each CLI (servers often only have Cursor's older `cursor-agent` name). */
const REMOTE_BINARY: Record<ProviderId, string> = { "claude-code": "claude", "cursor-agent": "cursor-agent", antigravity: "agy" };

/** Why a CLI allows one local account, in the words the refusals use. */
const SINGLE_LOGIN_WHY: Partial<Record<ProviderId, string>> = {
  "cursor-agent": "the Cursor CLI keeps its login in one place under a fixed name",
  antigravity: "the Antigravity CLI keeps its Google login in the system keyring under a fixed name",
};

const singleLogin = (provider: ProviderId) => SINGLE_LOGIN_PROVIDERS.includes(provider);

/** What cloud sync carries for an account: metadata only, never its login or its status here. */
export interface SyncedAccountFields {
  id: string;
  label: string;
  provider: ProviderId;
  host: string | null;
  binary: string | null;
  hidden: boolean;
  createdAt?: string;
}

export class AccountService {
  /** Last status-check result per account (email/plan stay in memory, never written to accounts.json). */
  private readonly authInfo = new Map<string, { email: string | null; plan: string | null }>();
  /** Accounts being deleted right now: the scheduler doesn't start a run on them. */
  private readonly removing = new Set<string>();
  /** Each account's last reported usage windows (usage-limits.json, loaded by loadUsageLimits). */
  private readonly usageLimits = new Map<string, UsageLimits>();
  /** The task running (or starting) on an account, if any (set by the queue). */
  private taskUsing: (accountId: string) => string | null = () => null;
  /** Every task running (or starting) on an account (set by the queue). */
  private tasksUsing: (accountId: string) => string[] = () => [];

  constructor(
    private readonly stores: DataStores,
    private readonly adapters: AdapterRegistry,
    private readonly broadcaster: Broadcaster,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Local accounts: their isolated CLI config folder. Remote accounts (server's own login): null. */
  configDirOf(account: Account): string | null {
    if (account.host || !account.configDir) return null;
    if (isAbsolute(account.configDir)) return account.configDir;
    // Relative: inside this data folder's cli-config/, wherever the data folder lives. Older entries
    // were written relative to the project (".data/cli-config/<label>"); they resolve the same way.
    // Split on both separators: an account added on a PC (`cli-config\work`) in a folder shared with a Mac.
    return join(this.stores.paths.cliConfigDir, account.configDir.split(/[\\/]/).pop() || basename(account.configDir));
  }

  /**
   * What a CLI command for this account needs, with its config folder created: login, status and
   * logout run *in* that folder, and Windows won't start a process in a missing one. It is missing
   * whenever the folder isn't from this computer: a data folder first used on a Mac keeps a PC's
   * logins in `.data/windows/cli-config/` (and the other way round), a synced account, a restored
   * backup. The only way to get a context, so no command can skip this.
   */
  async context(account: Account): Promise<AccountContext> {
    const configDir = this.configDirOf(account);
    if (configDir) await mkdir(configDir, { recursive: true });
    return { account, configDir };
  }

  toView(account: Account): AccountView {
    const now = this.now();
    const status = effectiveStatus(account, now);
    const seconds =
      status === "limited" && account.limitedUntil
        ? Math.max(0, Math.round((new Date(account.limitedUntil).getTime() - now.getTime()) / 1000))
        : null;
    const info = this.authInfo.get(account.id);
    return {
      ...account,
      status,
      secondsUntilAvailable: seconds,
      email: info?.email ?? null,
      plan: info?.plan ?? null,
      usageLimits: this.usageLimits.get(account.id) ?? null,
    };
  }

  /** Reads `usage-limits.json` into memory (startup), so toView stays synchronous. */
  async loadUsageLimits(): Promise<void> {
    const { accounts } = await this.stores.usageLimits.read();
    this.usageLimits.clear();
    for (const [id, limits] of Object.entries(accounts)) this.usageLimits.set(id, limits);
  }

  /**
   * A run reported the account's usage windows: kept (memory + usage-limits.json) and pushed to the page.
   * An unchanged report (same percentages and reset times) writes nothing.
   */
  async recordUsageLimits(id: string, limits: UsageLimits): Promise<void> {
    const before = this.usageLimits.get(id);
    const same = (a: UsageLimits["session"], b: UsageLimits["session"]) =>
      a?.utilization === b?.utilization && a?.resetsAt === b?.resetsAt;
    this.usageLimits.set(id, limits);
    if (before && same(before.session, limits.session) && same(before.weekly, limits.weekly)) return;
    await this.stores.usageLimits.update((f) => {
      f.accounts[id] = limits;
    });
    await this.publish();
  }

  /** accounts.json's accounts, each with `blocked` filled in from cloud.json (where sync keeps it). */
  async listRaw(): Promise<Account[]> {
    const [{ accounts }, { blockedAccounts }] = await Promise.all([this.stores.accounts.read(), this.stores.cloud.read()]);
    for (const a of accounts) a.blocked = blockedAccounts[a.id] ?? a.blocked ?? null;
    return accounts;
  }

  /** What the app shows: every account except the hidden ones (Settings → Security). */
  async list(): Promise<AccountView[]> {
    return (await this.listRaw()).filter((a) => !a.hidden).map((a) => this.toView(a));
  }

  /** Hide or show an account. Its login is left alone; while hidden, every chain skips it. */
  async setHidden(id: string, hidden: boolean): Promise<void> {
    await this.patch(id, (a) => {
      a.hidden = hidden;
    });
  }

  async get(id: string): Promise<Account> {
    const account = (await this.listRaw()).find((a) => a.id === id);
    if (!account) throw notFound(`No account "${id}".`);
    return account;
  }

  /** An account the app may show: a hidden one (Settings → Security) answers like one that doesn't exist. */
  async getShown(id: string): Promise<Account> {
    const account = await this.get(id);
    if (account.hidden) throw notFound(`No account "${id}".`);
    return account;
  }

  async publish(): Promise<void> {
    this.broadcaster.accountsUpdated(await this.list());
  }

  /**
   * Local accounts get their own CLI config folder. A remote account (host set) runs on that SSH
   * host with the server's own login, so there is one per CLI per host and no folder here.
   */
  async create(label: string, provider: ProviderId, host: string | null = null): Promise<AccountView> {
    const parsed = AccountLabel.safeParse(label);
    if (!parsed.success) throw badRequest(`Invalid label: ${parsed.error.issues[0]?.message}`);
    if (host) {
      try {
        assertHost(host);
      } catch (e) {
        throw badRequest((e as Error).message);
      }
    }
    const accounts = await this.listRaw();
    // Worded the same whether the taken name is shown or hidden, so it never tells a hidden one exists.
    if (accounts.some((a) => a.id === label)) throw conflict(`The name "${label}" is already taken. Pick another one.`);
    const cli = PROVIDER_SHORT_NAMES[provider];
    if (host && accounts.some((a) => a.host === host && a.provider === provider)) {
      throw conflict(`${host} already has a ${cli} account. It uses the server's own login, so one is enough.`);
    }
    if (!host && singleLogin(provider) && accounts.some((a) => !a.host && a.provider === provider)) {
      throw conflict(
        `Only one ${cli} account is supported on ${THIS_MACHINE}: ${SINGLE_LOGIN_WHY[provider]}, so a second account would share the same login.`,
      );
    }

    let configDir = "";
    if (!host) {
      const configDirAbs = join(this.stores.paths.cliConfigDir, label);
      await mkdir(configDirAbs, { recursive: true });
      // Relative to the data folder, so it keeps working when the data folder is moved or picked in the desktop app.
      configDir = join("cli-config", label);
    }
    const stamp = formatLocalIso(this.now());
    const account: Account = {
      id: label,
      label,
      provider,
      host,
      configDir,
      // On a server, use its own commands (found via ~/.local/bin); servers often only have the
      // older `cursor-agent` name. Settings' binary is a path on this Mac, so it isn't used there.
      binary: host ? REMOTE_BINARY[provider] : null,
      status: "unknown",
      limitedUntil: null,
      lastLimitReason: null,
      mcpConfigPath: null,
      hidden: false,
      createdAt: stamp,
      updatedAt: stamp,
    };
    await this.stores.accounts.update((file) => {
      file.accounts.push(account);
    });
    await this.publish();
    void this.checkAuth(account.id).catch(() => undefined); // shows "logged out" right away instead of "unknown"
    return this.toView(account);
  }

  async reorder(ids: string[]): Promise<void> {
    await this.stores.accounts.update((file) => {
      // Hidden accounts aren't on the page, so they aren't in `ids`: they keep their places.
      const listed = new Set(ids);
      const rest = file.accounts.filter((a) => !a.hidden && !listed.has(a.id)).map((a) => a.id);
      file.accounts = reorderWithin(file.accounts, [...ids, ...rest], (a) => a.id, (a) => !a.hidden);
    });
    await this.publish();
  }

  /** Lets remove() refuse an account a task is running on (its login and session files are in use). */
  useTaskLock(taskUsing: (accountId: string) => string | null, tasksUsing?: (accountId: string) => string[]): void {
    this.taskUsing = taskUsing;
    this.tasksUsing = tasksUsing ?? ((id) => {
      const taskId = taskUsing(id);
      return taskId ? [taskId] : [];
    });
  }

  /**
   * A local Claude account's stuck CLI lock folders (`.oauth_refresh.lock` & co., older than a minute)
   * are moved aside, so Claude can refresh its token again (issue #99: a lock stuck on a cloud drive
   * makes every run a 401). Only while no run of the account other than `ownTask` is going on here.
   * Returns the locks cleared; never throws.
   */
  async clearStaleLocks(account: Account, ownTask?: string): Promise<string[]> {
    if (account.provider !== "claude-code") return [];
    const configDir = this.configDirOf(account);
    if (!configDir) return [];
    if (this.tasksUsing(account.id).some((taskId) => taskId !== ownTask)) return [];
    const cleared = await clearStaleClaudeLocks(configDir).catch(() => []);
    if (cleared.length) console.warn(`[accounts] ${account.id}: cleared stuck Claude lock(s) ${cleared.join(", ")}`);
    return cleared;
  }

  /** Whether the account is being deleted (a run must not start on it). */
  isRemoving(id: string): boolean {
    return this.removing.has(id);
  }

  /**
   * Log the CLI out for that config dir, delete the dir, and drop the account everywhere.
   * Refused while a task runs on it: checked and held before the first await, so the scheduler
   * can't start one on it in between.
   */
  async remove(id: string): Promise<void> {
    if (this.removing.has(id)) throw conflict(`Account "${id}" is already being deleted.`);
    const taskId = this.taskUsing(id);
    if (taskId) {
      throw conflict(`Task "${taskId}" is running on account "${id}". Stop it or let it finish, then delete the account.`);
    }
    this.removing.add(id);
    try {
      await this.removeNow(id);
    } finally {
      this.removing.delete(id);
    }
  }

  private async removeNow(id: string): Promise<void> {
    const account = await this.get(id);
    const settings = await this.stores.settings.read();
    const adapter = this.adapters[account.provider];
    const configDir = this.configDirOf(account);
    // Remote accounts use the server's own login: removing one from the app never logs the server out.
    if (configDir) {
      const logout = adapter.logoutCommand(await this.context(account), settings);
      if (logout) await runToCompletion(logout, 20000);
      await rm(configDir, { recursive: true, force: true });
    }

    await this.drop(id);
  }

  /** Drops the account from accounts.json, every chain and every task override. Its login is not touched. */
  private async drop(id: string): Promise<void> {
    this.authInfo.delete(id);
    if (this.usageLimits.delete(id)) {
      await this.stores.usageLimits.update((f) => {
        delete f.accounts[id];
      });
    }
    let unblocked: string | null = null;
    const before = await this.listRaw();
    const gone = before.find((a) => a.id === id);
    await this.stores.accounts.update((file) => {
      file.accounts = file.accounts.filter((a) => a.id !== id);
      // A legacy (v0.1.61) block in this file goes the same way as one in cloud.json below.
      for (const a of file.accounts) if (a.blocked !== undefined) delete a.blocked;
    });
    // The single login here is free again: a synced account of that CLI waiting for it can use it.
    if (gone && !gone.host && singleLogin(gone.provider) && !gone.blocked) {
      unblocked = before.find((a) => a.id !== id && !a.host && a.provider === gone.provider && a.blocked)?.id ?? null;
    }
    const blocked = Object.fromEntries(
      before.filter((a) => a.id !== id && a.id !== unblocked && a.blocked).map((a) => [a.id, a.blocked as string]),
    );
    const cloud = await this.stores.cloud.read();
    if (JSON.stringify(cloud.blockedAccounts) !== JSON.stringify(blocked)) {
      await this.stores.cloud.update((c) => {
        c.blockedAccounts = blocked;
      });
    }
    await this.stores.repos.update((file) => {
      for (const repo of file.repos) repo.accountChain = repo.accountChain.filter((a) => a !== id);
    });
    await this.stores.queue.update((file) => {
      for (const task of file.tasks) if (task.accountOverride === id) task.accountOverride = null;
    });
    await this.publish();
    if (unblocked) void this.checkAuth(unblocked).catch(() => undefined);
  }

  /**
   * Cloud sync: the account was deleted on another machine. It leaves the app here too, but its
   * login on this machine (cli-config folder, Keychain) is left exactly as it is: sync never touches
   * logins. Refused while a task runs on it (sync tries again when the task ends).
   */
  async forget(id: string): Promise<void> {
    if (this.taskUsing(id) || this.removing.has(id)) throw conflict(`Account "${id}" is in use.`);
    if (!(await this.listRaw()).some((a) => a.id === id)) return;
    await this.drop(id);
  }

  /**
   * Cloud sync: create or update an account from another machine's metadata. A new local account
   * gets its own config folder here (built the way create() does) and shows logged out until you
   * log in on this machine. A second local Cursor or Gemini account (one login per machine) is kept, blocked and logged out.
   */
  async applySynced(incoming: SyncedAccountFields): Promise<void> {
    const parsed = AccountLabel.safeParse(incoming.id);
    if (!parsed.success || incoming.label !== incoming.id) throw badRequest(`Invalid synced account "${incoming.id}".`);
    if (incoming.host) assertHost(incoming.host);
    const accounts = await this.listRaw();
    const existing = accounts.find((a) => a.id === incoming.id);
    const stamp = formatLocalIso(this.now());
    let created: Account | null = null;
    let otherSameLogin: Account | undefined;
    if (!existing) {
      let configDir = "";
      if (!incoming.host) {
        await mkdir(join(this.stores.paths.cliConfigDir, incoming.id), { recursive: true });
        configDir = join("cli-config", incoming.id);
      }
      otherSameLogin =
        !incoming.host && singleLogin(incoming.provider)
          ? accounts.find((a) => !a.host && a.provider === incoming.provider && !a.blocked)
          : undefined;
      created = {
        id: incoming.id,
        label: incoming.label,
        provider: incoming.provider,
        host: incoming.host,
        configDir,
        binary: incoming.binary,
        status: "logged-out",
        limitedUntil: null,
        lastLimitReason: null,
        mcpConfigPath: null,
        hidden: incoming.hidden,
        createdAt: incoming.createdAt ?? stamp,
        updatedAt: stamp,
      };
    }
    const blocked = otherSameLogin
      ? `Only one ${PROVIDER_SHORT_NAMES[incoming.provider]} account can log in on ${THIS_MACHINE}: ${PROVIDER_SHORT_NAMES[incoming.provider]} keeps its login in one place, and "${otherSameLogin.id}" already uses it. Delete that one here to use this one.`
      : null;
    if (created && blocked) {
      await this.stores.cloud.update((c) => {
        c.blockedAccounts[incoming.id] = blocked;
      });
    }
    await this.stores.accounts.update((file) => {
      let account = file.accounts.find((a) => a.id === incoming.id);
      if (!account) {
        account = created as Account;
        file.accounts.push(account);
      } else {
        if (account.provider !== incoming.provider || (account.host ?? null) !== incoming.host) {
          throw conflict(`Account "${incoming.id}" is a different CLI or machine here; left as it is.`);
        }
        account.binary = incoming.binary;
        account.hidden = incoming.hidden;
        account.updatedAt = stamp;
      }
    });
    await this.publish();
    if (created && !blocked) void this.checkAuth(created.id).catch(() => undefined);
  }

  /**
   * Cloud sync: put the accounts in the cloud's order (`rank` = each one's place there). Accounts the
   * cloud doesn't list keep their order, after the ones it does.
   */
  async applySyncedOrder(rank: ReadonlyMap<string, number>): Promise<void> {
    const ids = (await this.listRaw()).map((a) => a.id);
    const key = (id: string, i: number) => [rank.get(id) ?? Number.MAX_SAFE_INTEGER, i] as const;
    const sorted = ids.map((id, i) => ({ id, k: key(id, i) })).sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1]);
    if (sorted.every((x, i) => x.id === ids[i])) return;
    const order = new Map(sorted.map((x, i) => [x.id, i]));
    await this.stores.accounts.update((file) => {
      file.accounts.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    });
    await this.publish();
  }

  private async patch(id: string, change: (a: Account) => void): Promise<AccountView> {
    let updated: Account | undefined;
    await this.stores.accounts.update((file) => {
      updated = file.accounts.find((a) => a.id === id);
      if (!updated) throw notFound(`No account "${id}".`);
      change(updated);
      updated.updatedAt = formatLocalIso(this.now());
    });
    await this.publish();
    return this.toView(updated as Account);
  }

  async checkAuth(id: string): Promise<AccountView> {
    const account = await this.get(id);
    // A second Cursor / Gemini account on this machine would read the one login here: never ask.
    if (account.blocked) {
      this.authInfo.delete(id);
      return this.patch(id, (a) => {
        a.status = "logged-out";
      });
    }
    const settings = await this.stores.settings.read();
    await this.clearStaleLocks(account);
    const info = await this.adapters[account.provider].checkAuth(await this.context(account), settings);
    const state = info.state;
    if (info.usageLimits) await this.recordUsageLimits(id, info.usageLimits);
    if (state === "logged-in") this.authInfo.set(id, { email: info.email, plan: info.plan });
    else if (state === "logged-out") this.authInfo.delete(id);
    return this.patch(id, (a) => {
      if (state === "logged-out") a.status = "logged-out";
      else if (state === "logged-in") a.status = effectiveStatus(a, this.now()) === "limited" ? "limited" : "available";
      else if (a.status !== "limited") a.status = "unknown";
    });
  }

  /** Refresh every account's login status (on startup). Never throws. */
  async checkAll(): Promise<void> {
    await Promise.all((await this.listRaw()).map((a) => this.checkAuth(a.id).catch(() => undefined)));
  }

  async markLimited(id: string, resetsAt: string | null, reason: string): Promise<AccountView> {
    const settings = await this.stores.settings.read();
    const fallback = new Date(this.now().getTime() + settings.limitCooldownMinutes * 60_000);
    const until = resetsAt && new Date(resetsAt) > this.now() ? resetsAt : formatLocalIso(fallback);
    return this.patch(id, (a) => {
      a.status = "limited";
      a.limitedUntil = until;
      a.lastLimitReason = reason;
    });
  }

  async markLoggedOut(id: string): Promise<AccountView> {
    return this.patch(id, (a) => {
      a.status = "logged-out";
    });
  }

  async clearLimit(id: string): Promise<AccountView> {
    return this.patch(id, (a) => {
      a.status = "available";
      a.limitedUntil = null;
    });
  }

  /** Persist expired limits as available so accounts.json reads truthfully. */
  async expireLimits(): Promise<void> {
    const now = this.now();
    const expired = (await this.listRaw()).filter(
      (a) => a.status === "limited" && (!a.limitedUntil || new Date(a.limitedUntil) <= now),
    );
    if (expired.length === 0) return;
    await this.stores.accounts.update((file) => {
      for (const a of file.accounts) {
        if (expired.some((e) => e.id === a.id)) {
          a.status = "available";
          a.limitedUntil = null;
          a.updatedAt = formatLocalIso(now);
        }
      }
    });
    await this.publish();
  }
}
