/**
 * Cloud sync: your settings follow you between machines through your own Firebase project.
 *
 * - Logins never sync: no cli-config folder, Keychain entry or token is read or uploaded. An account
 *   that arrives from another machine shows logged out here until you log in on this one.
 * - The browser never talks to Firebase: this service (in the server) does all of it.
 * - Repo paths are per machine (`paths[machineId]`); SSH repos keep one shared path. A repo without a
 *   usable path here is `path-missing` and its tasks wait.
 * - Never uploaded: the Desktop app's settings (desktop.json), the queue, history, activity, attachments
 *   (files), cli-config/, Data recoveries, github-issues.json, and anything with a token.
 *
 * Changes saved here are uploaded right after (debounced); the other machines' changes arrive through
 * a Firestore listener while the app is open. Nothing polls. Signed out, none of this runs.
 */
import { randomUUID } from "node:crypto";
import { hostname as osHostname } from "node:os";
import {
  type CloudActiveMachine,
  type CloudFile,
  AntigravitySettings,
  ClaudeCodeSettings,
  type CloudChoice,
  type CloudLock,
  type CloudMachine,
  type CloudStatus,
  type CloudSyncState,
  CursorAgentSettings,
  FirebaseConfig,
  formatLocalIso,
  type LabelColor,
  LabelColor as LabelColorSchema,
  localMachineName,
  ProviderId,
  RepoPrompt,
  SavedPrompt,
  type SettingsFile,
  PLATFORM_KEYS,
  type QueueFile,
} from "@my-ai-slaves/shared";
import { z } from "zod";
import type { DataStores } from "../../storage/data-stores";
import type { AccountService, SyncedAccountFields } from "../account-service";
import { badRequest, conflict } from "../common";
import type { PromptLibrary } from "../prompt-library";
import type { RepoService, SyncedRepoFields } from "../repo-service";
import { saveSettings } from "../settings";
import { hiddenHere } from "../visibility";
import {
  type CloudCredentials,
  CloudError,
  type CloudListener,
  type CloudStore,
  type CloudStoreFactory,
  type CloudUser,
  LEASE_PATH,
} from "./cloud-store";
import {
  afterWrite,
  binaryFor,
  type CloudDoc,
  COLLECTIONS,
  collectionOf,
  type DocData,
  hashDoc,
  idOf,
  isBlankLocal,
  isTombstone,
  type LocalData,
  localDocs,
  localStamp,
  MACHINE_COLLECTIONS,
  mergeDeep,
  otherPathOf,
  remoteHash,
  repoPathFor,
  uploadData,
} from "./docs";

/** How long after a local save the upload waits (several saves in a row go up together). */
export const PUSH_DEBOUNCE_MS = 1500;
/** Reconnecting after an error while signed in: 30 s, doubling each time, at most 15 min. */
export const RETRY_BASE_MS = 30_000;
/**
 * Firestore never fails a write it can't send: it keeps it queued until the backend is reachable and
 * then sends it unchanged. An upload still out after this long is given up on (and the store closed,
 * which drops the queued copy), so it can't land later over a newer edit from another machine.
 */
export const WRITE_TIMEOUT_MS = 20_000;
/** Quitting and signing out never wait longer than this for a sync still running. */
export const SHUTDOWN_WAIT_MS = 3_000;
export const RETRY_MAX_MS = 15 * 60_000;
/** Coming back to the window reconnects an offline Firebase at most this often. */
export const RECONNECT_GAP_MS = 5_000;
/** How long after a queue write this machine's write count is reported (several writes report once). */
export const QUEUE_REPORT_MS = 3_000;
/**
 * How long the queue waits for the lease to be read after starting or waking up before the last known state
 * counts after all (Firebase unreachable, e.g. blocked, must not stop the queue for good).
 */
export const CONFIRM_WAIT_MS = 60_000;
/** Why the queue waits while the lease hasn't been read since starting or waking up. */
export const CONFIRMING_NOTE = "Checking which computer is active…";
/** Lease reads that fail with these are "can't reach Firebase": tried again once it is back. */
const UNREACHABLE = new Set(["unavailable", "deadline-exceeded", "cancelled"]);

export interface CloudSyncDeps {
  stores: DataStores;
  accounts: AccountService;
  repos: RepoService;
  prompts: PromptLibrary;
  storeFactory: CloudStoreFactory;
  /** Repos in a running task: a pulled change that would affect them waits until the run ends. */
  busyRepoIds: () => Set<string>;
  /** Pushes the status to the page (the `cloud` WebSocket topic). */
  onStatus: (status: CloudStatus) => void;
  /** After pulled changes were applied (the queue re-checks what can run, lists are re-sent). */
  onApplied?: () => void;
  /** Tasks running here, as the app shows them (hidden repos left out): the lock overlay and `runningTasks`. */
  runningTasks?: () => Promise<{ id: string; title: string }[]>;
  /** Another machine became the active one (true), or this one is again (false). */
  onLockChanged?: (locked: boolean) => void;
  /** What holds the queue and issue polling here changed (see `holdReason()`; null = nothing holds them). */
  onHoldChanged?: (reason: string | null) => void;
  /** A system notification, for when this machine gets locked (the desktop app shows it only in the background). */
  onNotify?: (title: string, body: string) => void;
  /** This machine's own name (default: the OS hostname). */
  hostname?: () => string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  now?: () => Date;
  debounceMs?: number;
  /** How long the queue waits for the lease after starting or waking (default CONFIRM_WAIT_MS). */
  confirmWaitMs?: number;
  /** How long after a queue write its count is reported (default QUEUE_REPORT_MS). */
  queueReportMs?: number;
  retryBaseMs?: number;
  /** How long an upload may take before it counts as failed (default WRITE_TIMEOUT_MS). */
  writeTimeoutMs?: number;
  /** How long quitting / signing out waits for a sync still running (default SHUTDOWN_WAIT_MS). */
  shutdownWaitMs?: number;
}

type Mode = "normal" | CloudChoice;

const ENV_KEYS = {
  apiKey: "SLAVES_FIREBASE_API_KEY",
  authDomain: "SLAVES_FIREBASE_AUTH_DOMAIN",
  projectId: "SLAVES_FIREBASE_PROJECT_ID",
  appId: "SLAVES_FIREBASE_APP_ID",
} as const;

/** Applied in this order, so a repo's accounts and committer exist before the repo points at them. */
const APPLY_ORDER: Record<string, number> = Object.fromEntries(COLLECTIONS.map((c, i) => [c, i]));
const byApplyOrder = (a: string, b: string) => (APPLY_ORDER[collectionOf(a)] ?? 99) - (APPLY_ORDER[collectionOf(b)] ?? 99) || (a < b ? -1 : 1);

export class CloudSync {
  private store: CloudStore | null = null;
  private listener: CloudListener | null = null;
  private user: CloudUser | null = null;
  private state: CloudSyncState = "signed-out";
  private error: string | null = null;
  private online = true;
  /** The cloud's documents as last seen (full content, every machine's keys). */
  private remote = new Map<string, DocData>();
  private revision = 0;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  /** One sync at a time; a request while one runs makes exactly one more run after it. */
  private running: Promise<void> | null = null;
  private again = false;
  private lastStatusJson = "";
  /** Pulled changes that couldn't be applied yet (a running task, queued tasks): logged once each. */
  private readonly deferred = new Set<string>();
  /** Changes this service is writing to the data files right now: they aren't local edits. */
  private applying = false;
  private readonly now: () => Date;
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;
  /** Signed in (or a saved login being restored): only then does anything retry after an error. */
  private wanted = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  /** A retry that waits for a window to be the active one again. */
  private retryPending = false;
  /** Whether a window of the app is the active one (told by the page over the WebSocket). */
  private windowActive = false;
  /** When reconnect() was last asked for (window focus asks at most every RECONNECT_GAP_MS). */
  private lastReconnect = 0;

