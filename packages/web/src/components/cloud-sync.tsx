import type { CloudChoice, CloudStatus, CloudSyncState } from "@my-ai-slaves/shared";
import {
  CloudIcon,
  CloudOffIcon,
  LaptopIcon,
  Loader2Icon,
  LogInIcon,
  LogOutIcon,
  MonitorIcon,
  RefreshCwIcon,
  SaveIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  XIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { ApiRequestError, api } from "@/lib/api";
import { setCloudStatus, useStore } from "@/lib/store";
import { cn, formatTime } from "@/lib/utils";

const STATE_LABEL: Record<CloudSyncState, string> = {
  "signed-out": "Signed out",
  connecting: "Connecting…",
  "needs-choice": "Choose how to sync",
  syncing: "Syncing…",
  synced: "Synced",
  offline: "Offline",
  error: "Sync error",
};
const STATE_BADGE: Record<CloudSyncState, BadgeVariant> = {
  "signed-out": "outline",
  connecting: "secondary",
  "needs-choice": "warning",
  syncing: "secondary",
  synced: "success",
  offline: "warning",
  error: "destructive",
};

function useCloud(): CloudStatus | null {
  const cloud = useStore((s) => s.cloud);
  // The socket sends it on connect; fetch once too, so the card never waits on it.
  useEffect(() => {
    if (!cloud) void api.cloudStatus().then(setCloudStatus).catch(() => {});
  }, [cloud]);
  return cloud;
}

/** Runs a cloud request; its result is the new status. Returns the error message, if any. */
async function run(call: () => Promise<CloudStatus>): Promise<string | null> {
  try {
    setCloudStatus(await call());
    return null;
  } catch (error) {
    return error instanceof ApiRequestError || error instanceof Error ? error.message : String(error);
  }
}

/** Settings → Cloud sync: your settings on every machine, through your own Firebase project. */
export function CloudSyncCard() {
  const cloud = useCloud();
  if (!cloud) {
    return (
      <Card>
        <CardContent className="text-[13px] text-muted-foreground">Loading cloud sync…</CardContent>
      </Card>
    );
  }
  const signedIn = cloud.email !== null && cloud.state !== "signed-out";
  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CardTitle>Cloud sync</CardTitle>
          <Badge variant={STATE_BADGE[cloud.state]}>{STATE_LABEL[cloud.state]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="text-xs text-muted-foreground">
          Sign in on each computer and your subscriptions (not their logins), committers, General and Security settings,
          prompts, repos and labels follow you, through your own Firebase project on the free plan. Each{" "}
          {cloud.machineName} keeps its own repo folders and logins. The Desktop app section, the queue and history never
          leave this computer.
        </p>
        {signedIn ? <SignedIn cloud={cloud} /> : <SignedOut cloud={cloud} />}
      </CardContent>
      <ChoiceDialog cloud={cloud} />
    </Card>
  );
}

function SignedOut({ cloud }: { cloud: CloudStatus }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"sign-in" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (create: boolean) => {
    setBusy(create ? "create" : "sign-in");
    setError(null);
    const message = await run(() => api.cloudSignIn({ email: email.trim(), password, create }));
    setBusy(null);
    // The password stays only in this form, and only until it's sent.
    if (!message) setPassword("");
    setError(message);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(false);
  };
  const ready = cloud.config !== null;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
      <form className="flex min-w-0 flex-col gap-3" onSubmit={onSubmit}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cloud-email">Email</Label>
          <Input
            id="cloud-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!ready}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cloud-password">Password</Label>
          <Input
            id="cloud-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!ready}
          />
        </div>
        {(error ?? cloud.error) && (
          <p className="flex items-start gap-1.5 text-xs text-danger-ink" role="alert">
            <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
            {error ?? cloud.error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!ready || !email.trim() || password.length < 6 || busy !== null}>
            {busy === "sign-in" ? <Loader2Icon className="animate-spin" /> : <LogInIcon />} Sign in
          </Button>
          <Button
            variant="outline"
            disabled={!ready || !email.trim() || password.length < 6 || busy !== null}
            onClick={() => void submit(true)}
          >
            {busy === "create" ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />} Create account
          </Button>
        </div>
        {!ready && <p className="text-xs text-muted-foreground">Fill in your Firebase project&apos;s config first.</p>}
        <p className="text-[11px] text-muted-foreground">
          Your password goes to this app&apos;s own server once, which signs in to Firebase. It is never saved; only
          Firebase&apos;s login token is, in <code className="font-mono">.data/cloud-session.json</code>.
        </p>
      </form>
      <FirebaseConfigForm cloud={cloud} />
    </div>
  );
}

const CONFIG_FIELDS = [
  { key: "apiKey", label: "API key" },
  { key: "authDomain", label: "Auth domain" },
  { key: "projectId", label: "Project ID" },
  { key: "appId", label: "App ID" },
] as const;
type ConfigKey = (typeof CONFIG_FIELDS)[number]["key"];

function FirebaseConfigForm({ cloud }: { cloud: CloudStatus }) {
  const blank = { apiKey: "", authDomain: "", projectId: "", appId: "" };
  const [draft, setDraft] = useState<Record<ConfigKey, string>>(cloud.config ?? blank);
  useEffect(() => setDraft(cloud.config ?? { apiKey: "", authDomain: "", projectId: "", appId: "" }), [cloud.config]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(cloud.config ?? blank);
  const complete = CONFIG_FIELDS.every((f) => draft[f.key].trim());
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(await run(() => api.cloudConfig(draft)));
    setBusy(false);
  };
  return (
    <form className="flex min-w-0 flex-col gap-3" onSubmit={(e) => void save(e)}>
      <span className="label-mono text-[11px] text-muted-foreground">Firebase web config</span>
      {CONFIG_FIELDS.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <Label htmlFor={`firebase-${f.key}`}>{f.label}</Label>
          <Input
            id={`firebase-${f.key}`}
            className="font-mono text-xs"
            value={draft[f.key]}
            onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
            disabled={cloud.configFromEnv}
            spellCheck={false}
            autoComplete="off"
          />
        </div>
      ))}
      {error && <p className="text-xs text-danger-ink">{error}</p>}
      {cloud.configFromEnv ? (
        <p className="text-xs text-muted-foreground">
          Set by the <code className="font-mono">SLAVES_FIREBASE_*</code> environment variables.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="outline" disabled={!dirty || !complete || busy}>
            <SaveIcon /> Save config
          </Button>
          <span className="text-[11px] text-muted-foreground">
            Firebase console → Project settings → Your apps. Stored only in{" "}
            <code className="font-mono">.data/cloud.json</code>.
          </span>
        </div>
      )}
    </form>
  );
}

