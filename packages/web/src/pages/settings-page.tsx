import {
  type AccountView,
  antigravitySettings,
  type Committer,
  type DataFileRecovery,
  type ProviderId,
  type RepoView,
  type Settings,
  type SshHosts,
  type UpdateSettingsRequest,
  type Visibility,
} from "@my-ai-slaves/shared";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  FileTextIcon,
  FolderInputIcon,
  FolderOpenIcon,
  LogInIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SaveIcon,
  ServerIcon,
  StarIcon,
  TagIcon,
  TimerResetIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatBytes } from "@/components/attachments";
import { ConfirmButton } from "@/components/confirm-dialog";
import { InstallButton, RosettaNotice } from "@/components/desktop-update";
import { SortableList } from "@/components/sortable-list";
import { AccountStatusBadge, ProviderLabel } from "@/components/status";
import { LoginDialog } from "@/components/login-dialog";
import { PageHeader } from "@/components/page-header";
import { mergeShownOrder, usedAccountIds } from "@/lib/account-usage";
import { pageColumn } from "@/lib/page-column";
import { UsageLimitBars } from "@/components/usage-limits";
import { FullscreenButton, FullscreenEditor } from "@/components/fullscreen-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { api, attempt } from "@/lib/api";
import { checkedLabel, desktop, desktopAction, useDesktop, useUpdateCheck } from "@/lib/desktop";
import { clearApiCache, refreshRepoNames, useApi } from "@/lib/hooks";
import { MACHINE, THIS_MACHINE, thisMachine } from "@/lib/machine";
import { getState, setAccounts, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function SettingsPage() {
  return (
    <div className={pageColumn}>
      <PageHeader
        title="Settings"
        description="Log in your Claude, Cursor and Gemini accounts, and set what every task starts with."
      />
      <AccountsCard />
      <CommittersCard />
      <SshHostsCard />
      <GeneralSettingsCard />
      <DesktopCard />
      <SecurityCard />
      <DataRecoveriesCard />
    </div>
  );
}

// ── SSH hosts: what a saved host is called on this computer ──

/** Select value for "use the saved name itself" (option values must be non-empty). */
const SAME_HOST = "\u0000same";

function SshHostsCard() {
  const { data, setData } = useApi<SshHosts>(() => api.getSshHosts(), [], "ssh-hosts");
  const [error, setError] = useState<string | null>(null);
  // Only shown once a repo or subscription runs over SSH.
  if (!data || data.hosts.length === 0) return null;

  const set = async (host: string, alias: string | null) => {
    setError(null);
    try {
      setData(await api.setSshHost({ host, alias }));
      clearApiCache();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>SSH hosts on {thisMachine}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">
          A repo or subscription keeps the SSH host name it was added with, from that computer's ~/.ssh/config. If{" "}
          {thisMachine} knows the same server by another name, pick it here. Only this computer uses it; nothing else
          changes.
        </p>
        {error && <p className="text-xs text-danger-ink">{error}</p>}
        <div className="flex flex-col gap-3">
          {data.hosts.map((h) => {
            const missing = !h.alias && !h.inConfig;
            const options = [
              { value: SAME_HOST, label: h.inConfig ? `${h.host} (same name)` : `${h.host} (not in ~/.ssh/config)` },
              ...data.local
                .filter((l) => l.host !== h.host)
                .map((l) => ({ value: l.host, label: l.hostname ? `${l.host} (${l.hostname})` : l.host })),
            ];
            return (
              <div key={h.host} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="flex min-w-0 flex-1 basis-48 flex-col">
                  <span className="flex items-center gap-1.5 font-mono text-[13px]">
                    <ServerIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{h.host}</span>
                  </span>
                  <span className="truncate text-[11px] text-muted-foreground" title={h.usedBy.join(", ")}>
                    {h.usedBy.join(", ")}
                  </span>
                  {missing && (
                    <span className="text-[11px] text-danger-ink">Not a host in this computer's ~/.ssh/config: pick its name here.</span>
                  )}
                </div>
                <Select
                  aria-label={`SSH host for ${h.host} on ${thisMachine}`}
                  className="w-full sm:w-72"
                  value={h.alias ?? SAME_HOST}
                  onValueChange={(v) => void set(h.host, v === SAME_HOST ? null : v)}
                  options={options}
                />
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Security: hide repos and subscriptions (collapsed whenever the page opens) ──

function SecurityCard() {
  // Closed on every visit, and the full lists are only asked for once it is opened: scrolling past
  // it (say, while sharing your screen) shows the title and nothing else.
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Visibility | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setData(null);
      return;
    }
    let stale = false;
    api.getVisibility().then(
      (v) => !stale && setData(v),
      (e: unknown) => !stale && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      stale = true;
    };
  }, [open]);

  const set = async (kind: "repo" | "account", id: string, shown: boolean, platform?: "mac" | "windows") => {
    setError(null);
    try {
      setData(await api.setVisibility({ kind, id, hidden: !shown, ...(platform ? { platform } : {}) }));
      // Pages remember what they last showed: forget it, so a hidden repo doesn't flash on the next visit.
      clearApiCache();
      void refreshRepoNames();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Card>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn("flex min-h-12 w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left", open && "border-b border-rule")}
      >
        <ChevronRightIcon className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-90")} />
        <CardTitle>Security</CardTitle>
      </button>
      {open && (
        <CardContent className="flex flex-col gap-4">
          <p className="text-xs text-muted-foreground">
            Untick a repo or a subscription to hide it everywhere in the app. A hidden subscription stays logged in and is
            skipped by every account chain. A hidden repo's queued tasks wait until it is shown again. A repo that only
            belongs on one computer can be hidden on Mac or on Windows only.
          </p>
          {error && <p className="text-xs text-danger-ink">{error}</p>}
          {!data ? (
            !error && <p className="text-[13px] text-muted-foreground">Loading…</p>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <VisibilityColumn title="Repos" empty="No repos yet.">
                {data.repos.map((r) => (
                  <div key={r.id} className="flex min-w-0 flex-col">
                    <VisibilityRow
                      shown={!r.hidden}
                      struck={r.hiddenHere}
                      onChange={(shown) => void set("repo", r.id, shown)}
                      name={r.name}
                    >
                      {r.host && <span className="font-mono text-[11px] text-muted-foreground">{r.host}</span>}
                    </VisibilityRow>
                    <div className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pr-3 pb-2 pl-8 text-[11px] text-muted-foreground">
                      {PLATFORM_TOGGLES.map(([platform, label]) => (
                        <label key={platform} className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                          <input
                            type="checkbox"
                            className="accent-signal"
                            checked={r.hiddenOn.includes(platform)}
                            onChange={(e) => void set("repo", r.id, !e.target.checked, platform)}
                          />
                          Hide on {label}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </VisibilityColumn>
              <VisibilityColumn title="Subscriptions" empty="No subscriptions yet.">
                {data.accounts.map((a) => (
                  <VisibilityRow key={a.id} shown={!a.hidden} onChange={(shown) => void set("account", a.id, shown)} name={a.id}>
                    <ProviderLabel provider={a.provider} />
                    {a.host && <span className="font-mono text-[11px] text-muted-foreground">{a.host}</span>}
                  </VisibilityRow>
                ))}
              </VisibilityColumn>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function VisibilityColumn({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label>{title}</Label>
      {children.length === 0 ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <div className="flex flex-col divide-y divide-rule rounded-md border border-rule">{children}</div>
      )}
    </div>
  );
}

/** "Hide on Mac / Windows" under each repo (Linux isn't supported yet). */
const PLATFORM_TOGGLES = [
  ["mac", "Mac"],
  ["windows", "Windows"],
] as const;

function VisibilityRow({
  shown,
  struck = !shown,
  onChange,
  name,
  children,
}: {
  shown: boolean;
  /** Drawn struck through: hidden here (also when hidden on this kind of computer only). */
  struck?: boolean;
  onChange: (shown: boolean) => void;
  name: string;
  children?: ReactNode;
}) {
  return (
    <label className="flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px]">
      <input type="checkbox" className="accent-signal" checked={shown} onChange={(e) => onChange(e.target.checked)} />
      <span className={cn("min-w-0 truncate", struck && "text-muted-foreground line-through")}>{name}</span>
      <span className="ml-auto flex shrink-0 items-center gap-2">{children}</span>
    </label>
  );
}

// ── Data files repaired on startup (only when there are some) ────────────────

function DataRecoveriesCard() {
  const { data } = useApi<DataFileRecovery[]>(() => api.getDataRecoveries(), [], "data-recoveries");
  if (!data || data.length === 0) return null;
  const onlyBackups = data.every((r) => r.outcome === "backup");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{onlyBackups ? "Data file backups" : "Repaired data files"}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">
          {onlyBackups
            ? "Copies made before the first cloud sync on this machine. To go back, quit the app and rename a copy back over its file."
            : "These files didn't match what this version expects when the app started. The original of each was moved to the backup shown; to restore one, quit the app, fix the backup and rename it back."}
        </p>
        {data.map((r) => (
          <div key={`${r.file}:${r.backup}`} className="flex flex-col gap-1">
            <span className="text-[13px] font-medium">
              {fileName(r.file)}{" "}
              <span className="font-normal text-muted-foreground">
                {r.outcome === "backup"
                  ? ": copied before the first cloud sync"
                  : r.outcome === "salvaged"
                  ? `: dropped ${r.dropped.length} invalid ${r.dropped.length === 1 ? "entry" : "entries"} (${r.dropped.join(", ")}), kept the rest`
                  : ": couldn't be read, so it was reset to blank"}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">{r.reason}</span>
            <code className="truncate rounded-md border border-rule bg-paper-2 px-2.5 py-1.5 font-mono text-xs" title={r.backup}>
              {r.backup}
            </code>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

// ── Accounts ────────────────────────────────────────────────────────────────

const LABEL_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const THIS_MAC = "__this_mac__";

async function refreshAccounts() {
  const accounts = await attempt(api.getAccounts());
  if (accounts) setAccounts(accounts);
}

function AccountsCard() {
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
  const hasCursor = accounts.some((a) => (a.host ?? null) === remoteHost && a.provider === "cursor-agent");
  const hasGemini = accounts.some((a) => (a.host ?? null) === remoteHost && a.provider === "antigravity");

  useEffect(() => {
    void api
      .getRemoteHosts()
      .then((list) => setHosts(list.map((h) => h.host)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if ((hasCursor && provider === "cursor-agent") || (hasGemini && provider === "antigravity")) setProvider("claude-code");
  }, [hasCursor, hasGemini, provider]);

  const labelValid = LABEL_RE.test(label);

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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Subscription accounts</CardTitle>
        <span className="text-xs text-muted-foreground">Order here pre-fills new repos&apos; account chains</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {accounts.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">No accounts yet. Add one below and log in.</p>
        ) : (
          <SortableList
            items={shown}
            getId={(a) => a.id}
            onReorder={(ids) => void reorder(ids)}
            renderItem={(account, handle) => (
              <AccountRow account={account} handle={handle} onLogin={() => setLoginFor(account.id)} />
            )}
          />
        )}
        {unusedCount > 0 && (
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowUnused((v) => !v)}>
            {showUnused ? "Hide unused" : `Show ${unusedCount} not used by any repo`}
          </Button>
        )}

        <form
          className="flex flex-wrap items-end gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <Label htmlFor="account-label">New account label</Label>
            <Input
              id="account-label"
              value={label}
              onChange={(e) => setLabel(e.target.value.toLowerCase())}
              placeholder="work_1-claude"
              className="font-mono text-xs"
              aria-invalid={label !== "" && !labelValid}
            />
          </div>
          <div className="flex min-w-36 flex-1 flex-col gap-1 sm:w-44 sm:flex-none">
            <Label>Runs on</Label>
            <Select
              aria-label="Runs on"
              value={runsOn}
              onValueChange={(v) => {
                setRunsOn(v);
                if (v !== THIS_MAC && !label) setLabel(`${v.split(".")[0]?.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}-claude`);
              }}
              options={[
                { value: THIS_MAC, label: THIS_MACHINE },
                ...hosts.map((h) => ({ value: h, label: `${h} (SSH)` })),
              ]}
            />
          </div>
          <div className="flex min-w-36 flex-1 flex-col gap-1 sm:w-44 sm:flex-none">
            <Label>Provider</Label>
            <Select
              value={provider}
              onValueChange={(v) => setProvider(v as ProviderId)}
              options={[
                { value: "claude-code", label: "Claude Code" },
                { value: "cursor-agent", label: "Cursor Agent", disabled: hasCursor },
                { value: "antigravity", label: "Gemini (Antigravity)", disabled: hasGemini },
              ]}
            />
          </div>
          <Button type="submit" disabled={!labelValid || busy}>
            <PlusIcon /> {remoteHost ? "Add" : "Add & log in"}
          </Button>
          <p className="w-full text-[11px] text-muted-foreground">
            {remoteHost ? (
              <>
                Runs tasks on <code className="font-mono">{remoteHost}</code> over SSH with whatever Claude / Cursor / Gemini login is
                already on that server. Use it in the chains of repos on that host.
              </>
            ) : (
              <>
                Labels: lowercase letters, digits, <code>_</code> and <code>-</code>. Each Claude account gets its own
                config folder so logins don&apos;t collide. Only one Cursor and one Gemini account are supported on{" "}
                {thisMachine}: the Cursor and Antigravity (<code className="font-mono">agy</code>) CLIs each keep their login in
                one place, shared by every config folder.
              </>
            )}
          </p>
        </form>
      </CardContent>
      <LoginDialog
        accountId={loginFor}
        open={loginFor !== null}
        onOpenChange={(open) => {
          if (!open) {
            setLoginFor(null);
            void refreshAccounts();
          }
        }}
      />
    </Card>
  );
}

function AccountRow({
  account,
  handle,
  onLogin,
}: {
  account: AccountView;
  handle: ReactNode;
  onLogin: () => void;
}) {
  const [checking, setChecking] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2 transition-colors hover:border-rule-strong">
      {handle}
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{account.label}</span>
          <ProviderLabel provider={account.provider} />
          {account.host && (
            <Badge variant="outline" className="gap-1 font-mono" title={`Runs on ${account.host} over SSH, with that server's login`}>
              <ServerIcon className="size-3" />
              {account.host}
            </Badge>
          )}
          <AccountStatusBadge account={account} />
        </div>
        {account.email && account.status !== "logged-out" && (
          <div className="truncate text-[11px] text-muted-foreground">
            {account.email}
            {account.plan ? ` · ${account.plan}` : ""}
          </div>
        )}
        {account.blocked && (
          <div className="text-[11px] text-warning-ink">{account.blocked}</div>
        )}
        {account.lastLimitReason && (
          <div className="truncate text-[11px] text-muted-foreground" title={account.lastLimitReason}>
            Last limit: {account.lastLimitReason}
          </div>
        )}
      </div>
      {/* One group: in a narrow window the actions move below the account together. */}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
      {!account.blocked && (
        <Button size="sm" variant={account.status === "logged-out" || account.status === "unknown" ? "default" : "outline"} onClick={onLogin}>
          <LogInIcon /> {account.status === "logged-out" || account.status === "unknown" ? "Log in" : "Log in again"}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={checking}
        onClick={async () => {
          setChecking(true);
          await attempt(api.checkAccount(account.id));
          await refreshAccounts();
          setChecking(false);
        }}
      >
        <RefreshCwIcon className={checking ? "animate-spin" : undefined} /> Check
      </Button>
      {account.status === "limited" && (
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            await attempt(api.clearLimit(account.id));
            await refreshAccounts();
          }}
        >
          <TimerResetIcon /> Clear limit
        </Button>
      )}
      <ConfirmButton
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        aria-label={`Delete ${account.label}`}
        title={`Delete ${account.label}?`}
        description={
          <div className="flex flex-col gap-2">
            {account.host ? (
              <p>
                This removes it from the app and from every repo&apos;s chain. The login on{" "}
                <code className="font-mono text-xs">{account.host}</code> is left as it is.
              </p>
            ) : account.provider === "antigravity" ? (
              <p>
                This deletes its config folder <code className="font-mono text-xs">{account.configDir}</code> and removes it
                from every repo&apos;s chain. The Antigravity CLI has no logout command, so{" "}
                <code className="font-mono text-xs">agy</code> stays signed in on this {MACHINE}: to sign out, run{" "}
                <code className="font-mono text-xs">agy</code> and type <code className="font-mono text-xs">/logout</code>.
                It can&apos;t be deleted while a task is running on it.
              </p>
            ) : (
              <p>
                This logs the CLI out for this account, deletes its config folder{" "}
                <code className="font-mono text-xs">{account.configDir}</code>, and removes it from every repo&apos;s
                chain. Its session transcripts go with the folder, so tasks it ran can no longer take replies.
                It can&apos;t be deleted while a task is running on it.
              </p>
            )}
            {!account.host && account.provider === "cursor-agent" && (
              <p className="font-medium text-danger-ink">
                Cursor keeps one login per {MACHINE}, so this also logs out the Cursor CLI (<code>agent</code>) everywhere on
                this machine.
              </p>
            )}
          </div>
        }
        confirmLabel="Delete account"
        onConfirm={async () => {
          await attempt(api.deleteAccount(account.id));
          await refreshAccounts();
        }}
      >
        <Trash2Icon />
      </ConfirmButton>
      </div>
      {account.usageLimits && (account.usageLimits.session || account.usageLimits.weekly) && (
        <div className="basis-full">
          <UsageLimitBars limits={account.usageLimits} />
        </div>
      )}
    </div>
  );
}

// ── Committers ──────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Saves only the committer fields, on top of the latest settings (the General card keeps its own draft). */
async function saveCommitters(patch: Pick<Settings, "committers" | "defaultCommitterId">) {
  const latest = await attempt(api.getSettings());
  if (!latest) return undefined;
  const { updatedAt: _ignored, ...rest } = latest;
  return attempt(api.putSettings({ ...rest, ...patch }));
}

function CommittersCard() {
  const { data, setData } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  if (!data) {
    return (
      <Card>
        <CardContent className="text-[13px] text-muted-foreground">Loading committers…</CardContent>
      </Card>
    );
  }
  const { committers, defaultCommitterId } = data;
  const valid = name.trim() !== "" && EMAIL_RE.test(email.trim());

  const save = async (next: Pick<Settings, "committers" | "defaultCommitterId">) => {
    setBusy(true);
    const result = await saveCommitters(next);
    setBusy(false);
    if (result) setData(result);
    return result;
  };

  const add = async () => {
    if (!valid) return;
    const committer: Committer = {
      id: crypto.randomUUID(),
      name: name.trim(),
      email: email.trim(),
      label: label.trim() || null,
    };
    // The first one becomes the default, so it applies right away.
    const result = await save(
      { committers: [...committers, committer], defaultCommitterId: defaultCommitterId ?? committer.id },
    );
    if (result) {
      setName("");
      setEmail("");
      setLabel("");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Committers</CardTitle>
        <span className="text-xs text-muted-foreground">Each repo picks one; repos that don&apos;t use the default</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {committers.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            None yet, so tasks commit with your git config. Add one below.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {committers.map((c) => (
              <CommitterRow
                key={c.id}
                committer={c}
                isDefault={c.id === defaultCommitterId}
                busy={busy}
                onMakeDefault={() => void save({ committers, defaultCommitterId: c.id })}
                onEdit={(edited) =>
                  save({ committers: committers.map((x) => (x.id === c.id ? edited : x)), defaultCommitterId })
                }
                onDelete={() =>
                  save(
                    {
                      committers: committers.filter((x) => x.id !== c.id),
                      defaultCommitterId: defaultCommitterId === c.id ? null : defaultCommitterId,
                    }
                  )
                }
              />
            ))}
          </div>
        )}

        <form
          className="flex flex-wrap items-end gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <Label htmlFor="committer-name">Full name</Label>
            <Input id="committer-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="name" maxLength={200} />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <Label htmlFor="committer-email">Email</Label>
            <Input
              id="committer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@example.com"
              autoComplete="email"
              className="font-mono text-xs"
              maxLength={200}
              aria-invalid={email.trim() !== "" && !EMAIL_RE.test(email.trim())}
            />
          </div>
          <div className="flex w-36 flex-col gap-1">
            <Label htmlFor="committer-label">Label</Label>
            <Input
              id="committer-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Work"
              maxLength={40}
            />
          </div>
          <Button type="submit" disabled={!valid || busy}>
            <PlusIcon /> Add
          </Button>
          <p className="w-full text-[11px] text-muted-foreground">
            Author and committer of every commit on a repo&apos;s tasks. With no default, repos that don&apos;t pick one use
            your git config. The label is optional and only tells identities apart here; git never sees it.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

function CommitterRow({
  committer,
  isDefault,
  busy,
  onMakeDefault,
  onEdit,
  onDelete,
}: {
  committer: Committer;
  isDefault: boolean;
  busy: boolean;
  onMakeDefault: () => void;
  onEdit: (edited: Committer) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(committer.name);
  const [email, setEmail] = useState(committer.email);
  const [label, setLabel] = useState(committer.label ?? "");
  const valid = name.trim() !== "" && EMAIL_RE.test(email.trim());
  const dirty =
    name.trim() !== committer.name || email.trim() !== committer.email || (label.trim() || null) !== committer.label;

  if (editing) {
    return (
      <form
        className="flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          if (!dirty || (await onEdit({ ...committer, name: name.trim(), email: email.trim(), label: label.trim() || null }))) setEditing(false);
        }}
      >
        <Input aria-label="Full name" value={name} onChange={(e) => setName(e.target.value)} className="min-w-40 flex-1" maxLength={200} />
        <Input
          aria-label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-w-40 flex-1 font-mono text-xs"
          maxLength={200}
          aria-invalid={!EMAIL_RE.test(email.trim())}
        />
        <Input
          aria-label="Label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label"
          className="w-32"
          maxLength={40}
        />
        <Button type="submit" size="sm" disabled={!valid || busy}>
          <SaveIcon /> Save
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setName(committer.name);
            setEmail(committer.email);
            setLabel(committer.label ?? "");
            setEditing(false);
          }}
        >
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-rule bg-surface px-2.5 py-2 transition-colors hover:border-rule-strong">
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{committer.name}</span>
          {committer.label && (
            <Badge variant="default" className="gap-1">
              <TagIcon className="size-3 text-muted-foreground" />
              {committer.label}
            </Badge>
          )}
          {isDefault && <Badge variant="outline">default</Badge>}
        </div>
        <div className="truncate font-mono text-[11px] text-muted-foreground">{committer.email}</div>
      </div>
      {!isDefault && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onMakeDefault}>
          <StarIcon /> Make default
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
        <PencilIcon /> Edit
      </Button>
      <ConfirmButton
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        aria-label={`Delete ${committer.name}`}
        title={`Delete ${committer.name}?`}
        description={
          <p>
            Repos that commit as {committer.name} switch to the default committer
            {isDefault ? " (none after this, so your git config)" : ""}.
          </p>
        }
        confirmLabel="Delete committer"
        onConfirm={async () => {
          await onDelete();
        }}
      >
        <Trash2Icon />
      </ConfirmButton>
    </div>
  );
}

// ── General settings ────────────────────────────────────────────────────────

/** Unsaved edits in the General card. Committers are saved by their own card, so they don't count here. */
function generalDirty(data: Settings, draft: UpdateSettingsRequest): boolean {
  const { updatedAt: _u, committers: _c, defaultCommitterId: _d, ...saved } = data;
  const { committers: _dc, defaultCommitterId: _dd, ...draftRest } = draft;
  return JSON.stringify(saved) !== JSON.stringify(draftRest);
}

function GeneralSettingsCard() {
  const { data, setData } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const [draft, setDraft] = useState<UpdateSettingsRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // A CLI's settings only show once there's a subscription for it (Settings → Subscription accounts).
  const accounts = useStore((s) => s.accounts);
  const hasClaude = accounts.some((a) => a.provider === "claude-code");
  const hasCursorAccount = accounts.some((a) => a.provider === "cursor-agent");
  const hasGemini = accounts.some((a) => a.provider === "antigravity");

  // Settings pulled from another machine (cloud sync) show at once, unless you have unsaved edits
  // here: those stay (e.g. made before this machine got locked, still there after Take over here).
  const shown = useRef<Settings | null>(null);
  useEffect(() => {
    if (!data) return;
    const { updatedAt: _ignored, ...rest } = data;
    const before = shown.current;
    shown.current = data;
    setDraft((current) => (current && before && generalDirty(before, current) ? current : rest));
  }, [data]);

  if (!draft || !data) {
    return (
      <Card>
        <CardContent className="text-[13px] text-muted-foreground">Loading settings…</CardContent>
      </Card>
    );
  }

  const claude = draft.providers["claude-code"];
  const cursor = draft.providers["cursor-agent"];
  // Saved only once edited here (older settings files have none).
  const gemini = antigravitySettings(draft);
  const dirty = generalDirty(data, draft);

  const set = (patch: Partial<UpdateSettingsRequest>) => setDraft({ ...draft, ...patch });
  const setClaude = (patch: Partial<typeof claude>) =>
    set({ providers: { ...draft.providers, "claude-code": { ...claude, ...patch } } });
  const setCursor = (patch: Partial<typeof cursor>) =>
    set({ providers: { ...draft.providers, "cursor-agent": { ...cursor, ...patch } } });
  const setGemini = (patch: Partial<typeof gemini>) =>
    set({ providers: { ...draft.providers, antigravity: { ...gemini, ...patch } } });

  const save = async () => {
    setBusy(true);
    // Keep whatever the Committers card saved since this card loaded.
    const latest = await attempt(api.getSettings());
    if (!latest) {
      setBusy(false);
      return;
    }
    const result = await attempt(
      api.putSettings({
        ...draft,
        committers: latest.committers,
        defaultCommitterId: latest.defaultCommitterId,
      }),
    );
    setBusy(false);
    if (result) setData(result);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>General</CardTitle>
          {dirty && <Badge variant="warning">unsaved</Badge>}
        </div>
        <Button size="sm" disabled={!dirty || busy} onClick={() => void save()}>
          <SaveIcon /> Save
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Label htmlFor="global-base">Global base prompt</Label>
            <span className="ml-auto">
              <FullscreenButton onClick={() => setFullscreen(true)} />
            </span>
          </div>
          <FullscreenEditor
            open={fullscreen}
            onOpenChange={setFullscreen}
            title="Global base prompt"
            note="Stored in .data/settings.json"
            value={draft.basePrompt}
            onChange={(basePrompt) => set({ basePrompt })}
            placeholder="Blank. Anything you write here is sent first, before the repo base prompt and your task message."
            dirty={dirty}
            saving={busy}
            onSave={() => void save()}
          />
          <Textarea
            id="global-base"
            value={draft.basePrompt}
            onChange={(e) => set({ basePrompt: e.target.value })}
            placeholder="Blank. Anything you write here is sent first, before the repo base prompt and your task message."
            className="min-h-32 font-mono text-xs"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="max-parallel">Max tasks running at once (across repos)</Label>
            <Input
              id="max-parallel"
              type="number"
              min={1}
              max={16}
              value={draft.maxParallelTasks}
              onChange={(e) => set({ maxParallelTasks: Number(e.target.value) || 1 })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cooldown">Limit cooldown when no reset time is reported (minutes)</Label>
            <Input
              id="cooldown"
              type="number"
              min={1}
              value={draft.limitCooldownMinutes}
              onChange={(e) => set({ limitCooldownMinutes: Number(e.target.value) || 1 })}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink select-none">
            <Switch checked={draft.commitAvatars} onCheckedChange={(commitAvatars) => set({ commitAvatars })} />
            Show author avatars in the commit graph
          </label>
          <p className="text-[11px] text-muted-foreground">
            Off: authors show as initials and nothing leaves this machine. On: this app&rsquo;s server asks
            GitHub for each author&rsquo;s profile picture (through the gh CLI&rsquo;s login, by the author&rsquo;s
            email), then gravatar.com by a hash of their email when GitHub has none, else shows initials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink select-none">
            <Switch
              checked={draft.githubIssuePolling}
              onCheckedChange={(githubIssuePolling) => set({ githubIssuePolling })}
            />
            Allow issue polling
          </label>
          <Tooltip content="While My AI Slaves is open, checks GitHub every few minutes (the interval beside it) for new issues on repos that have issue import turned on, and adds each one to the queue as a task. Uses the GitHub CLI's login (gh auth login); no token is stored. Nothing is checked while this is off or the app is closed.">
            <button
              type="button"
              aria-label="About issue polling"
              className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-ink"
            >
              <CircleHelpIcon className="size-3.5" />
            </button>
          </Tooltip>
        </div>
          <label className="flex items-center gap-2 text-[13px] whitespace-nowrap text-ink">
            Every
            <Input
              type="number"
              min={1}
              max={1440}
              value={draft.githubIssuePollMinutes}
              onChange={(e) =>
                set({ githubIssuePollMinutes: Math.min(1440, Math.max(1, Math.round(Number(e.target.value)) || 1)) })
              }
              disabled={!draft.githubIssuePolling}
              aria-label="Issue polling interval in minutes"
              className="h-8 w-20"
            />
            minutes
          </label>
        </div>

        {(hasClaude || hasCursorAccount || hasGemini) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {hasClaude && (
          <fieldset className="flex flex-col gap-2.5 rounded-lg border border-rule p-3.5">
            <legend className="px-1 text-xs font-semibold">Claude Code</legend>
            <Label>Binary</Label>
            <Input value={claude.binary} onChange={(e) => setClaude({ binary: e.target.value })} className="font-mono text-xs" />
            <Label>Model (blank = CLI default)</Label>
            <Input
              value={claude.model ?? ""}
              onChange={(e) => setClaude({ model: e.target.value.trim() ? e.target.value : null })}
              placeholder="CLI default"
              className="font-mono text-xs"
            />
            <Label>Permission mode</Label>
            <Select
              value={claude.permissionMode}
              onValueChange={(v) => setClaude({ permissionMode: v as typeof claude.permissionMode })}
              options={["auto", "acceptEdits", "manual", "dontAsk", "plan", "bypassPermissions"].map((m) => ({
                value: m,
                label: m,
              }))}
            />
          </fieldset>
          )}
          {hasCursorAccount && (
          <fieldset className="flex flex-col gap-2.5 rounded-lg border border-rule p-3.5">
            <legend className="px-1 text-xs font-semibold">Cursor Agent</legend>
            <Label>Binary</Label>
            <Input value={cursor.binary} onChange={(e) => setCursor({ binary: e.target.value })} className="font-mono text-xs" />
            <Label>Model (blank = CLI default)</Label>
            <Input
              value={cursor.model ?? ""}
              onChange={(e) => setCursor({ model: e.target.value.trim() ? e.target.value : null })}
              placeholder="CLI default"
              className="font-mono text-xs"
            />
            <Label>Permission mode</Label>
            <Select
              value={cursor.permissionMode}
              onValueChange={(v) => setCursor({ permissionMode: v as typeof cursor.permissionMode })}
              options={[
                { value: "auto-review", label: "auto-review" },
                { value: "allowlist", label: "allowlist" },
                { value: "force", label: "force (run everything)" },
              ]}
            />
          </fieldset>
          )}
          {hasGemini && (
          <fieldset className="flex flex-col gap-2.5 rounded-lg border border-rule p-3.5">
            <legend className="px-1 text-xs font-semibold">Gemini (Antigravity)</legend>
            <Label>Binary</Label>
            <Input value={gemini.binary} onChange={(e) => setGemini({ binary: e.target.value })} className="font-mono text-xs" />
            <Label>Model (blank = CLI default)</Label>
            <Input
              value={gemini.model ?? ""}
              onChange={(e) => setGemini({ model: e.target.value.trim() ? e.target.value : null })}
              placeholder="CLI default (agy models lists them)"
              className="font-mono text-xs"
            />
            <Label>Permission mode</Label>
            <Select
              value={gemini.permissionMode}
              onValueChange={(v) => setGemini({ permissionMode: v as typeof gemini.permissionMode })}
              options={[
                { value: "auto", label: "auto" },
                { value: "accept-edits", label: "accept-edits" },
                { value: "skip-permissions", label: "skip-permissions (run everything)" },
              ]}
            />
          </fieldset>
          )}
        </div>
        )}
        <p className="text-[11px] text-muted-foreground">Saved to .data/settings.json · last saved {data.updatedAt}</p>
      </CardContent>
    </Card>
  );
}

// ── Desktop app (only in the desktop app) ───────────────────────────────────

/** How much the data folder uses: measured when the card opens and on Refresh only. */
function DataFolderSize() {
  const { data, loading, error, reload } = useApi(() => api.getDataUsage(), [], "data-usage");
  const top = data?.items.filter((i) => i.bytes > 0).slice(0, 5) ?? [];
  return (
    <div className="mt-1 flex flex-col gap-2 rounded-md border border-rule px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px]">
          {data ? (
            <>
              Uses <span className="num font-medium">{formatBytes(data.bytes)}</span>
              <span className="text-muted-foreground">
                {" "}
                · <span className="num">{data.files.toLocaleString()}</span> {data.files === 1 ? "file" : "files"}
              </span>
            </>
          ) : error ? (
            <span className="text-danger-ink">Couldn't measure the folder: {error}</span>
          ) : (
            <span className="text-muted-foreground">Measuring the folder…</span>
          )}
        </span>
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => void reload()}>
          <RefreshCwIcon className={cn(loading && "animate-spin")} /> Refresh
        </Button>
      </div>
      {top.length > 0 && (
        <ul className="flex flex-col gap-1">
          {top.map((item) => (
            <li key={item.name} className="flex items-center gap-3 text-xs">
              <span className="min-w-0 flex-1 truncate font-mono" title={item.name}>
                {item.name}
                {item.dir && "/"}
              </span>
              <span className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-paper-2 max-sm:hidden">
                <span
                  className="block h-full rounded-full bg-muted-foreground/50"
                  style={{ width: `${Math.max(2, Math.round((item.bytes / Math.max(1, data?.bytes ?? 1)) * 100))}%` }}
                />
              </span>
              <span className="num w-16 shrink-0 text-right text-muted-foreground">{formatBytes(item.bytes)}</span>
            </li>
          ))}
        </ul>
      )}
      {data?.cloudDrive && (
        <p className="text-[11px] text-muted-foreground">
          This folder is in {data.cloudDrive}: everything in it is synced there and counts toward that storage.
        </p>
      )}
    </div>
  );
}

function DesktopCard() {
  const { info, update } = useDesktop();
  const { check, checking } = useUpdateCheck();
  if (!desktop || !info) return null;
  const status = update?.status ?? "idle";
  const checked = checkedLabel(update?.checkedAt ?? null);

  const updateLine = (() => {
    if (checking) return "Checking for updates…";
    switch (status) {
      case "latest":
        return `This is the latest version${checked ? ` (${checked})` : ""}.`;
      case "available":
        return update?.rosetta
          ? `The Apple Silicon build of version ${update.newVersion} is ready to install.`
          : `Version ${update?.newVersion} is available.`;
      case "manual":
        return `Version ${update?.newVersion} is available, but has no checksum to verify it, so it can't install from the app.`;
      case "downloading":
        return `Downloading ${update?.newVersion}… ${update?.percent ?? 0}%`;
      case "installing":
        return "Installing; the app restarts in a moment.";
      case "error":
        return update?.error ?? "The last check failed.";
      default:
        return "Checks on launch and every 6 hours.";
    }
  })();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Desktop app</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {update?.rosetta && status !== "downloading" && status !== "installing" && (
          <RosettaNotice update={update} className="max-w-md text-xs" />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[13px] font-medium">
              My AI Slaves <span className="num">v{info.version}</span>
            </span>
            <span className={cn("text-xs", status === "error" ? "text-danger-ink" : "text-muted-foreground")}>{updateLine}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {status === "available" && !update?.rosetta && <InstallButton newVersion={update?.newVersion ?? null} />}
            {status === "manual" && (
              <Button size="sm" variant="outline" onClick={() => void desktopAction(() => desktop!.openReleasePage())}>
                <ArrowUpRightIcon /> Release page
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={checking || status === "downloading" || status === "installing"}
              onClick={check}
            >
              <RefreshCwIcon className={cn(checking && "animate-spin")} /> Check for updates
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Data folder</Label>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-rule bg-paper-2 px-2.5 py-1.5 font-mono text-xs" title={info.dataDir}>
              {info.dataDir}
            </code>
            <Button size="sm" variant="outline" onClick={() => void desktopAction(() => desktop!.openDataFolder())}>
              <FolderOpenIcon /> Open
            </Button>
            <Button size="sm" variant="outline" onClick={() => void desktopAction(() => desktop!.changeDataFolder())}>
              <FolderInputIcon /> Change…
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Settings, accounts, repos, the queue and activity, as plain JSON files. Changing the folder restarts the app on
            the new one and leaves this one as it is.
          </p>
          <DataFolderSize />
        </div>

        <div>
          <Button size="sm" variant="ghost" onClick={() => void desktopAction(() => desktop!.openLogFile())}>
            <FileTextIcon /> Open server log
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