  // ── one active machine at a time (the lease, `presence/active`) ──
  private prepared = false;
  private machineId: string | null = null;
  /** The lease was read from the server since connecting (until then, the last known holder counts). */
  private leaseKnown = false;
  /** The last known holder, kept in cloud.json so a start while offline knows whether it was locked. */
  private lastActive: CloudFile["activeMachine"] = null;
  /** Signing in here makes this machine the active one: never locked while that claim waits. */
  private forceClaim = false;
  /** Take over here, clicked: the holder seen then (it must still hold it). Waits while Firebase is unreachable. */
  private pendingTakeOver: { expect: string | null } | null = null;
  private takeOverLost: string | null = null;
  private claiming: Promise<void> | null = null;
  private wasLocked = false;
  /** When this machine got locked (local clock, only compared with this machine's own `dirty` stamps). */
  private lockedAt: string | null = null;
  /** The `runningTasks` last written to this machine's document (null = not written since connecting). */
  private runningWritten: number | null = null;
  private runningChain: Promise<void> = Promise.resolve();
  /**
   * The lease was read from the server since this process started and since the computer last woke up.
   * Until then nothing new starts here, even on a machine last known as the active one: after a sleep,
   * another computer may have taken over (and the data folder may be about to get its queue).
   */
  private leaseConfirmed = false;
  private confirming: Promise<void> | null = null;
  private confirmTimer: ReturnType<typeof setTimeout> | null = null;
  /** This machine's queue write count: the highest it has seen for itself (in the file, reported or written). */
  private queueCount = 0;
  private queueReported: number | null = null;
  private queueReportTimer: ReturnType<typeof setTimeout> | null = null;
  /** Active here, but this folder's queue is missing writes another machine sharing it reported. */
  private catchingUp: NonNullable<CloudLock["catchingUp"]> | null = null;
  /** Active with a confirmed lease as of the last publish (the catch-up check runs when this becomes true). */
  private wasActiveConfirmed = false;
  private lastHold: string | null = null;

  constructor(private readonly deps: CloudSyncDeps) {
    this.now = deps.now ?? (() => new Date());
    this.env = deps.env ?? process.env;
    this.platform = deps.platform ?? process.platform;
    deps.stores.onSyncedChange(() => this.localChanged());
    deps.stores.stampQueueWrites((queue) => this.stampQueue(queue));
    deps.repos.onChange(() => void this.publish());
    // Signed out, no repo is path-missing: the app is the one you had before sync.
    deps.repos.setCloudActive(() => this.user !== null);
  }

  // ── lifecycle ───────────────────────────────────────────────────────────

  /**
   * Signs in again with the saved login, if there is one. With no Firebase config or no saved login
   * nothing happens: no file is written, the Firebase SDK isn't loaded, nothing connects or waits.
   */
  async init(): Promise<void> {
    await this.prepare();
    const config = await this.config();
    if (!config || !this.wanted) return this.publish();
    await this.reconnect(config);
  }

  /**
   * Reads what is needed to know, before anything runs, whether this machine starts locked (a saved
   * login and another machine last known as the active one). Reads only; writes nothing. The server
   * awaits it before the queue starts.
   */
  async prepare(): Promise<void> {
    if (this.prepared) return;
    this.prepared = true;
    const config = await this.config();
    const hasSession = Object.keys((await this.deps.stores.cloudSession.read()).entries).length > 0;
    if (!config || !hasSession) return;
    const cloud = await this.deps.stores.cloud.read();
    // cloud.json made on the other kind of computer: this one gets its own id when it connects.
    this.machineId = this.otherKindOfMachine(cloud) ? null : cloud.machineId;
    this.lastActive = cloud.activeMachine ?? null;
    this.wanted = true;
    this.startConfirmWait();
    // Locked from the start, quietly (no notification for how the app was left).
    this.wasLocked = this.isLocked();
    this.lockedAt = this.wasLocked ? formatLocalIso(this.now()) : null;
  }

  /** Opens the store and restores the saved login; a failure is shown and retried (with backoff). */
  private async reconnect(config: FirebaseConfig): Promise<void> {
    await this.closeStore();
    this.error = null;
    this.setState("connecting");
    try {
      const store = await this.open(config);
      const user = await store.restore();
      if (!this.wanted || this.store !== store) return; // signed out meanwhile
      if (!user) {
        // The saved login is gone or expired: signed out, local data as it is.
        this.wanted = false;
        await this.closeStore();
        this.user = null;
        return this.setState("signed-out");
      }
      await this.connect(user);
    } catch (error) {
      this.fail(error);
    }
  }

  /** The page's window became the active one, or stopped being it. Retries only run while one is. */
  setWindowActive(active: boolean): void {
    this.windowActive = active;
    if (active && this.retryPending) this.scheduleRetry();
    // Back at the window (the Mac woke up, say): connect now instead of waiting out Firestore's backoff.
    if (active) this.reconnectNow(false);
    // A lease read that failed (offline after a wake) is tried again when you come back to the window.
    if (active && !this.leaseConfirmed) void this.confirmLease();
  }

  /**
   * Firebase looks unreachable while signed in: drop and reopen the connection now. Firestore otherwise
   * waits up to a minute between reconnect attempts, and a Take over here would wait with it.
   */
  private reconnectNow(force: boolean): void {
    if (this.online || !this.store || !this.user || !this.leaseKnown) return;
    const now = Date.now();
    if (!force && now - this.lastReconnect < RECONNECT_GAP_MS) return;
    this.lastReconnect = now;
    void this.store.reconnect().catch(() => undefined);
  }

