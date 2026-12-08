/**
 * An in-memory stand-in for Firebase (Auth + Firestore), behind the same CloudStore interface the
 * sync service talks to. One `MemoryCloud` is "the cloud"; each machine gets its own store from it.
 */
import type { FirebaseConfig } from "@my-ai-slaves/shared";
import {
  type CloudCredentials,
  CloudError,
  type CloudListenHandlers,
  type CloudListener,
  type CloudStore,
  type CloudUser,
  LEASE_PATH,
  type LeaseClaim,
  type SessionStorage,
} from "../../src/services/cloud/cloud-store";
import { afterWrite, type CloudDoc, type DocData } from "../../src/services/cloud/docs";

const SESSION_KEY = "firebase:authUser:memory";

export class MemoryCloud {
  readonly users = new Map<string, { uid: string; password: string }>();
  /** uid → path → document. */
  readonly docs = new Map<string, Map<string, DocData>>();
  readonly stores = new Set<MemoryCloudStore>();
  /** Every write, in order (what was uploaded, for "never uploaded" checks). */
  readonly writes: CloudDoc[] = [];
  /** Per uid + path: bumped on every write (what a transaction checks before it commits). */
  private readonly versions = new Map<string, number>();
  /** Transactions run (each read of the lease is one). */
  transactions = 0;
  /** The "server's clock" (serverTimestamp()): its own, never a machine's. */
  private serverTick = Date.parse("2026-11-30T01:00:00Z");

  serverTime(): string {
    this.serverTick += 1000;
    return new Date(this.serverTick).toISOString();
  }

  version(uid: string, path: string): number {
    return this.versions.get(`${uid}/${path}`) ?? 0;
  }

  factory = (_config: FirebaseConfig, session: SessionStorage): MemoryCloudStore => {
    const store = new MemoryCloudStore(this, session);
    this.stores.add(store);
    return store;
  };

  userDocs(uid: string): Map<string, DocData> {
    let docs = this.docs.get(uid);
    if (!docs) {
      docs = new Map();
      this.docs.set(uid, docs);
    }
    return docs;
  }

  /** The documents of the (only) user, as plain objects. */
  all(): Record<string, DocData> {
    const [uid] = [...this.docs.keys()];
    return uid ? Object.fromEntries(this.userDocs(uid)) : {};
  }

  write(uid: string, docs: CloudDoc[]): void {
    const store = this.userDocs(uid);
    for (const d of docs) {
      store.set(d.path, afterWrite(d.path, store.get(d.path), structuredClone(d.data)));
      this.versions.set(`${uid}/${d.path}`, this.version(uid, d.path) + 1);
      this.writes.push(structuredClone(d));
    }
    const changed = docs.map((d) => ({ path: d.path, data: structuredClone(store.get(d.path) as DocData) }));
    // Like Firestore: every listener of the user hears about it (the writer too), a moment later.
    for (const s of this.stores) s.deliver(uid, changed);
  }
}

export class MemoryCloudStore implements CloudStore {
  private uid: string | null = null;
  private email: string | null = null;
  private handlers: CloudListenHandlers | null = null;
  /**
   * While offline, writes stay pending (like Firestore's: queued, then sent unchanged once back) and
   * changes from the cloud wait here. Transactions fail offline, as Firestore's do.
   */
  offline = false;
  private held: CloudDoc[] = [];
  /** Writes made offline, sent in order when back online; dropped (never sent) by close(). */
  readonly queued: { uid: string; docs: CloudDoc[]; done: () => void }[] = [];
  private pendingReady: (() => void) | null = null;

  constructor(
    private readonly cloud: MemoryCloud,
    private readonly session: SessionStorage,
  ) {}

  async restore(): Promise<CloudUser | null> {
    const saved = (await this.session.get(SESSION_KEY)) as { uid: string; email: string } | null;
    if (!saved) return null;
    this.uid = saved.uid;
    this.email = saved.email;
    return { uid: saved.uid, email: saved.email };
  }

  async signIn(c: CloudCredentials): Promise<CloudUser> {
    let user = this.cloud.users.get(c.email);
    if (c.create) {
      if (user) throw new CloudError("That email already has an account. Sign in instead.", "auth/email-already-in-use");
      user = { uid: `uid-${this.cloud.users.size + 1}`, password: c.password };
      this.cloud.users.set(c.email, user);
    } else if (!user || user.password !== c.password) {
      throw new CloudError("Wrong email or password.", "auth/invalid-credential");
    }
    this.uid = user.uid;
    this.email = c.email;
    // What Firebase keeps: the user and a refresh token, never the password.
    await this.session.set(SESSION_KEY, { uid: user.uid, email: c.email, stsTokenManager: { refreshToken: `refresh-${user.uid}` } });
    return { uid: user.uid, email: c.email };
  }

