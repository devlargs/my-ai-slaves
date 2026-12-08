import type { GithubIssueMode, ProviderId } from "@my-ai-slaves/shared";
import { LayoutGridIcon, ListIcon } from "lucide-react";
import type { ReposView } from "@/lib/repos-view";

export const VIEWS: { value: ReposView; label: string; icon: typeof ListIcon }[] = [
  { value: "grid", label: "Grid", icon: LayoutGridIcon },
  { value: "list", label: "List", icon: ListIcon },
];

/** Where the repo picked in "Register a repository" is. */
export type RepoWhere = "local" | "remote";

/** A label in use, with how many repos have it. */
export interface LabelCount {
  label: string;
  count: number;
}

/** What a repo's availability allows: the card and the tile both dim and lock the same way. */
export interface RepoLock {
  unreachable: boolean;
  /** A repo on this machine without a usable folder here (from cloud sync, or moved): set its path. */
  pathMissing: boolean;
  locked: boolean;
}

export const FILTER_KEY = "slaves.repoLabelFilter";
/** Filter value for repos without any label (labels can't contain control characters, so no clash). */
export const NO_LABEL = "\u0000none";
export const SUGGESTED_LABELS = ["Personal", "Company"];

export const DEFAULT_COMMITTER = "__default__";

export const ISSUE_MODES: { value: GithubIssueMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "mine", label: "Opened by me" },
  { value: "assigned", label: "Assigned to me" },
  { value: "label", label: "With label…" },
  { value: "any", label: "Any open issue" },
];

/** The CLIs a remote repo can get an account for, in the order they're offered. */
export const REMOTE_PROVIDERS = ["claude-code", "cursor-agent", "antigravity"] as const;

/** A new remote account's label ends with its CLI: `box-claude`, `box-cursor`, `box-gemini`. */
export const LABEL_SUFFIX: Record<ProviderId, string> = { "claude-code": "claude", "cursor-agent": "cursor", antigravity: "gemini" };
