/**
 * The real CloudStore: the modular Firebase JS SDK (app, auth, firestore), running in this server.
 * The browser never talks to Firebase (the page's CSP is 'self' only): every request goes from here.
 * Spark plan only: Firebase Auth (email + password) and Cloud Firestore, nothing that needs billing.
 */
import { randomUUID } from "node:crypto";
import { deleteApp, type FirebaseApp, initializeApp } from "@firebase/app";
import {
  type Auth,
  createUserWithEmailAndPassword,
  initializeAuth,
  type Persistence,
  signInWithEmailAndPassword,
  signOut,
} from "@firebase/auth";
import {
  collection,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  type Firestore,
  initializeFirestore,
  memoryLocalCache,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  terminate,
  Timestamp,
  writeBatch,
} from "@firebase/firestore";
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
} from "./cloud-store";
import { COLLECTIONS, type CloudDoc, type DocData, mergesOnWrite } from "./docs";
import { legacySessionKeys, legacySessionValue, SESSION_APP_NAME, stableSessionKey } from "./session-keys";

/** Firestore Timestamps (the lease's server times) → ISO strings, like every other date the app keeps. */
function plain(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}
const readData = (d: { data(options?: { serverTimestamps?: "estimate" }): unknown }) => plain(d.data({ serverTimestamps: "estimate" })) as DocData;

/** Firebase's error codes → what to tell you. Never includes the password. */
const AUTH_MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "No account with that email. Use Create account to make one.",
  "auth/invalid-email": "That email address isn't valid.",
  "auth/email-already-in-use": "That email already has an account. Sign in instead.",
  "auth/weak-password": "Pick a longer password (at least 6 characters).",
  "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
  "auth/network-request-failed": "Can't reach Firebase. Check your internet connection.",
  "auth/operation-not-allowed": "Email/Password sign-in is off in this Firebase project: turn it on under Authentication → Sign-in method.",
  "auth/invalid-api-key": "The Firebase API key isn't valid. Check the config fields.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "The Firebase API key isn't valid. Check the config fields.",
  "auth/user-disabled": "This Firebase account is disabled.",
};

function authError(error: unknown): CloudError {
  const code = (error as { code?: string } | null)?.code ?? "auth/unknown";
  return new CloudError(AUTH_MESSAGES[code] ?? `Firebase sign-in failed (${code}).`, code);
}

function firestoreError(error: unknown): CloudError {
  const code = (error as { code?: string } | null)?.code ?? "unknown";
  if (code === "permission-denied") {
    return new CloudError("Firestore refused access. Deploy the repo's firestore.rules to your Firebase project.", code);
  }
  if (code === "not-found" || code === "failed-precondition") {
    return new CloudError("Firestore isn't set up in this Firebase project yet: create the database first.", code);
  }
  return new CloudError(`Firestore: ${(error as Error)?.message ?? code}`, code);
}

/**
 * Firebase Auth's persistence, backed by `.data/cloud-session.json` (instead of a browser's storage):
 * that is how the login survives a restart. Auth makes one instance of the class it is given.
 * Keys are saved without the per-app name (session-keys.ts), so a restart or an update finds the
 * login again; one an older build saved under a per-app key is read once and moved over.
 */
export function filePersistence(storage: SessionStorage): Persistence {
  const dropLegacy = async (stable: string) => {
    for (const key of legacySessionKeys(stable, Object.keys(await storage.entries()))) await storage.remove(key);
  };
  class FilePersistence {
    static type = "LOCAL";
    readonly type = "LOCAL";
    async _isAvailable() {
      return true;
    }
    async _set(key: string, value: unknown) {
      const stable = stableSessionKey(key);
      await storage.set(stable, value);
      await dropLegacy(stable);
    }
    async _get(key: string) {
      const stable = stableSessionKey(key);
      const saved = await storage.get(stable);
      if (saved != null) return saved;
      return legacySessionValue(stable, await storage.entries());
    }
    async _remove(key: string) {
      const stable = stableSessionKey(key);
      await storage.remove(stable);
      await dropLegacy(stable);
    }
    _addListener() {}
    _removeListener() {}
  }
  return FilePersistence as unknown as Persistence;
}

export class FirebaseCloudStore implements CloudStore {
  private readonly app: FirebaseApp;
  private readonly auth: Auth;
  private db: Firestore | null = null;

  constructor(config: FirebaseConfig, session: SessionStorage) {
    // A uniquely named app per store: changing the config or signing in again starts clean.
    this.app = initializeApp(
      { apiKey: config.apiKey, authDomain: config.authDomain, projectId: config.projectId, appId: config.appId },
      `${SESSION_APP_NAME}-${randomUUID()}`,
    );
    this.auth = initializeAuth(this.app, { persistence: filePersistence(session) });
  }

  private user(): CloudUser {
    const u = this.auth.currentUser;
    if (!u) throw new CloudError("Not signed in.", "auth/no-user");
    return { uid: u.uid, email: u.email };
  }

  private firestore(): Firestore {
    // Memory cache only: nothing of yours is written to disk by Firestore.
    this.db ??= initializeFirestore(this.app, { localCache: memoryLocalCache() });
    return this.db;
  }

  async restore(): Promise<CloudUser | null> {
    await this.auth.authStateReady();
    return this.auth.currentUser ? this.user() : null;
  }