  async signOut(): Promise<void> {
    await this.session.remove(SESSION_KEY);
    this.uid = null;
  }

  async write(docs: CloudDoc[]): Promise<void> {
    if (!this.uid) throw new CloudError("Not signed in.");
    if (this.offline) {
      const uid = this.uid;
      const copy = structuredClone(docs);
      return new Promise<void>((done) => this.queued.push({ uid, docs: copy, done }));
    }
    this.cloud.write(this.uid, docs);
  }

  /**
   * Like Firestore's runTransaction: read, (yield, so another machine can run its own meanwhile), and
   * commit only if nothing was written in between; otherwise run again with the new copy.
   */
  private async transaction(path: string, body: (current: DocData | undefined) => DocData | null): Promise<void> {
    if (!this.uid) throw new CloudError("Not signed in.");
    const uid = this.uid;
    for (;;) {
      if (this.offline) throw new CloudError("Offline.", "unavailable");
      this.cloud.transactions++;
      const version = this.cloud.version(uid, path);
      const current = structuredClone(this.cloud.userDocs(uid).get(path));
      await new Promise((r) => setTimeout(r, 0));
      if (this.offline) throw new CloudError("Offline.", "unavailable");
      if (this.cloud.version(uid, path) !== version) continue;
      const next = body(current);
      if (next) this.cloud.write(uid, [{ path, data: next }]);
      return;
    }
  }

  async claimLease(lease: LeaseClaim, expectHolder?: string | null): Promise<boolean> {
    let won = false;
    await this.transaction(LEASE_PATH, (current) => {
      const holder = typeof current?.machineId === "string" ? current.machineId : null;
      won = expectHolder === undefined || holder === expectHolder || holder === lease.machineId;
      if (!won) return null;
      const at = this.cloud.serverTime();
      return { ...lease, since: at, updatedAt: at };
    });
    return won;
  }

  /** Times readLease() reached the "server". */
  leaseReads = 0;

  async readLease(): Promise<DocData | null> {
    if (!this.uid) throw new CloudError("Not signed in.");
    if (this.offline) throw new CloudError("Offline.", "unavailable");
    this.leaseReads++;
    const lease = this.cloud.userDocs(this.uid).get(LEASE_PATH);
    return lease ? structuredClone(lease) : null;
  }

  async setLeaseRunning(machineId: string, runningTasks: number): Promise<void> {
    await this.transaction(LEASE_PATH, (current) =>
      current?.machineId === machineId ? { runningTasks, updatedAt: this.cloud.serverTime() } : null,
    );
  }

  listen(handlers: CloudListenHandlers): CloudListener {
    if (!this.uid) throw new CloudError("Not signed in.");
    const uid = this.uid;
    this.handlers = handlers;
    const ready = new Promise<CloudDoc[]>((resolve) => {
      const go = () => resolve([...this.cloud.userDocs(uid)].map(([path, data]) => ({ path, data: structuredClone(data) })));
      if (this.offline) this.pendingReady = go;
      else queueMicrotask(go);
    });
    return {
      ready,
      stop: () => {
        if (this.handlers === handlers) this.handlers = null;
      },
    };
  }

  deliver(uid: string, docs: CloudDoc[]): void {
    if (uid !== this.uid || !this.handlers) return;
    if (this.offline) {
      this.held.push(...docs);
      return;
    }
    const handlers = this.handlers;
    setTimeout(() => handlers.onChange(docs), 0);
  }

  /** Back online: what changed meanwhile arrives, and a pending first read finishes. */
  goOnline(): void {
    this.offline = false;
    for (const w of this.queued.splice(0)) {
      this.cloud.write(w.uid, w.docs);
      w.done();
    }
    this.handlers?.onState({ online: true });
    const held = this.held.splice(0);
    if (held.length && this.handlers) this.handlers.onChange(held);
    this.pendingReady?.();
    this.pendingReady = null;
  }

  goOffline(): void {
    this.offline = true;
    this.handlers?.onState({ online: false });
  }

  /** Times reconnect() was called; with `reconnectBringsBack`, it brings the connection back. */
  reconnects = 0;
  reconnectBringsBack = false;

  async reconnect(): Promise<void> {
    this.reconnects++;
    if (this.reconnectBringsBack && this.offline) this.goOnline();
  }

  /** The connection is gone but nothing has said so yet: writes just stay pending. */
  dropSilently(): void {
    this.offline = true;
  }

  async close(): Promise<void> {
    // Like terminate() on a memory cache: queued writes are gone, their promises never settle.
    this.queued.length = 0;
    this.handlers = null;
    this.cloud.stores.delete(this);
  }
}