function SignedIn({ cloud }: { cloud: CloudStatus }) {
  const [busy, setBusy] = useState<"sync" | "sign-out" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (kind: "sync" | "sign-out") => {
    setBusy(kind);
    setError(await run(kind === "sync" ? api.cloudSync : api.cloudSignOut));
    setBusy(null);
  };
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted-foreground">Signed in as</dt>
        <dd className="truncate font-medium">{cloud.email}</dd>
        <dt className="text-muted-foreground">This computer</dt>
        <dd className="truncate">{cloud.machineName}</dd>
        <dt className="text-muted-foreground">Last synced</dt>
        <dd className="num">{cloud.lastSyncedAt ? formatTime(cloud.lastSyncedAt) : "Not yet"}</dd>
      </dl>
      {(error ?? cloud.error) && (
        <p className="flex items-start gap-1.5 rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger-ink" role="alert">
          <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
          {error ?? cloud.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy !== null || cloud.state === "needs-choice"} onClick={() => void act("sync")}>
          <RefreshCwIcon className={busy === "sync" || cloud.state === "syncing" ? "animate-spin" : undefined} /> Sync now
        </Button>
        <Button variant="ghost" disabled={busy !== null} onClick={() => void act("sign-out")}>
          <LogOutIcon /> Sign out
        </Button>
      </div>
      {cloud.machines.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="label-mono text-[11px] text-muted-foreground">Machines seen (one is active at a time)</span>
          <ul className="flex flex-col gap-1">
            {cloud.machines.map((m) => {
              const Icon = m.platform === "darwin" ? LaptopIcon : MonitorIcon;
              return (
                <li key={m.id} className="flex min-w-0 items-center gap-2 rounded-md border border-rule bg-surface px-2.5 py-1.5 text-[13px]">
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">{m.name}</span>
                  {m.current && <Badge variant="secondary">this one</Badge>}
                  {m.active && <Badge variant="success">active</Badge>}
                  {!!m.runningTasks && (
                    <span className="shrink-0 text-[11px] whitespace-nowrap text-muted-foreground">{m.runningTasks} running</span>
                  )}
                  <span className="ml-auto shrink-0 text-[11px] whitespace-nowrap text-muted-foreground">
                    {m.lastSeenAt ? `seen ${formatTime(m.lastSeenAt)}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

const CHOICES: { choice: CloudChoice; title: (machine: string) => string; detail: string }[] = [
  { choice: "cloud", title: () => "Use cloud settings", detail: "The cloud's copy replaces this computer's. Things only here are kept and uploaded." },
  { choice: "upload", title: (m) => `Upload this ${m}'s settings`, detail: "This computer's copy replaces the cloud's." },
  { choice: "merge", title: () => "Merge (newest wins per item)", detail: "Each repo, prompt, account and setting keeps its newest version." },
];

/** Asked once, on the first sign-in, when both the cloud and this computer have settings. */
function ChoiceDialog({ cloud }: { cloud: CloudStatus }) {
  const [busy, setBusy] = useState<CloudChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const open = cloud.state === "needs-choice" && !dismissed;
  useEffect(() => {
    if (cloud.state !== "needs-choice") setDismissed(false);
  }, [cloud.state]);
  const pick = async (choice: CloudChoice) => {
    setBusy(choice);
    setError(await run(() => api.cloudChoose(choice)));
    setBusy(null);
  };
  return (
    <>
      {cloud.state === "needs-choice" && dismissed && (
        <div className="px-4 pb-4">
          <Button variant="signal" onClick={() => setDismissed(false)}>
            <CloudIcon /> Choose how to sync
          </Button>
        </div>
      )}
      <Dialog open={open} onOpenChange={(o) => !o && setDismissed(true)}>
        <DialogContent>
          <DialogTitle>Both have settings</DialogTitle>
          <DialogDescription>
            The cloud already has settings, and so does this {cloud.machineName}. Pick how to bring them together. Your
            files are backed up first (Settings → Repaired data files lists the copies).
          </DialogDescription>
          <div className="flex flex-col gap-2">
            {CHOICES.map((c) => (
              <button
                key={c.choice}
                type="button"
                disabled={busy !== null}
                onClick={() => void pick(c.choice)}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-rule bg-surface px-3 py-2.5 text-left transition-colors hover:border-rule-strong",
                  "focus-visible:outline-2 focus-visible:outline-(--color-focus) disabled:cursor-default disabled:opacity-60",
                )}
              >
                <span className="flex items-center gap-2 text-[13px] font-medium">
                  {busy === c.choice && <Loader2Icon className="size-3.5 animate-spin" />}
                  {c.title(cloud.machineName)}
                </span>
                <span className="text-xs text-muted-foreground">{c.detail}</span>
              </button>
            ))}
          </div>
          {error && <p className="text-xs text-danger-ink">{error}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The sidebar's sync state: nothing while signed out, a quiet line when synced. */
export function CloudSyncIndicator({ compact = false }: { compact?: boolean }) {
  const cloud = useStore((s) => s.cloud);
  if (!cloud || cloud.state === "signed-out") return null;
  const trouble = cloud.state === "error" || cloud.state === "offline" || cloud.state === "needs-choice";
  const Icon = cloud.state === "offline" ? CloudOffIcon : cloud.state === "error" ? TriangleAlertIcon : CloudIcon;
  const title = cloud.error ? `${STATE_LABEL[cloud.state]}: ${cloud.error}` : STATE_LABEL[cloud.state];
  return (
    <a
      href="#/settings"
      title={title}
      aria-label={`Cloud sync: ${title}`}
      className={cn(
        "flex items-center gap-1.5 rounded-md text-[11px] whitespace-nowrap transition-colors hover:text-ink",
        "focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        trouble ? (cloud.state === "error" ? "text-danger-ink" : "text-warning-ink") : "text-muted-foreground",
      )}
    >
      {/* Only a sync in progress spins (it takes a moment); waiting to connect stays still. */}
      {cloud.state === "syncing" ? (
        <Loader2Icon className="size-3 animate-spin" />
      ) : (
        <Icon className="size-3" />
      )}
      {!compact && STATE_LABEL[cloud.state]}
    </a>
  );
}

// Closing the alert hides it until the app is opened again (kept in memory only, not saved).
let pathMissingDismissed = false;

/** "2 repos need their path on this PC", linking to the first one (Repos page). Can be closed for this session. */
export function PathMissingAlert() {
  const cloud = useStore((s) => s.cloud);
  const [dismissed, setDismissed] = useState(pathMissingDismissed);
  const missing = cloud?.pathMissing;
  if (dismissed || !missing || missing.count === 0) return null;
  const machine = cloud?.machineName ?? "computer";
  return (
    <div className="px-4 pt-3 lg:px-8">
      <div className="flex items-start gap-1.5 rounded-md bg-warning-soft py-1.5 pr-1.5 pl-2.5 text-xs text-warning-ink" role="status">
        <a
          href={`#/repos?repo=${encodeURIComponent(missing.firstRepoId ?? "")}`}
          className="flex min-w-0 flex-1 items-start gap-1.5 hover:underline focus-visible:outline-2 focus-visible:outline-(--color-focus)"
        >
          <TriangleAlertIcon className="mt-px size-3.5 shrink-0" />
          <span>
            {missing.count === 1 ? "1 repo needs its path" : `${missing.count} repos need their path`} on this {machine}.
            Set {missing.count === 1 ? "it" : "them"} on the Repos page.
          </span>
        </a>
        <button
          type="button"
          aria-label="Close"
          title="Close (shows again next time the app opens)"
          onClick={() => {
            pathMissingDismissed = true;
            setDismissed(true);
          }}
          className="-my-0.5 shrink-0 rounded-sm p-0.5 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
        >
          <XIcon className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