  private scheduleRetry(): void {
    if (!this.wanted || this.retryTimer) return;
    if (!this.windowActive) {
      this.retryPending = true;
      return;
    }
    this.retryPending = false;
    const base = this.deps.retryBaseMs ?? RETRY_BASE_MS;
    const delay = Math.min(base * 2 ** this.retryAttempt, RETRY_MAX_MS);
    this.retryAttempt++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.wanted || this.state !== "error") return;
      void this.config().then((config) => {
        if (!config) {
          this.wanted = false;
          this.user = null;
          return this.setState("signed-out");
        }
        return this.reconnect(config);
      });
    }, delay);
    this.retryTimer.unref?.();
  }

  private stopRetrying(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retryPending = false;
    this.retryAttempt = 0;
  }

  /** This machine's id in the cloud, made the first time you sign in (not before: signed out, nothing is written). */
  private async ensureMachine(): Promise<void> {
    const cloud = await this.deps.stores.cloud.read();
    if (cloud.machineId && cloud.machineName && !this.otherKindOfMachine(cloud)) {
      this.machineId = cloud.machineId;
      return;
    }
    const saved = await this.deps.stores.cloud.update((c) => {
      if (this.otherKindOfMachine(c)) {
        // The data folder (and its cloud.json) came from a Mac onto a PC or the other way round, e.g. one
        // folder on a synced drive: keeping that machine's id would read and overwrite its repo paths
        // and CLI commands as this computer's. This computer is a new machine in the cloud.
        c.machineId = randomUUID();
        c.machineName = localMachineName(this.platform);
      }
      c.machineId ??= randomUUID();
      if (!c.machineName) c.machineName = localMachineName(this.platform);
    });
    this.machineId = saved.machineId;
  }

  /** cloud.json was made on a Mac and this is a PC (or the other way round). */
  private otherKindOfMachine(cloud: Pick<CloudFile, "machineName">): boolean {
    const here = localMachineName(this.platform);
    return (cloud.machineName === "Mac" || cloud.machineName === "PC") && cloud.machineName !== here;
  }

  /** "Largs-MacBook-Pro (Mac)": the kind of machine plus its own name, so two Macs can be told apart. */
  private displayName(): string {
    const kind = localMachineName(this.platform);
    const host = (this.deps.hostname ?? osHostname)().split(".")[0]?.trim() ?? "";
    return host ? `${host} (${kind})` : kind;
  }

  async shutdown(): Promise<void> {
    this.wanted = false;
    this.stopRetrying();
    this.stopQueueReport();
    this.stopConfirmWait();
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    await this.waitForRunning();
    await this.closeStore();
  }

  /** The sync still running, if any, but never longer than `shutdownWaitMs`. */
  private async waitForRunning(): Promise<void> {
    const running = this.running;
    if (!running) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bound = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.deps.shutdownWaitMs ?? SHUTDOWN_WAIT_MS);
    });
    await Promise.race([running.catch(() => undefined), bound]);
    clearTimeout(timer);
  }

  /** `store.write`, failing (instead of waiting for ever) when it doesn't settle in time. */
  private async boundedWrite(store: CloudStore, docs: CloudDoc[]): Promise<void> {
    await this.bounded(store.write(docs), "Can't reach Firebase: the upload didn't finish. It is tried again later.");
  }

  /** A Firebase call, failing with `deadline-exceeded` (instead of waiting for ever) when it doesn't settle in time. */
  private async bounded<T>(call: Promise<T>, message = "Can't reach Firebase."): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new CloudError(message, "deadline-exceeded")), this.deps.writeTimeoutMs ?? WRITE_TIMEOUT_MS);
    });
    try {
      return await Promise.race([call, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  // ── what the page calls ─────────────────────────────────────────────────

  async status(): Promise<CloudStatus> {
    const cloud = await this.deps.stores.cloud.read();
    const config = await this.config();
    const machines: CloudMachine[] = [];
    for (const [path, data] of this.remote) {
      if (collectionOf(path) !== "machines" || isTombstone(data)) continue;
      machines.push({
        id: idOf(path),
        name: typeof data.name === "string" ? data.name : "computer",
        platform: typeof data.platform === "string" ? data.platform : "",
        lastSeenAt: typeof data.lastSeenAt === "string" ? data.lastSeenAt : null,
        current: idOf(path) === cloud.machineId,
        active: idOf(path) === this.holderId(),
        runningTasks: typeof data.runningTasks === "number" ? data.runningTasks : 0,
      });
    }
    const shown = withoutOlderEntries(machines);
    shown.sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name));
    return {
      state: this.state,
      email: this.user?.email ?? null,
      machineId: cloud.machineId ?? "",
      machineName: cloud.machineName || localMachineName(this.platform),
      lastSyncedAt: cloud.lastSyncedAt,
      error: this.error,
      config,
      configFromEnv: this.envConfig() !== null,
      machines: shown,
      pathMissing: this.user ? await this.pathMissing() : { count: 0, firstRepoId: null },
      revision: this.revision,
      ...(this.signedIn() ? { lock: await this.lockStatus() } : {}),
    };
  }

  // ── one active machine ──────────────────────────────────────────────────

  private signedIn(): boolean {
    return this.wanted || this.user !== null;
  }

  /** The machine holding the lease: the server's copy once read, else the last one known here. */
  private holderId(): string | null {
    if (!this.signedIn()) return null;
    if (this.leaseKnown) {
      const id = this.remote.get(LEASE_PATH)?.machineId;
      return typeof id === "string" ? id : null;
    }
    return this.lastActive?.machineId ?? null;
  }

  /**
   * Another machine is the active one. Signed out: never. While unsure (offline), the last known state
   * holds: an active machine stays usable, a locked one stays locked.
   */
  isLocked(): boolean {
    if (!this.signedIn() || this.forceClaim || !this.machineId) return false;
    const holder = this.holderId();
    return holder !== null && holder !== this.machineId;
  }

  /** Why nothing may start or change here (the queue's note and the 423 message), or null. */
  lockedReason(): string | null {
    if (this.isLocked()) return `My AI Slaves is active on ${this.activeMachine()?.name ?? "another computer"}. Take over here to use this one.`;
    if (this.catchingUp) return `Waiting for ${this.catchingUp.name}'s latest queue changes to reach this data folder.`;
    return null;
  }

  /**
   * Why nothing new may start here (queued tasks, replies, fallbacks, issue polling), or null: locked,
   * waiting for the queue to catch up, or the lease not read since starting or waking up. Only the first
   * two refuse changes (`lockedReason`); a machine checking the lease stays usable for edits.
   */
  holdReason(): string | null {
    const locked = this.lockedReason();
    if (locked) return locked;
    // A connection that failed with an error (not offline) leaves the last known state in charge.
    if (this.signedIn() && !this.leaseConfirmed && this.state !== "error") return CONFIRMING_NOTE;
    return null;
  }

  /** The computer woke from sleep (told by the desktop app): read the lease again before starting anything. */
  resumed(): void {
    if (!this.signedIn()) return;
    this.leaseConfirmed = false;
    this.startConfirmWait();
    void this.publish();
    void this.confirmLease(true);
  }

  /** Until the lease is read, or this long has passed (then the last known state counts after all). */
  private startConfirmWait(): void {
    this.stopConfirmWait();
    this.confirmTimer = setTimeout(() => {
      this.confirmTimer = null;
      if (this.leaseConfirmed || !this.signedIn()) return;
      console.warn("[cloud] couldn't read which computer is active; going on as the last known state says");
      this.leaseConfirmed = true;
      void this.publish();
    }, this.deps.confirmWaitMs ?? CONFIRM_WAIT_MS);
    this.confirmTimer.unref?.();
  }

  private stopConfirmWait(): void {
    if (this.confirmTimer) clearTimeout(this.confirmTimer);
    this.confirmTimer = null;
  }

  /**
   * Reads the lease from the server (after reconnecting, when the computer just woke: its connection may
   * have died while it slept without anything noticing yet). Unreachable: tried again once Firebase is back.
   */
  private confirmLease(reconnect = false): Promise<void> {
    if (this.confirming) return this.confirming;
    const run = (async () => {
      const store = this.store;
      // Not connected yet: the first read when it connects confirms it.
      if (!store || !this.user || !this.leaseKnown || this.leaseConfirmed) return;
      if (reconnect) await store.reconnect().catch(() => undefined);
      let lease: DocData | null;
      try {
        lease = await this.bounded(store.readLease());
      } catch (error) {
        if (this.store !== store) return;
        const code = error instanceof CloudError ? error.code : "";
        if (UNREACHABLE.has(code)) return;
        console.warn(`[cloud] reading the active machine: ${(error as Error).message}`);
        this.leaseConfirmed = true; // a broken setup never holds the queue: the last known state counts
        this.stopConfirmWait();
        await this.publish();
        return;
      }
      if (this.store !== store) return;
      if (lease) this.remote.set(LEASE_PATH, lease);
      this.leaseConfirmed = true;
      this.stopConfirmWait();
      await this.leaseUpdated();
    })().finally(() => {
      this.confirming = null;
    });
    this.confirming = run;
    return run;
  }

  /** "Use this copy anyway": stop waiting for the other machine's queue changes. */
  async useLocalQueue(): Promise<CloudStatus> {
    if (!this.signedIn()) throw conflict("Sign in first.");
    if (this.catchingUp) {
      console.warn(`[cloud] using this folder's queue without ${this.catchingUp.name}'s latest changes`);
      this.catchingUp = null;
      await this.publish();
    }
    return this.status();
  }

  /** `queue.json` was changed by someone else (the other computer's write arrived): caught up yet? */
  queueChanged(): void {
    if (this.catchingUp) void this.checkCatchUp(false);
  }

  /**
   * Whether this folder's queue holds every write the other machines sharing it reported. `start`: this
   * machine just became the active one (the only time a wait starts); otherwise it can only end one.
   */
  private async checkCatchUp(start: boolean): Promise<void> {
    if (!start && !this.catchingUp) return;
    let writes: Record<string, number>;
    try {
      writes = (await this.deps.stores.queue.read()).writes ?? {};
    } catch {
      return;
    }
    let behind: NonNullable<CloudLock["catchingUp"]> | null = null;
    for (const [path, doc] of this.remote) {
      if (collectionOf(path) !== "machines" || isTombstone(doc)) continue;
      const id = idOf(path);
      const here = writes[id];
      // A machine that never wrote this folder's queue doesn't share it (its own data folder): never waited for.
      if (id === this.machineId || here === undefined || typeof doc.queueWrites !== "number" || doc.queueWrites <= here) continue;
      const kind = localMachineName(typeof doc.platform === "string" ? doc.platform : "");
      behind = { machineId: id, name: typeof doc.name === "string" && doc.name ? doc.name : kind, kind };
      break;
    }
    if (start ? !this.activeConfirmed() : !this.catchingUp) return;
    if (!start && behind) return; // still waiting (for this one or another)
    if (JSON.stringify(behind) === JSON.stringify(this.catchingUp)) return;
    if (behind) console.warn(`[cloud] waiting for ${behind.name}'s latest queue changes to reach this data folder`);
    this.catchingUp = behind;
    await this.publish();
  }

  /** Signed in, the lease read since starting or waking, and this machine holds it. */
  private activeConfirmed(): boolean {
    return this.user !== null && this.leaseKnown && this.leaseConfirmed && this.machineId !== null && !this.isLocked();
  }

  /** Counts this machine's write of the queue (signed in only), and reports it a moment later. */
  private stampQueue(queue: QueueFile): void {
    const id = this.signedIn() ? this.machineId : null;
    if (!id) return;
    const count = Math.max(queue.writes?.[id] ?? 0, this.queueCount) + 1;
    queue.writes = { ...queue.writes, [id]: count };
    this.queueCount = count;
    if (this.queueReportTimer || !this.store) return;
    this.queueReportTimer = setTimeout(() => {
      this.queueReportTimer = null;
      void this.reportQueueWrites();
    }, this.deps.queueReportMs ?? QUEUE_REPORT_MS);
    this.queueReportTimer.unref?.();
  }

  private stopQueueReport(): void {
    if (this.queueReportTimer) clearTimeout(this.queueReportTimer);
    this.queueReportTimer = null;
  }

  /** Writes this machine's queue write count to its machine document, when it changed. */
  private async reportQueueWrites(): Promise<void> {
    this.stopQueueReport();
    const store = this.store;
    const machineId = this.machineId;
    const count = this.queueCount;
    // Offline: reported once Firebase is back (onState).
    if (!store || !this.user || !machineId || !this.online || count === this.queueReported) return;
    const path = `machines/${machineId}`;
    const data = { queueWrites: count, updatedAt: formatLocalIso(this.now()), updatedBy: machineId };
    this.remote.set(path, mergeDeep(this.remote.get(path) ?? {}, data));
    try {
      await this.boundedWrite(store, [{ path, data }]);
      this.queueReported = Math.max(this.queueReported ?? 0, count);
    } catch {
      // Reported again with the next write, or when Firebase is back.
    }
  }

  private activeMachine(): CloudActiveMachine | null {
    const id = this.holderId();
    if (!id) return null;
    const lease = this.leaseKnown ? this.remote.get(LEASE_PATH) : undefined;
    const known = lease
      ? {
          name: typeof lease.machineName === "string" ? lease.machineName : "",
          platform: typeof lease.platform === "string" ? lease.platform : "",
          since: typeof lease.since === "string" ? lease.since : null,
        }
      : (this.lastActive ?? { name: "", platform: "", since: null });
    const machine = this.remote.get(`machines/${id}`);
    const running = typeof machine?.runningTasks === "number" ? machine.runningTasks : typeof lease?.runningTasks === "number" ? lease.runningTasks : 0;
    const kind = localMachineName(known.platform);
    return { machineId: id, name: known.name || (typeof machine?.name === "string" ? machine.name : kind), kind, platform: known.platform, since: known.since, runningTasks: running };
  }

  private async lockStatus(): Promise<NonNullable<CloudStatus["lock"]>> {
    const locked = this.isLocked();
    return {
      locked,
      active: this.activeMachine(),
      running: locked ? ((await this.deps.runningTasks?.().catch(() => [])) ?? []) : [],
      takeOverPending: locked && this.pendingTakeOver !== null,
      offline: locked && !this.online,
      ...(this.catchingUp && !locked ? { catchingUp: this.catchingUp } : {}),
    };
  }

  /**
   * Take over here: makes this machine the active one (a Firestore transaction, so of two machines
   * clicking at once exactly one wins). With Firebase unreachable it waits and is applied once it's back.
   */
  async takeOver(): Promise<CloudStatus> {
    if (!this.signedIn()) throw conflict("Sign in first.");
    if (!this.isLocked()) return this.status();
    this.pendingTakeOver = { expect: this.holderId() };
    this.takeOverLost = null;
    // Offline: the claim goes the moment the listener says it's back (onState → flushClaim).
    this.reconnectNow(true);
    await this.publish();
    await this.flushClaim();
    const lost = this.takeOverLost;
    this.takeOverLost = null;
    if (lost) throw conflict(lost);
    return this.status();
  }

  /** Sends the waiting claim (sign-in or Take over here) once connected and online. */
  private flushClaim(): Promise<void> {
    if (this.claiming) return this.claiming.then(() => (this.forceClaim || this.pendingTakeOver ? this.flushClaim() : undefined));
    const run = (async () => {
      const store = this.store;
      const machineId = this.machineId;
      if (!store || !this.user || !machineId || !this.online || !this.leaseKnown) return;
      const force = this.forceClaim;
      const pending = this.pendingTakeOver;
      if (!force && !pending) return;
      const running = (await this.deps.runningTasks?.().catch(() => [])) ?? [];
      const claim = { machineId, machineName: this.displayName(), platform: this.platform, runningTasks: running.length };
      let won: boolean;
      try {
        won = await store.claimLease(claim, force ? undefined : pending?.expect);
      } catch (error) {
        if (this.store !== store) return;
        const code = error instanceof CloudError ? error.code : "";
        // Unreachable: it stays waiting and is sent again once Firebase is back.
        if (["unavailable", "deadline-exceeded", "failed-precondition", "cancelled"].includes(code) || !this.online) return;
        if (force) this.forceClaim = false;
        if (this.pendingTakeOver === pending) this.pendingTakeOver = null;
        if (pending) this.takeOverLost = `Couldn't take over: ${(error as Error).message}`;
        console.warn(`[cloud] claiming the active machine: ${(error as Error).message}`);
        await this.leaseUpdated();
        return;
      }
      if (this.store !== store) return;
      if (force) this.forceClaim = false;
      if (this.pendingTakeOver === pending) this.pendingTakeOver = null;
      if (won) {
        // As Firestore will have it (the echo brings the server's times).
        const before = this.remote.get(LEASE_PATH);
        this.remote.set(LEASE_PATH, { ...claim, since: before?.machineId === machineId ? before.since : null });
      } else if (pending) {
        this.takeOverLost = `${this.activeMachine()?.name ?? "Another computer"} took over first. Take over again to use this one.`;
      }
      await this.leaseUpdated();
    })().finally(() => {
      this.claiming = null;
    });
    this.claiming = run;
    return run;
  }

  /** The lease changed (read, pushed, claimed): remember the holder, lock or unlock. */
  private async leaseUpdated(): Promise<void> {
    if (this.leaseKnown && this.user) {
      const lease = this.remote.get(LEASE_PATH);
      const next =
        lease && typeof lease.machineId === "string"
          ? {
              machineId: lease.machineId,
              name: typeof lease.machineName === "string" ? lease.machineName : "",
              platform: typeof lease.platform === "string" ? lease.platform : "",
              since: typeof lease.since === "string" ? lease.since : null,
            }
          : null;
      if (JSON.stringify(next) !== JSON.stringify(this.lastActive ?? null)) {
        this.lastActive = next;
        await this.deps.stores.cloud
          .update((c) => {
            c.activeMachine = next;
          })
          .catch(() => undefined);
      }
    }
    await this.publish();
  }

  /** Locks or unlocks when the state changed (called on every status publish). */
  private checkLock(): void {
    const locked = this.isLocked();
    if (locked === this.wasLocked) return;
    this.wasLocked = locked;
    this.lockedAt = locked ? formatLocalIso(this.now()) : null;
    if (locked) {
      // The machine taking over compares its folder's queue with this count: report it now, not in a few seconds.
      this.catchingUp = null;
      void this.reportQueueWrites();
      // Running tasks finish; one notification if the window isn't the one in use (no sound, no repeat).
      if (!this.windowActive) this.deps.onNotify?.(`My AI Slaves is now active on ${this.otherName()}`, "Changes made there sync here.");
    } else if (this.isLinked()) {
      this.schedule(0); // anything held back while locked goes up now
    }
    this.deps.onLockChanged?.(locked);
  }

  /** "your PC" (or the full name when it's the same kind of machine as this one). */
  private otherName(): string {
    const active = this.activeMachine();
    if (!active) return "another computer";
    return active.kind !== localMachineName(this.platform) && active.kind !== "computer" ? `your ${active.kind}` : active.name;
  }

  /** A task started or stopped here: `runningTasks` is written only when the number changed. */
  runsChanged(): void {
    if (!this.user || !this.store) return;
    this.runningChain = this.runningChain.then(() => this.writeRunning()).catch(() => undefined);
  }

  private async writeRunning(): Promise<void> {
    const store = this.store;
    const machineId = this.machineId;
    if (!store || !this.user || !machineId) return;
    const count = ((await this.deps.runningTasks?.().catch(() => [])) ?? []).length;
    if (count !== this.runningWritten) {
      this.runningWritten = count;
      const path = `machines/${machineId}`;
      const data = { runningTasks: count, updatedAt: formatLocalIso(this.now()), updatedBy: machineId };
      this.remote.set(path, mergeDeep(this.remote.get(path) ?? {}, data));
      try {
        await this.boundedWrite(store, [{ path, data }]);
        if (this.leaseKnown && this.holderId() === machineId) await store.setLeaseRunning(machineId, count);
      } catch {
        this.runningWritten = null; // written again with the next change
      }
    }
    await this.publish();
  }

  async setConfig(input: unknown): Promise<CloudStatus> {
    if (this.envConfig()) throw conflict("The Firebase config comes from the SLAVES_FIREBASE_* environment variables.");
    if (this.user) throw conflict("Sign out before changing the Firebase config.");
    const config = FirebaseConfig.parse(input);
    await this.ensureMachine();
    await this.deps.stores.cloud.update((c) => {
      c.firebase = config;
    });
    await this.publish();
    return this.status();
  }

  async signIn(credentials: CloudCredentials): Promise<CloudStatus> {
    const config = await this.config();
    if (!config) throw badRequest("Fill in the Firebase config first.");
    if (this.user) throw conflict("Already signed in. Sign out first.");
    this.stopRetrying();
    this.wanted = false;
    this.error = null;
    this.setState("connecting");
    try {
      await this.closeStore();
      const user = await (await this.open(config)).signIn(credentials);
      this.wanted = true;
      // The machine you sign in on becomes the active one (the others lock).
      this.forceClaim = true;
      this.startConfirmWait();
      await this.connect(user);
    } catch (error) {
      this.wanted = false;
      this.forceClaim = false;
      await this.store?.signOut();
      await this.closeStore();
      await this.deps.stores.cloudSession.remove();
      this.user = null;
      this.state = "signed-out";
      this.error = error instanceof CloudError ? error.message : `Sign-in failed: ${(error as Error).message}`;
      await this.publish();
      throw badRequest(this.error);
    }
    return this.status();
  }

  /**
   * Stops the listener, deletes cloud-session.json and leaves every local file as it is: the app is
   * the signed-out one again straight away (no restart).
   */
  async signOut(): Promise<CloudStatus> {
    const wasSignedIn = this.wanted || this.user !== null || this.store !== null;
    this.wanted = false;
    this.stopRetrying();
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    await this.waitForRunning();
    // Upload what's still waiting first, so nothing saved here is lost (never while offline: it
    // would only queue in the SDK; the edit stays marked in cloud.json for the next sign-in).
    if (this.online && !this.running && (this.state === "synced" || this.state === "syncing")) await this.sync("normal").catch(() => undefined);
    await this.store?.signOut();
    await this.closeStore();
    // Firebase's own sign-out clears its saved login; the file goes too, so nothing of it is left.
    await this.deps.stores.cloudSession.remove();
    if (wasSignedIn) this.revision++; // the pages reload: no repo is path-missing any more
    this.user = null;
    this.remote.clear();
    // Signed out, nothing is ever locked. The lease stays as it is: the next sign-in or take over claims it.
    this.forceClaim = false;
    this.pendingTakeOver = null;
    this.runningWritten = null;
    this.lastActive = null;
    this.stopQueueReport();
    this.queueReported = null;
    this.catchingUp = null;
    this.leaseConfirmed = false;
    this.stopConfirmWait();
    this.error = null;
    this.setState("signed-out");
    return this.status();
  }

  /** The first sign-in's answer: back up the local files, then sync the way you picked. */
  async choose(choice: CloudChoice): Promise<CloudStatus> {
    if (this.state !== "needs-choice" || !this.user) throw conflict("Nothing to choose right now.");
    await this.deps.stores.backupForSync();
    await this.firstSync(choice);
    return this.status();
  }

  async syncNow(): Promise<CloudStatus> {
    if (!this.user) throw conflict("Sign in first.");
    if (this.state === "needs-choice") throw conflict("Choose how to sync first.");
    if (this.state === "error") {
      // The listener stops on an error (e.g. rules not deployed yet): connect again from scratch.
      const config = await this.config();
      if (!config) throw badRequest("Fill in the Firebase config first.");
      this.stopRetrying();
      this.wanted = true;
      await this.reconnect(config);
      return this.status();
    }
    await this.sync("normal", true);
    return this.status();
  }

  /** A run ended: changes that waited for it can be applied now. */
  runEnded(): void {
    if (this.deferred.size > 0 && this.isLinked()) this.schedule(0);
  }

  // ── connecting ──────────────────────────────────────────────────────────

  /** The Firebase SDK is only loaded here (the real factory imports it on first use). */
  private async open(config: FirebaseConfig): Promise<CloudStore> {
    const session = this.deps.stores.cloudSession;
    const store = await this.deps.storeFactory(config, {
      get: async (key) => (await session.read()).entries[key] ?? null,
      set: async (key, value) => {
        await session.update((s) => {
          s.entries[key] = value;
        });
      },
      remove: async (key) => {
        await session.update((s) => {
          delete s.entries[key];
        });
      },
      entries: async () => ({ ...(await session.read()).entries }),
    });
    this.store = store;
    return store;
  }

  private async closeStore(): Promise<void> {
    this.leaseKnown = false;
    this.listener?.stop();
    this.listener = null;
    const store = this.store;
    this.store = null;
    await store?.close().catch(() => undefined);
  }

  private async connect(user: CloudUser): Promise<void> {
    const store = this.store;
    if (!store) return;
    await this.ensureMachine();
    if (this.user?.uid !== user.uid) this.revision++; // the pages reload: repos may need their path here
    this.user = user;
    const cloud = await this.deps.stores.cloud.read();
    // Another Firebase user than last time here: what was synced before says nothing about this one.
    if (cloud.linkedUid !== user.uid) {
      await this.deps.stores.cloud.update((c) => {
        c.synced = {};
        c.dirty = {};
        c.lastSyncedAt = null;
      });
    }
    this.setState("connecting");
    const listener = store.listen({
      onChange: (docs) => this.remoteChanged(docs),
      onState: (s) => {
        if ("error" in s) return this.fail(s.error);
        const cameBack = s.online && !this.online;
        this.online = s.online;
        if (this.state === "offline" && s.online) this.setState("synced");
        else if (!s.online && (this.state === "synced" || this.state === "syncing")) this.setState("offline");
        // Back online: a Take over here clicked meanwhile is sent now, a lease read that failed is done again,
        // and a queue write count that couldn't be reported goes up.
        if (s.online) void this.flushClaim();
        if (s.online && !this.leaseConfirmed) void this.confirmLease();
        if (cameBack && this.queueCount !== this.queueReported) void this.reportQueueWrites();
        // Back online: edits made offline (kept in cloud.json, never sent) go up now, newest-wins.
        if (cameBack && this.isLinked()) this.schedule(0);
      },
    });
    this.listener = listener;
    const docs = await listener.ready;
    if (this.listener !== listener) return; // signed out meanwhile
    this.retryAttempt = 0;
    // `ready` resolves only from the server's copy: connected now, whatever a closed store last said.
    this.online = true;
    this.remote = new Map(docs.map((d) => [d.path, d.data]));
    this.leaseKnown = true;
    this.leaseConfirmed = true; // the server's copy, read just now
    this.stopConfirmWait();
    const own = this.machineId ? this.remote.get(`machines/${this.machineId}`)?.queueWrites : undefined;
    if (typeof own === "number") {
      this.queueCount = Math.max(this.queueCount, own);
      this.queueReported = own;
    }
    // Nobody holds the lease yet (the first machine, or ones from before it existed): take it if still free.
    if (!this.remote.has(LEASE_PATH) && !this.forceClaim && !this.pendingTakeOver) this.pendingTakeOver = { expect: null };
    await this.leaseUpdated();
    await this.seen();
    await this.flushClaim();

    if (cloud.linkedUid === user.uid) return this.sync("normal");
    const cloudEmpty = ![...this.remote.keys()].some((p) => !MACHINE_COLLECTIONS.has(collectionOf(p)));
    if (cloudEmpty) return this.firstSync("upload");
    if (isBlankLocal(await this.localData())) {
      await this.deps.stores.backupForSync();
      return this.firstSync("cloud");
    }
    this.setState("needs-choice");
  }

  /** This machine in the cloud's machine list (once per sign-in or start). */
  private async seen(): Promise<void> {
    const cloud = await this.deps.stores.cloud.read();
    if (!cloud.machineId || !this.store) return;
    const path = `machines/${cloud.machineId}`;
    const running = ((await this.deps.runningTasks?.().catch(() => [])) ?? []).length;
    this.runningWritten = running;
    const data = {
      name: this.displayName(),
      platform: this.platform,
      runningTasks: running,
      lastSeenAt: formatLocalIso(this.now()),
      updatedAt: formatLocalIso(this.now()),
      updatedBy: cloud.machineId,
      // Writes merge: undoes a retirement by another install that shares this name (see below).
      deleted: false,
    };
    this.remote.set(path, mergeDeep(this.remote.get(path) ?? {}, data));
    // This computer's older entries (an id it had before, e.g. from a cloud.json it was given a new id
    // over): same name and platform, not the active one, nothing running. Retired, so it is listed once.
    const holder = this.holderId();
    const retired: CloudDoc[] = [];
    for (const [other, doc] of this.remote) {
      if (collectionOf(other) !== "machines" || other === path || isTombstone(doc)) continue;
      if (doc.name !== data.name || doc.platform !== data.platform || idOf(other) === holder) continue;
      if (typeof doc.runningTasks === "number" && doc.runningTasks > 0) continue;
      retired.push(this.tombstone(other, cloud.machineId, data.updatedAt));
    }
    for (const doc of retired) this.remote.set(doc.path, doc.data);
    const store = this.store;
    // Not awaited: a write still out when you sign out fails ("Not signed in.") and must not show as an error.
    void store.write([{ path, data }, ...retired]).catch((error) => {
      if (this.store === store) this.fail(error);
    });
  }

  private async firstSync(mode: CloudChoice): Promise<void> {
    await this.sync(mode);
    if (this.state === "error" || !this.user) return;
    const uid = this.user.uid;
    await this.deps.stores.cloud.update((c) => {
      c.linkedUid = uid;
    });
  }

  private isLinked(): boolean {
    return this.user !== null && this.state !== "needs-choice" && this.state !== "connecting" && this.state !== "signed-out";
  }

  // ── changes ─────────────────────────────────────────────────────────────

  private localChanged(): void {
    if (this.applying || !this.isLinked()) return;
    this.schedule(this.deps.debounceMs ?? PUSH_DEBOUNCE_MS);
  }

  private remoteChanged(docs: CloudDoc[]): void {
    for (const d of docs) this.remote.set(d.path, d.data);
    // Another machine signed in or took over (or this one's claim came back): lock or unlock now.
    if (docs.some((d) => d.path === LEASE_PATH)) void this.leaseUpdated();
    // The machine we wait for reported again (fewer writes outstanding, say): maybe caught up now.
    if (this.catchingUp && docs.some((d) => collectionOf(d.path) === "machines")) void this.checkCatchUp(false);
    if (this.isLinked()) this.schedule(0);
    else void this.publish(); // e.g. a machine signing in shows up in the list
  }

  private schedule(delay: number): void {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.sync("normal").catch(() => undefined);
    }, delay);
    this.pushTimer.unref?.();
  }

  /** Runs one sync, or (if one is running) one more right after it. `touch`: update the last-synced time. */
  private sync(mode: Mode, touch = false): Promise<void> {
    if (this.running) {
      if (mode === "normal" && !touch) {
        this.again = true;
        return this.running;
      }
      return this.running.then(() => this.sync(mode, touch));
    }
    const run = (async () => {
      try {
        await this.reconcile(mode, touch);
        while (this.again) {
          this.again = false;
          await this.reconcile("normal");
        }
      } catch (error) {
        this.fail(error);
      }
    })().finally(() => {
      this.running = null;
    });
    this.running = run;
    return run;
  }

  /**
   * Compares every document here with the cloud's and with what was last agreed, then uploads this
   * machine's changes and applies the cloud's. Per document: only one side changed → that side;
   * both → `mode` decides (first sign-in) or the newer one wins.
   */
  private async reconcile(mode: Mode, touch = false): Promise<void> {
    const store = this.store;
    const cloud = await this.deps.stores.cloud.read();
    const machineId = cloud.machineId;
    if (!store || !this.user || !machineId) return;
    const local = await this.localData();
    const mine = localDocs(local, machineId);
    const now = formatLocalIso(this.now());
    const dirty = { ...cloud.dirty };
    const synced = { ...cloud.synced };
    // Edits made here since the last agreed copy, stamped now (the newest-wins check uses it).
    // Items never synced use their own timestamps instead (Merge on the first sign-in).
    for (const [path, data] of mine) {
      if (synced[path] && synced[path].hash !== hashDoc(data) && !dirty[path]) dirty[path] = now;
    }
    for (const path of Object.keys(synced)) if (!mine.has(path) && synced[path]?.hash !== null && !dirty[path]) dirty[path] = now;
    const before = JSON.stringify({ synced, dirty });

    const paths = new Set([...mine.keys(), ...this.remote.keys(), ...Object.keys(synced)]);
    const pushes: CloudDoc[] = [];
    const applies: string[] = [];
    const fresh = new Set<string>();
    for (const path of paths) {
      if (MACHINE_COLLECTIONS.has(collectionOf(path))) continue;
      const L = mine.get(path) ?? null;
      const Lh = L ? hashDoc(L) : null;
      const R = this.remote.get(path);
      const Rh = R ? remoteHash(path, R, machineId) : undefined;
      const agreed = synced[path];
      if (Rh === undefined) {
        // The cloud never had it: a new item here (or one deleted here before it was ever uploaded).
        if (Lh !== null) {
          pushes.push(this.doc(path, L as DocData, machineId, now));
          fresh.add(path);
        } else delete synced[path];
        continue;
      }
      if (Lh === Rh) {
        synced[path] = { hash: Lh, at: typeof R?.updatedAt === "string" ? R.updatedAt : now };
        delete dirty[path];
        continue;
      }
      let localWins: boolean;
      if (mode === "cloud") localWins = false;
      else if (mode === "upload") localWins = true;
      else {
        const localChanged = !agreed || agreed.hash !== Lh;
        const remoteChanged = !agreed || agreed.hash !== Rh;
        if (localChanged !== remoteChanged) localWins = localChanged;
        else {
          // Both changed (or never synced, e.g. Merge): the newer edit wins; a tie goes to the cloud.
          const mineAt = dirty[path] ?? (agreed ? null : localStamp(path, local)) ?? "";
          const theirsAt = typeof R?.updatedAt === "string" ? R.updatedAt : "";
          localWins = mineAt !== "" && new Date(mineAt).getTime() > new Date(theirsAt || 0).getTime();
        }
      }
      if (localWins) pushes.push(L ? this.doc(path, L, machineId, now) : this.tombstone(path, machineId, now));
      else applies.push(path);
    }

    // Locked (another machine is the active one): pulls go on, nothing is pushed, except edits made
    // here before the lock (e.g. offline while this one was active): those sync newest-wins as usual.
    if (this.isLocked()) {
      const lockedAt = this.lockedAt ? new Date(this.lockedAt).getTime() : 0;
      const held = pushes.filter((d) => !fresh.has(d.path) && !(dirty[d.path] && new Date(dirty[d.path] as string).getTime() <= lockedAt));
      for (const d of held) pushes.splice(pushes.indexOf(d), 1);
    }
    // Offline: nothing is sent. Firestore would keep the write queued and send it, unchanged, once
    // it is back, over whatever the other machines wrote meanwhile. The edits stay in `dirty`
    // (with when they were made) and the sync that runs when it comes back compares them then.
    const held = !this.online && pushes.length > 0;
    if (held) pushes.length = 0;
    if (pushes.length > 0 || applies.length > 0) this.setState(this.online ? "syncing" : "offline");
    // The cloud's changes, through the same services the pages use.
    let applied = 0;
    let accountsApplied = false;
    this.applying = true;
    try {
      for (const path of applies.sort(byApplyOrder)) {
        const R = this.remote.get(path) as DocData;
        try {
          const done = await this.apply(path, R, machineId);
          if (!done) continue;
          synced[path] = { hash: remoteHash(path, R, machineId), at: typeof R.updatedAt === "string" ? R.updatedAt : now };
          delete dirty[path];
          this.deferred.delete(path);
          applied++;
          if (collectionOf(path) === "accounts") accountsApplied = true;
        } catch (error) {
          if (!this.deferred.has(path)) console.warn(`[cloud] ${path} from the cloud waits: ${(error as Error).message}`);
          this.deferred.add(path);
        }
      }
      // Then the cloud's account order, in one go (applying them one by one can't keep it).
      if (accountsApplied) {
        const rank = new Map<string, number>();
        for (const [path, data] of this.remote) {
          if (collectionOf(path) === "accounts" && !isTombstone(data) && typeof data.order === "number") rank.set(idOf(path), data.order);
        }
        await this.deps.accounts.applySyncedOrder(rank);
      }
    } finally {
      this.applying = false;
    }

    // This machine's changes. The local copy of the cloud is updated at once (as Firestore merges),
    // so a sync before the echo arrives doesn't mistake the old copy for a change from elsewhere.
    if (pushes.length > 0) {
      try {
        await this.boundedWrite(store, pushes);
      } catch (error) {
        // Keep when the edits were made (offline, say): the newest-wins check needs it later.
        await this.deps.stores.cloud
          .update((c) => {
            c.synced = synced;
            c.dirty = dirty;
          })
          .catch(() => undefined);
        // Still queued in the SDK (it never fails an unsent write): close the store, which drops
        // it, so it can't be sent later over a newer edit. The retry connects again and compares.
        if ((error as CloudError).code === "deadline-exceeded" && this.store === store) await this.closeStore();
        throw error;
      }
      for (const d of pushes) {
        this.remote.set(d.path, afterWrite(d.path, this.remote.get(d.path), d.data));
        synced[d.path] = { hash: isTombstone(d.data) ? null : remoteHash(d.path, this.remote.get(d.path) as DocData, machineId), at: now };
        delete dirty[d.path];
      }
    }

    const changed = pushes.length > 0 || applied > 0 || JSON.stringify({ synced, dirty }) !== before;
    if (held) {
      // Not synced yet: keep the edits' stamps (when they were made), but not a new "last synced" time.
      if (JSON.stringify({ synced, dirty }) !== JSON.stringify({ synced: cloud.synced, dirty: cloud.dirty })) {
        await this.deps.stores.cloud.update((c) => {
          c.synced = synced;
          c.dirty = dirty;
        });
      }
    } else if (changed || mode !== "normal" || touch || !cloud.lastSyncedAt) {
      await this.deps.stores.cloud.update((c) => {
        c.synced = synced;
        c.dirty = dirty;
        c.lastSyncedAt = now;
      });
    }
    if (applied > 0) {
      this.revision++;
      this.deps.onApplied?.();
    }
    this.error = null;
    this.setState(this.online ? "synced" : "offline");
  }

  private doc(path: string, data: DocData, machineId: string, now: string): CloudDoc {
    return { path, data: { ...uploadData(path, data), deleted: false, updatedAt: now, updatedBy: machineId } };
  }

  private tombstone(path: string, machineId: string, now: string): CloudDoc {
    return { path, data: { deleted: true, updatedAt: now, updatedBy: machineId } };
  }

  // ── applying the cloud's copy ───────────────────────────────────────────

  /** Applies one cloud document here. false = not now (it waits, e.g. for a running task). */
  private async apply(path: string, data: DocData, machineId: string): Promise<boolean> {
    const id = idOf(path);
    const gone = isTombstone(data);
    switch (collectionOf(path)) {
      case "settings":
        if (gone) return true; // settings are never deleted, only changed
        await this.applySettings(id, data, machineId);
        return true;
      case "labels": {
        const colors = z.record(z.string(), LabelColorSchema).catch({}).parse(gone ? {} : data.colors);
        await this.deps.stores.repos.update((file) => {
          file.labelColors = colors as Record<string, LabelColor>;
        });
        return true;
      }
      case "accounts":
        if (gone) {
          await this.deps.accounts.forget(id);
          return true;
        }
        await this.deps.accounts.applySynced(SyncedAccount.parse({ ...data, id }) as SyncedAccountFields);
        return true;
      case "repos": {
        const exists = (await this.deps.repos.list()).some((r) => r.id === id);
        if (this.deps.busyRepoIds().has(id)) {
          throw conflict("a task is running in it");
        }
        if (gone) {
          if (exists) await this.deps.repos.remove(id); // refused while tasks for it are queued
          return true;
        }
        const fields = SyncedRepo.parse({ ...data, id }) as SyncedRepoFields;
        await this.deps.repos.applySynced(fields, repoPathFor(data, machineId), otherPathOf(data, machineId));
        return true;
      }
      case "prompts": {
        const list = z.array(SavedPrompt).parse(gone ? [] : (data.prompts ?? []));
        await this.deps.prompts.replaceAll(list);
        return true;
      }
      case "repoPrompts": {
        if (!(await this.deps.repos.list()).some((r) => r.id === id)) return gone;
        // Deleted elsewhere while the repo is still kept here (tasks queued for it): its prompts stay
        // until the repo itself goes (removing it deletes them), so those tasks still send them.
        const repoDoc = this.remote.get(`repos/${id}`);
        if (gone && repoDoc && isTombstone(repoDoc)) return false;
        const list = z.array(RepoPrompt).parse(gone ? [] : (data.prompts ?? []));
        await (await this.deps.repos.prompts(id)).replaceAll(list);
        return true;
      }
      default:
        return true;
    }
  }

  private async applySettings(id: string, data: DocData, machineId: string): Promise<void> {
    const current = await this.deps.stores.settings.read();
    const { updatedAt: _u, ...next } = current;
    if (id === "committers") {
      const parsed = SyncedCommitters.parse(data);
      // Each one is checked by the Settings schema in saveSettings.
      next.committers = parsed.committers as SettingsFile["committers"];
      next.defaultCommitterId = parsed.defaultCommitterId;
    } else if (id === "general") {
      const g = SyncedGeneral.parse(data);
      next.basePrompt = g.basePrompt;
      next.maxParallelTasks = g.maxParallelTasks;
      next.limitCooldownMinutes = g.limitCooldownMinutes;
      next.commitAvatars = g.commitAvatars;
      next.githubIssuePolling = g.githubIssuePolling;
      next.githubIssuePollMinutes = g.githubIssuePollMinutes;
      // The CLI command is this machine's own (or the default when it has none yet).
      const binary = (p: ProviderId, fallback: string) => binaryFor(data, p, machineId) ?? fallback;
      const claude = g.providers["claude-code"];
      const cursor = g.providers["cursor-agent"];
      next.providers = {
        "claude-code": ClaudeCodeSettings.parse({
          model: claude.model,
          permissionMode: claude.permissionMode,
          binary: binary("claude-code", ClaudeCodeSettings.parse({}).binary),
        }),
        "cursor-agent": CursorAgentSettings.parse({
          model: cursor.model,
          permissionMode: cursor.permissionMode,
          limitPatterns: cursor.limitPatterns,
          binary: binary("cursor-agent", CursorAgentSettings.parse({}).binary),
        }),
      };
      const gemini = g.providers.antigravity;
      const geminiHere = current.providers.antigravity;
      if (gemini) {
        const parsed = AntigravitySettings.safeParse({
          model: gemini.model,
          permissionMode: gemini.permissionMode,
          limitPatterns: gemini.limitPatterns,
          binary: binary("antigravity", AntigravitySettings.parse({}).binary),
        });
        next.providers.antigravity = parsed.success ? parsed.data : geminiHere;
      } else if (geminiHere) next.providers.antigravity = geminiHere;
    } else return;
    await saveSettings(this.deps.stores, next as Omit<SettingsFile, "updatedAt">);
  }

  // ── helpers ─────────────────────────────────────────────────────────────

  private async localData(): Promise<LocalData> {
    const { stores } = this.deps;
    // Through the services, so `needsPath` / `blocked` (kept in cloud.json) are filled in.
    const [settings, accounts, repos, { labelColors }, { prompts }] = await Promise.all([
      stores.settings.read(),
      this.deps.accounts.listRaw(),
      this.deps.repos.list(),
      stores.repos.read(),
      stores.prompts.read(),
    ]);
    const repoPrompts = new Map<string, z.infer<typeof RepoPrompt>[]>();
    for (const repo of repos) repoPrompts.set(repo.id, (await stores.knowledge(repo.id).read()).prompts);
    return { settings, accounts, repos, labelColors, prompts, repoPrompts };
  }

  private envConfig(): FirebaseConfig | null {
    const raw = Object.fromEntries(Object.entries(ENV_KEYS).map(([k, env]) => [k, this.env[env]?.trim() ?? ""]));
    const parsed = FirebaseConfig.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  private async config(): Promise<FirebaseConfig | null> {
    return this.envConfig() ?? (await this.deps.stores.cloud.read()).firebase;
  }

  /** Shown repos that need their path on this machine (hidden ones are never counted or named). */
  private async pathMissing(): Promise<CloudStatus["pathMissing"]> {
    const missing = (await this.deps.repos.list())
      .filter((r) => !hiddenHere(r) && (r.needsPath || this.deps.repos.availabilityOf(r.id)?.state === "path-missing"))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
    return { count: missing.length, firstRepoId: missing[0]?.id ?? null };
  }

  /** Shown in the Cloud sync card (and the sidebar's sync state); the app goes on locally. Retried while signed in. */
  private fail(error: unknown): void {
    // Signed out meanwhile (a write or sync still out when you signed out): nothing to show or retry.
    if (!this.wanted) return;
    this.error = error instanceof Error ? error.message : String(error);
    console.warn(`[cloud] ${this.error}`);
    this.setState("error");
    this.scheduleRetry();
  }

  private setState(state: CloudSyncState): void {
    this.state = state;
    void this.publish();
  }

  /** Sends the status to the page when anything in it changed. Never throws. */
  async publish(): Promise<void> {
    this.checkLock();
    // Just became the active machine (claim won, signed in, connected or woke up as the holder): is this
    // folder's queue missing writes another machine sharing it made? Checked now only, never on later reports.
    const active = this.activeConfirmed();
    if (active && !this.wasActiveConfirmed) void this.checkCatchUp(true);
    if (!active) this.catchingUp = this.isLocked() || !this.user ? null : this.catchingUp;
    this.wasActiveConfirmed = active;
    const hold = this.holdReason();
    if (hold !== this.lastHold) {
      this.lastHold = hold;
      this.deps.onHoldChanged?.(hold);
    }
    let status: CloudStatus;
    try {
      status = await this.status();
    } catch {
      return; // data folder unreadable right now: the next change sends it
    }
    const json = JSON.stringify(status);
    if (json === this.lastStatusJson) return;
    this.lastStatusJson = json;
    this.deps.onStatus(status);
  }

  /** For tests: the machine id and what is known about the cloud. */
  get debug(): { remote: Map<string, DocData>; state: CloudSyncState; timers: number } {
    return { remote: this.remote, state: this.state, timers: Number(this.pushTimer !== null) + Number(this.retryTimer !== null) + Number(this.queueReportTimer !== null) + Number(this.confirmTimer !== null) };
  }
}

