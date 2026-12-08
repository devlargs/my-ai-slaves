import type { FirebaseConfig } from "@my-ai-slaves/shared";
import type { CloudDoc, DocData } from "./docs";

export interface CloudUser {
  uid: string;
  email: string | null;
}

/** How to sign in. Only email + password for now; a Google sign-in would be another variant. */
export type CloudCredentials = { method: "password"; email: string; password: string; create: boolean };

/** Where Firebase Auth keeps its login between restarts (`.data/cloud-session.json`, through JsonStore). */
export interface SessionStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Everything saved, by key (to find a login an older build saved under another key). */
  entries(): Promise<Record<string, unknown>>;
}

export interface CloudListener {
  /**
   * Every document of the user, once each collection has been read from the server (not a cache).
   * Stays pending while offline.
   */
  ready: Promise<CloudDoc[]>;
  stop(): void;
}

export interface CloudListenHandlers {
  /** Documents added or changed after `ready` (including this machine's own writes coming back). */
  onChange(docs: CloudDoc[]): void;
  /** Connection state (from the snapshots' cache flag) or a listen error (e.g. the rules refused). */
  onState(state: { online: boolean } | { error: Error }): void;
}

/**
 * The one boundary between cloud sync and Firebase: auth + the user's documents. The server's real
 * one is FirebaseCloudStore; tests use an in-memory one. Paths are `<collection>/<id>` under the
 * signed-in user's `users/{uid}/`.
 */
export interface CloudStore {
  /** The login saved from last time, if it is still valid. */
  restore(): Promise<CloudUser | null>;
  signIn(credentials: CloudCredentials): Promise<CloudUser>;
  signOut(): Promise<void>;
  /** Writes with merge semantics (nested objects merge key by key, see `mergeDeep`). Resolves once saved. */
  write(docs: CloudDoc[]): Promise<void>;
  listen(handlers: CloudListenHandlers): CloudListener;
  /**
   * Takes the "active machine" lease (`presence/active`) in a transaction, with `since` / `updatedAt`
   * set to the server's time. `expectHolder`: take it only if that machine (or nobody, for null) still
   * holds it (Take over here: two machines clicking at once can't both win); undefined = take it
   * whoever holds it (signing in). Resolves to whether this machine got it.
   */
  claimLease(lease: LeaseClaim, expectHolder?: string | null): Promise<boolean>;
  /**
   * Reads the lease from the server now (never from a cache): null when nobody holds it. Throws a
   * CloudError (code `unavailable`) while Firebase can't be reached.
   */
  readLease(): Promise<DocData | null>;
  /** Updates the lease's `runningTasks` (and `updatedAt`), only while `machineId` still holds it. */
  setLeaseRunning(machineId: string, runningTasks: number): Promise<void>;
  /**
   * Drops and reopens the connection now, skipping any reconnect backoff (Firestore waits up to a
   * minute between attempts after the network dropped). Listeners stay; never throws.
   */
  reconnect(): Promise<void>;
  /** Stops everything (listeners, connections). The saved login stays. */
  close(): Promise<void>;
}

/** What a machine writes into the lease when it takes it. */
export interface LeaseClaim {
  machineId: string;
  machineName: string;
  platform: string;
  runningTasks: number;
}

/** The lease document's path under `users/{uid}/`. */
export const LEASE_PATH = "presence/active";

/** Makes a store. The real one loads the Firebase SDK on first call (a dynamic import), never at startup. */
export type CloudStoreFactory = (config: FirebaseConfig, session: SessionStorage) => CloudStore | Promise<CloudStore>;

/** A sign-in or Firestore failure the page can show as is. */
export class CloudError extends Error {
  constructor(
    message: string,
    readonly code: string = "cloud/error",
  ) {
    super(message);
    this.name = "CloudError";
  }
}
