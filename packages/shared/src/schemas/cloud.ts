import { z } from "zod";
import { Timestamp } from "./common";

/**
 * The Firebase web app config (Firebase console → Project settings → Your apps). None of it is a
 * secret (every Firebase web page ships it), but it names your project, so it is never committed:
 * it comes from Settings → Cloud sync or the SLAVES_FIREBASE_* env vars.
 */
export const FirebaseConfig = z.object({
  apiKey: z.string().trim().min(1).max(200),
  authDomain: z.string().trim().min(1).max(200),
  projectId: z.string().trim().min(1).max(200),
  appId: z.string().trim().min(1).max(200),
});
export type FirebaseConfig = z.infer<typeof FirebaseConfig>;

/** What the content of a synced document was when this machine and the cloud last agreed on it. */
export const CloudSyncedDoc = z.object({
  /** Hash of the document as this machine sees it; null = deleted. */
  hash: z.string().nullable(),
  at: Timestamp,
});

/**
 * `.data/cloud.json`: this machine's side of cloud sync. Never uploaded. The Firebase login itself
 * is in `cloud-session.json`.
 */
export const CloudFile = z.object({
  /** Random id made once per install; the key of this machine's repo paths and CLI commands in the cloud. */
  machineId: z
    .string()
    .regex(/^[a-z0-9-]{8,64}$/)
    .nullable()
    .default(null),
  /** "Mac" / "PC", shown in the machine list. */
  machineName: z.string().max(60).default(""),
  firebase: FirebaseConfig.nullable().default(null),
  /** The Firebase user whose first-sign-in choice was made here: later sign-ins sync without asking. */
  linkedUid: z.string().max(200).nullable().default(null),
  lastSyncedAt: Timestamp.nullable().default(null),
  /** Per document path (e.g. `repos/my-app`): what was last agreed with the cloud. */
  synced: z.record(z.string(), CloudSyncedDoc).default({}),
  /** Documents changed here and not uploaded yet, with when they were changed (newest wins). */
  dirty: z.record(z.string(), Timestamp).default({}),
  /**
   * Repos cloud sync brought here without a folder on this machine (their `path` in repos.json is
   * another machine's, only a hint). Kept here, not in repos.json, so that file keeps the shape older
   * releases read and rewrite.
   */
  needsPath: z.array(z.string()).default([]),
  /** Accounts that can't log in on this machine (a second Cursor account), with why. Same reason. */
  blockedAccounts: z.record(z.string(), z.string().max(500)).default({}),
  /**
   * The machine that held the "active machine" lease when this one last heard (so a start while
   * offline knows whether it was locked). Only written while signed in.
   */
  activeMachine: z
    .object({
      machineId: z.string().max(64),
      name: z.string().max(200),
      platform: z.string().max(40),
      since: z.string().max(40).nullable(),
    })
    .nullable()
    .optional(),
});
export type CloudFile = z.infer<typeof CloudFile>;

/**
 * `.data/cloud-session.json`: Firebase's own saved login (it holds the refresh token). Written only
 * through Firebase Auth's persistence; never read into logs or responses, like `cli-config/`.
 */
export const CloudSessionFile = z.object({
  entries: z.record(z.string(), z.unknown()).default({}),
});
export type CloudSessionFile = z.infer<typeof CloudSessionFile>;

export const CLOUD_CHOICES = ["cloud", "upload", "merge"] as const;
export const CloudChoice = z.enum(CLOUD_CHOICES);
export type CloudChoice = z.infer<typeof CloudChoice>;