// ── what a pulled document may contain (anything else is ignored) ──────────

const SyncedAccount = z.object({
  id: z.string(),
  label: z.string(),
  provider: ProviderId,
  host: z.string().min(1).nullable().default(null),
  binary: z.string().min(1).nullable().default(null),
  hidden: z.boolean().default(false),
  createdAt: z.string().optional(),
});

const SyncedRepo = z.object({
  id: z.string(),
  name: z.string().min(1),
  host: z.string().min(1).nullable().default(null),
  path: z.string().min(1).nullable().default(null),
  defaultBranch: z.string().min(1),
  accountChain: z.array(z.string()).default([]),
  committerId: z.string().min(1).nullable().default(null),
  labels: z.array(z.string().min(1).max(40)).default([]),
  hidden: z.boolean().default(false),
  // No default: an older build's document doesn't have it, and then ours are kept.
  hiddenOn: z.array(z.string()).transform((keys) => PLATFORM_KEYS.filter((k) => keys.includes(k))).optional(),
  githubIssues: z
    .object({
      mode: z.enum(["off", "mine", "assigned", "label", "any"]).default("off"),
      label: z.string().max(50).nullable().default(null),
      template: z.string().max(20000).optional(),
      closeOnFinish: z.boolean().default(false),
    })
    .prefault({}),
  createdAt: z.string().optional(),
});

