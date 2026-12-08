import { z } from "zod";
import { Timestamp, timestampNow } from "./common";
import { PlatformKey } from "./platform";
import { SavedPrompt } from "./prompts";

export const RepoSlug = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,99}$/);

/**
 * A task's `repo` when it has no repository: an Ask-only question on the subscription you pick. It runs
 * read-only in an empty scratch folder, with no repo prompts and nothing to diff. Never a repo slug
 * (those can't start with "_"), so it can't clash with a registered repo.
 */
export const NO_REPO = "_none";
export const NO_REPO_NAME = "No repository";

/** The task message a new GitHub issue becomes (Repos page; {number} {title} {body} {url} are filled in). */
export const DEFAULT_ISSUE_TEMPLATE = `#{number} {title}

{body}

{url}

When you commit this, end the commit message with "fixes #{number}".

If this issue is already fixed in the code and you're 90–100% confident, just comment on the issue and close it.`;

/** The default before the "already fixed" line: repos still on it get the current default. */
const PREVIOUS_ISSUE_TEMPLATE = `#{number} {title}

{body}

{url}

When you commit this, end the commit message with "fixes #{number}".`;

export const GITHUB_ISSUE_MODES = ["off", "mine", "assigned", "label", "any"] as const;
export const GithubIssueMode = z.enum(GITHUB_ISSUE_MODES);
export type GithubIssueMode = z.infer<typeof GithubIssueMode>;

/** Which of the repo's new GitHub issues become queued tasks (only while Settings' issue polling is on). */
export const RepoGithubIssues = z.object({
  /** mine = opened by you, assigned = assigned to you, label = has `label`, any = every open issue. */
  mode: GithubIssueMode.default("off"),
  label: z.string().trim().max(50).nullable().default(null),
  template: z
    .string()
    .max(20000)
    .default(DEFAULT_ISSUE_TEMPLATE)
    .transform((t) => (t === PREVIOUS_ISSUE_TEMPLATE ? DEFAULT_ISSUE_TEMPLATE : t)),
  /** Comment on and close the issue when its task is marked finished. */
  closeOnFinish: z.boolean().default(false),
  /** When import was turned on: issues opened before this are never imported. null while off. */
  since: Timestamp.nullable().default(null),
});
export type RepoGithubIssues = z.infer<typeof RepoGithubIssues>;

/** `.data/github-issues.json`: per repo, the issues already queued and the last list's ETag. */
export const GithubIssuesFile = z.object({
  repos: z
    .record(
      z.string(),
      z.object({
        imported: z.array(z.int()).default([]),
        etag: z.string().nullable().default(null),
        /** owner/name the ETag belongs to. */
        slug: z.string().nullable().default(null),
        /** The list query the ETag belongs to (a different query drops it). */
        query: z.string().nullable().default(null),
      }),
    )
    .default({}),
});
export type GithubIssuesFile = z.infer<typeof GithubIssuesFile>;

export const Repo = z.object({
  id: RepoSlug,
  name: z.string().min(1),
  /** SSH host (from ~/.ssh/config) the repo lives on; null = this Mac. */
  host: z.string().min(1).nullable().default(null),
  /** Absolute path to the repo on that machine. */
  path: z.string().min(1),
  /**
   * Legacy, read only: v0.1.61 kept "cloud sync brought this repo without a folder here" in this file.
   * It now lives in `cloud.json` (`needsPath`), so repos.json keeps its pre-sync shape; no default, so
   * nothing adds it to a file. RepoService.list() fills it in from both.
   */
  needsPath: z.boolean().optional(),
  defaultBranch: z.string().min(1),
  /** Ordered account ids; first available one runs the task. */
  accountChain: z.array(z.string()).default([]),
  /**
   * Author + committer for every commit on this repo's tasks: one of Settings' committers.
   * null (or a deleted one) = the default committer, else your git config.
   */
  committerId: z.string().min(1).nullable().default(null),
  /** Legacy per-repo identity; moved into Settings' committers on startup. */
  committerName: z.string().min(1).nullable().default(null),
  committerEmail: z.email().nullable().default(null),
  /** Your own tags for telling repos apart (e.g. "personal", "company"). App only; never sent to a CLI. */
  labels: z.array(z.string().min(1).max(40)).default([]),
  /**
   * Hidden (Settings → Security): not shown anywhere in the app (its tasks, history and usage
   * neither), and its queued tasks wait until it is shown again.
   */
  hidden: z.boolean().default(false),
  /**
   * Hidden only on these kinds of computer (Settings → Security "Hide on Mac / Windows"): there it counts
   * as hidden, elsewhere it is shown unless `hidden`. Shared by every computer of the data folder. No
   * default, so nothing adds it to a file.
   */
  hiddenOn: z.array(PlatformKey).optional(),
  githubIssues: RepoGithubIssues.prefault({}),
  createdAt: timestampNow(),
  updatedAt: timestampNow(),
});
export type Repo = z.infer<typeof Repo>;

/** Colours a repo label can have (soft tint + matching ink). "gray" = the plain, untinted pill. */
export const LABEL_COLORS = ["gray", "coral", "amber", "green", "teal", "blue", "violet", "pink"] as const;
export const LabelColor = z.enum(LABEL_COLORS);
export type LabelColor = z.infer<typeof LabelColor>;

export const ReposFile = z.object({
  repos: z.array(Repo).default([]),
  /**
   * One colour per label, shared by every repo that has it. Keyed by the lowercased label (labels
   * are matched ignoring case); labels without an entry are gray. Kept when a label goes unused, so
   * adding it back brings its colour back.
   */
  labelColors: z.record(z.string(), LabelColor).default({}),
});
export type ReposFile = z.infer<typeof ReposFile>;

/**
 * One of a repo's prompts. You tick which ones a task sends; `default` ones come pre-ticked in the
 * composer. Sent as written, no heading added.
 */
export const RepoPrompt = SavedPrompt.extend({
  default: z.boolean().default(false),
});
export type RepoPrompt = z.infer<typeof RepoPrompt>;

/**
 * `.data/knowledge/<repo>.json`. Array order is the order bound repo prompts are sent in.
 * Older files held one `basePrompt` string: it becomes a "Base prompt" entry, ticked by default,
 * so nothing that used to be sent stops being sent.
 */
/** Fields KnowledgeFile's migration removes (older builds read the new `prompts` list without them). */
export const KNOWLEDGE_RETIRED_KEYS = ["basePrompt"] as const;

export const KnowledgeFile = z.preprocess(
  (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    const { basePrompt, ...rest } = raw as Record<string, unknown>;
    if (Array.isArray(rest.prompts) || typeof basePrompt !== "string") return rest;
    return {
      ...rest,
      prompts: basePrompt.trim() ? [{ id: "base-prompt", name: "Base prompt", body: basePrompt, default: true }] : [],
    };
  },
  z.object({
    repo: RepoSlug,
    prompts: z.array(RepoPrompt).default([]),
    updatedAt: timestampNow(),
  }),
);
export type KnowledgeFile = z.infer<typeof KnowledgeFile>;
