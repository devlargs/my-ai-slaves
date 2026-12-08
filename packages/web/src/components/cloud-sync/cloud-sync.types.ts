import type { CloudChoice, CloudSyncState } from "@my-ai-slaves/shared";
import type { BadgeVariant } from "@/components/ui/badge";

export const STATE_LABEL: Record<CloudSyncState, string> = {
  "signed-out": "Signed out",
  connecting: "Connecting…",
  "needs-choice": "Choose how to sync",
  syncing: "Syncing…",
  synced: "Synced",
  offline: "Offline",
  error: "Sync error",
};

export const STATE_BADGE: Record<CloudSyncState, BadgeVariant> = {
  "signed-out": "outline",
  connecting: "secondary",
  "needs-choice": "warning",
  syncing: "secondary",
  synced: "success",
  offline: "warning",
  error: "destructive",
};

export const CONFIG_FIELDS = [
  { key: "apiKey", label: "API key" },
  { key: "authDomain", label: "Auth domain" },
  { key: "projectId", label: "Project ID" },
  { key: "appId", label: "App ID" },
] as const;

export type ConfigKey = (typeof CONFIG_FIELDS)[number]["key"];
export type ConfigDraft = Record<ConfigKey, string>;

export const BLANK_CONFIG: ConfigDraft = { apiKey: "", authDomain: "", projectId: "", appId: "" };

export interface CloudChoiceOption {
  choice: CloudChoice;
  title: (machine: string) => string;
  detail: string;
}

export const CHOICES: CloudChoiceOption[] = [
  { choice: "cloud", title: () => "Use cloud settings", detail: "The cloud's copy replaces this computer's. Things only here are kept and uploaded." },
  { choice: "upload", title: (m) => `Upload this ${m}'s settings`, detail: "This computer's copy replaces the cloud's." },
  { choice: "merge", title: () => "Merge (newest wins per item)", detail: "Each repo, prompt, account and setting keeps its newest version." },
];

/** The sign-in form's buttons: which one is waiting on the server. */
export type SignInBusy = "sign-in" | "create" | null;
/** The signed-in view's buttons: which one is waiting on the server. */
export type SignedInAction = "sync" | "sign-out";