const SyncedCommitters = z.object({
  committers: z.array(z.unknown()).default([]),
  defaultCommitterId: z.string().min(1).nullable().default(null),
});

const SyncedGeneral = z.object({
  basePrompt: z.string().default(""),
  maxParallelTasks: z.int().min(1).max(16).default(2),
  limitCooldownMinutes: z.int().min(1).default(60),
  commitAvatars: z.boolean().default(false),
  githubIssuePolling: z.boolean().default(false),
  githubIssuePollMinutes: z.int().min(1).max(1440).default(2),
  providers: z
    .object({
      "claude-code": z.object({ model: z.string().min(1).nullable().default(null), permissionMode: z.string().optional() }).prefault({}),
      "cursor-agent": z
        .object({
          model: z.string().min(1).nullable().default(null),
          permissionMode: z.string().optional(),
          limitPatterns: z.array(z.string()).default([]),
        })
        .prefault({}),
      // No default: a document from a machine without Antigravity settings keeps this machine's.
      antigravity: z
        .object({
          model: z.string().min(1).nullable().default(null),
          permissionMode: z.string().optional(),
          limitPatterns: z.array(z.string()).default([]),
        })
        .optional(),
    })
    .prefault({}),
});

/**
 * One entry per computer: entries with the same name and platform are the same computer under an id it
 * had before (retired by that computer when it next checks in). Keeps this machine, the active one and
 * otherwise the most recently seen.
 */
export function withoutOlderEntries(machines: CloudMachine[]): CloudMachine[] {
  const seenAt = (m: CloudMachine) => (m.lastSeenAt ? Date.parse(m.lastSeenAt) || 0 : 0);
  const rank = (m: CloudMachine) => [Number(m.current), Number(m.active), Number((m.runningTasks ?? 0) > 0), seenAt(m)];
  const better = (a: CloudMachine, b: CloudMachine) => {
    const [x, y] = [rank(a), rank(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0);
    return false;
  };
  const best = new Map<string, CloudMachine>();
  for (const m of machines) {
    const key = `${m.platform}\u0000${m.name}`;
    const kept = best.get(key);
    if (!kept || better(m, kept)) best.set(key, m);
  }
  const keep = new Set(best.values());
  // The active machine and this one are never hidden.
  return machines.filter((m) => keep.has(m) || m.current || m.active);
}