  async signIn(credentials: CloudCredentials): Promise<CloudUser> {
    try {
      const fn = credentials.create ? createUserWithEmailAndPassword : signInWithEmailAndPassword;
      await fn(this.auth, credentials.email, credentials.password);
    } catch (error) {
      throw authError(error);
    }
    return this.user();
  }

  async signOut(): Promise<void> {
    await signOut(this.auth).catch(() => undefined);
  }

  async write(docs: CloudDoc[]): Promise<void> {
    if (docs.length === 0) return;
    const { uid } = this.user();
    const db = this.firestore();
    // A batch holds at most 500 writes.
    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 450)) batch.set(doc(db, "users", uid, ...d.path.split("/")), d.data, { merge: mergesOnWrite(d.path) });
      try {
        await batch.commit();
      } catch (error) {
        throw firestoreError(error);
      }
    }
  }

  listen(handlers: CloudListenHandlers): CloudListener {
    const { uid } = this.user();
    const db = this.firestore();
    const loaded = new Map<string, CloudDoc[]>();
    let resolveReady: (docs: CloudDoc[]) => void = () => {};
    let rejectReady: (error: Error) => void = () => {};
    const ready = new Promise<CloudDoc[]>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    let isReady = false;
    let online: boolean | null = null;
    // Online only once every collection's listener has the server's copy: one coming back first
    // doesn't make the others' cached copies current (a sync compares against them).
    const cached = new Map<string, boolean>();
    const stops = COLLECTIONS.map((name) =>
      onSnapshot(
        collection(db, "users", uid, name),
        { includeMetadataChanges: true },
        (snap) => {
          const fromCache = snap.metadata.fromCache;
          cached.set(name, fromCache);
          const now = cached.size === COLLECTIONS.length && ![...cached.values()].some(Boolean);
          // Before every collection has reported, only "offline" is news (the first read decides the rest).
          if (online !== now && (now || cached.size === COLLECTIONS.length || fromCache)) {
            online = now;
            handlers.onState({ online });
          }
          if (!isReady) {
            // Only the server's copy counts for the first read: an empty cache isn't an empty cloud.
            if (fromCache) return;
            loaded.set(name, snap.docs.map((d) => ({ path: `${name}/${d.id}`, data: readData(d) })));
            if (loaded.size === COLLECTIONS.length) {
              isReady = true;
              resolveReady([...loaded.values()].flat());
            }
            return;
          }
          const changed = snap
            .docChanges()
            .filter((c) => c.type !== "removed")
            .map((c) => ({ path: `${name}/${c.doc.id}`, data: readData(c.doc) }));
          if (changed.length > 0) handlers.onChange(changed);
        },
        (error) => {
          const e = firestoreError(error);
          if (!isReady) rejectReady(e);
          handlers.onState({ error: e });
        },
      ),
    );
    // Nobody may be waiting on `ready` when it fails (sign-out mid-load): don't crash the server.
    ready.catch(() => undefined);
    return {
      ready,
      stop: () => {
        for (const stop of stops) stop();
      },
    };
  }

  async claimLease(lease: LeaseClaim, expectHolder?: string | null): Promise<boolean> {
    const { uid } = this.user();
    const db = this.firestore();
    const ref = doc(db, "users", uid, ...LEASE_PATH.split("/"));
    try {
      return await runTransaction(db, async (tx) => {
        const current = await tx.get(ref);
        const holder = current.exists() ? ((current.data().machineId as string | undefined) ?? null) : null;
        if (expectHolder !== undefined && holder !== expectHolder && holder !== lease.machineId) return false;
        tx.set(ref, { ...lease, since: serverTimestamp(), updatedAt: serverTimestamp() });
        return true;
      });
    } catch (error) {
      throw firestoreError(error);
    }
  }

  async readLease(): Promise<DocData | null> {
    const { uid } = this.user();
    const ref = doc(this.firestore(), "users", uid, ...LEASE_PATH.split("/"));
    try {
      const snap = await getDocFromServer(ref);
      return snap.exists() ? readData(snap) : null;
    } catch (error) {
      throw firestoreError(error);
    }
  }

  async setLeaseRunning(machineId: string, runningTasks: number): Promise<void> {
    const { uid } = this.user();
    const db = this.firestore();
    const ref = doc(db, "users", uid, ...LEASE_PATH.split("/"));
    try {
      await runTransaction(db, async (tx) => {
        const current = await tx.get(ref);
        if (!current.exists() || current.data().machineId !== machineId) return;
        tx.set(ref, { runningTasks, updatedAt: serverTimestamp() }, { merge: true });
      });
    } catch (error) {
      throw firestoreError(error);
    }
  }

  async reconnect(): Promise<void> {
    const db = this.db;
    if (!db) return;
    // An intentional close resets the streams' backoff, so enableNetwork connects at once.
    await disableNetwork(db).catch(() => undefined);
    await enableNetwork(db).catch(() => undefined);
  }

  async close(): Promise<void> {
    if (this.db) await terminate(this.db).catch(() => undefined);
    await deleteApp(this.app).catch(() => undefined);
  }
}

export const firebaseCloudStore = (config: FirebaseConfig, session: SessionStorage) => new FirebaseCloudStore(config, session);
