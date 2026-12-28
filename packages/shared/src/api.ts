/**
 * REST contract. All routes are under /api, JSON in and out. Request bodies are zod schemas in
 * schemas/requests.ts (validated by the server, their types used by the web app).
 * Errors: non-2xx status with body `ApiError`.
 */
import type { Account, AccountStatus, UsageLimits } from "./schemas/accounts";
import type { ActivityEntry, TokenUsage } from "./schemas/activity";
import type { ProviderId } from "./schemas/common";
import type { PlatformKey } from "./schemas/platform";
import type { Task, TaskStatus } from "./schemas/queue";
import type { SavedPrompt as SavedPromptT } from "./schemas/prompts";
import type { KnowledgeFile, LabelColor, Repo, RepoPrompt } from "./schemas/repos";
import type { SettingsFile } from "./schemas/settings";

export interface ApiError {
  error: string;
}

/** GET /api/session — 200 when the token cookie is valid. */
export interface SessionInfo {
  ok: true;
  dataDir: string;
}

// ── Settings ────────────────────────────────────────────────────────────────
/** GET /api/settings → Settings · PUT /api/settings (body: Settings minus updatedAt) → Settings */
export type Settings = SettingsFile;
export type UpdateSettingsRequest = Omit<SettingsFile, "updatedAt">;

// ── Data folder size (Settings → Desktop app) ───────────────────────────────
/** GET /api/data/usage → DataFolderUsage: measured from file sizes only, links not followed. */
export interface DataFolderUsage {
  bytes: number;
  files: number;
  /** Top-level files and folders, biggest first. */
  items: { name: string; dir: boolean; bytes: number; files: number }[];
  /** The cloud drive the folder is inside ("Google Drive", "OneDrive"…), or null. */
  cloudDrive: string | null;
  /** ISO time the walk finished. */
  measuredAt: string;
}

// ── Data files ──────────────────────────────────────────────────────────────
/**
 * GET /api/data/recoveries → DataFileRecovery[]: data files that failed validation since the server
 * started and were backed up and repaired (oldest first; empty almost always).
 */
export interface DataFileRecovery {
  file: string;
  /**
   * `salvaged`: only the invalid list items were dropped. `recovered`: the whole file was reset.
   * `backup`: nothing was wrong; a copy was made before the first cloud sync changed it.
   */
  outcome: "salvaged" | "recovered" | "backup";
  /** Where the original file was moved; rename it back (after fixing it) to restore it. */
  backup: string;
  /** Why the file didn't validate (its first few problems). */
  reason: string;
  /** Paths of the list items that were dropped (`salvaged` only), e.g. `repos.2`. */
  dropped: string[];
  at: string;
}

// ── Accounts ────────────────────────────────────────────────────────────────
/** `status` is the effective status right now (a past limitedUntil reads as available). */
export type AccountView = Account & {
  status: AccountStatus;
  /** Seconds until a limited account frees up; null when not limited. */
  secondsUntilAvailable: number | null;
  /** Who the CLI is logged in as, from its last status check (kept in memory, never saved). */
  email: string | null;
  /** e.g. "max" (Claude) or "Team: Acme" (Cursor). */
  plan: string | null;
  /** Claude: the 5-hour session and weekly usage its last run reported (null until one does). */
  usageLimits?: UsageLimits | null;
};
/** GET /api/accounts → AccountView[] (in Settings-page order) */
/** POST /api/accounts */
/**
 * In-app login, same as running the CLI's own login: the CLI opens your browser, you sign in on the
 * provider's site, and its local callback finishes the login by itself.
 *  - "starting"  → waiting for the CLI to start the sign-in
 *  - "open-url"  → sign in in the browser tab that opened (`url` re-opens it). If `acceptsCode`, the
 *                  CLI also accepts a code pasted back (fallback when the browser can't redirect).
 *  - "verifying" → checking the login
 *  - "success" | "failed" | "cancelled"
 * POST /api/accounts/:id/login → LoginState (starts a fresh login; updates arrive as `login.updated` over WS)
 * GET  /api/logins/:loginId → LoginState
 * POST /api/logins/:loginId/code (body LoginCodeRequest) → LoginState
 * POST /api/logins/:loginId/cancel → LoginState
 */
export type LoginStatus = "starting" | "open-url" | "verifying" | "success" | "failed" | "cancelled";
export interface LoginState {
  loginId: string;
  accountId: string;
  provider: ProviderId;
  status: LoginStatus;
  /** Sign-in page printed by the CLI. */
  url: string | null;
  /** Claude: a code from the sign-in page can be pasted instead of the automatic redirect. */
  acceptsCode: boolean;
  /** Short human message for the current step or the failure reason. */
  message: string | null;
  /** Logged-in account, once known. */
  email: string | null;
  /** The CLI's output as plain text (for a collapsible "details" view). */
  output: string;
}
/** POST /api/accounts/:id/check → AccountView (re-runs the CLI's auth status) */
/** POST /api/accounts/:id/clear-limit → AccountView */
/** DELETE /api/accounts/:id → { ok: true } (logs the CLI out for that config dir, deletes the dir, removes it from repo chains) */

// ── Visibility (Settings → Security) ────────────────────────────────────────
/**
 * GET /api/visibility → Visibility · PUT /api/visibility (body SetVisibilityRequest) → Visibility.
 * The only response that lists hidden repos and subscriptions: every other one leaves them out.
 */
export interface Visibility {
  /** `hiddenOn`: the kinds of computer it is hidden on only; `hiddenHere`: hidden on this computer (either way). */
  repos: { id: string; name: string; host: string | null; hidden: boolean; hiddenOn: PlatformKey[]; hiddenHere: boolean }[];
  accounts: { id: string; provider: ProviderId; host: string | null; hidden: boolean }[];
}

// ── SSH hosts on this computer (Settings → SSH hosts) ───────────────────────
/**
 * GET /api/ssh-hosts → SshHosts · PUT /api/ssh-hosts (body SetSshHostRequest) → SshHosts.
 * A repo's or subscription's `host` is the ~/.ssh/config alias of the computer that added it; another
 * computer can know the same server by another name, and maps it here (never synced).
 */
export interface SshHosts {
  hosts: {
    /** The alias saved on the repos / subscriptions. */
    host: string;
    /** What ssh is given on this computer instead, or null for `host` itself. */
    alias: string | null;
    /** `host` is a Host entry in this computer's ~/.ssh/config. */
    inConfig: boolean;
    /** Names of the (shown) repos and subscriptions that use it. */
    usedBy: string[];
  }[];
  /** This computer's ~/.ssh/config Host entries, with their HostName. */
  local: { host: string; hostname: string | null }[];
}

// ── Repos ───────────────────────────────────────────────────────────────────
/** Whether the repo can be reached right now (checked in the background). */
export interface RepoAvailability {
  /**
   * `path-missing`: a repo on this machine whose folder isn't set here (it came from cloud sync), is
   * gone, or isn't a git repo any more. Its tasks wait until you set its path on this machine.
   */
  state: "ok" | "unreachable" | "path-missing" | "checking";
  /** Why it can't be reached (e.g. "ssh: connect to host dev: Operation timed out"). */
  message: string | null;
  checkedAt: string | null;
}
export type RepoView = Repo & { availability: RepoAvailability };
/** GET /api/repos/:id/github-issues: the repo's issue import state (kept in memory, never saved). */
export interface GithubIssueStatus {
  /** Settings → General "Allow issue polling". */
  polling: boolean;
  /** owner/name from the repo's origin remote, once checked. */
  slug: string | null;
  lastPollAt: string | null;
  error: string | null;
}
/** POST /api/repos/:id/github-issues/check: the status after checking, plus how many issues it queued. */
export interface GithubIssueCheck extends GithubIssueStatus {
  queued: number;
}
/** GET /api/repos → RepoView[] · POST /api/repos → RepoView · POST /api/repos/:id/check → RepoView */

/** GET /api/remote/hosts: what VS Code's Remote Explorer shows (SSH hosts + remembered folders). */
export interface RemoteHost {
  host: string;
  /** HostName from ~/.ssh/config, if set. */
  hostname: string | null;
  /** Remote folders VS Code has opened on this host (newest first). */
  recentFolders: string[];
}
/** PATCH /api/repos/:id → Repo */
/** GET /api/label-colors → LabelColors · PUT /api/label-colors (body: SetLabelColorRequest) → LabelColors */
export type LabelColors = Record<string, LabelColor>;
/** DELETE /api/repos/:id → { ok: true } (refused with 409 while it has tasks in the queue) */

/** GET /api/repos/:id/graph?limit=<n> → RepoGraph (read-only `git log --all`, newest first) */
export interface GraphCommit {
  hash: string;
  parents: string[];
  author: string;
  email: string;
  /** SHA-256 of the trimmed, lowercased author email: the Gravatar id for the author's avatar. */
  avatar: string;
  /** Author date, ISO 8601. */
  date: string;
  subject: string;
  /** Refs pointing at this commit, as git prints them: "HEAD -> main", "origin/main", "tag: v1.0". */
  refs: string[];
}
export interface RepoGraph {
  commits: GraphCommit[];
  /** The checked-out branch (or commit, when detached). */
  head: string | null;
  /** True when there are older commits past the limit. */
  more: boolean;
  /** Local branches (`refs/heads`), sorted by name. */
  local: LocalBranch[];
  /** Remote-tracking branches (`refs/remotes`, without `<remote>/HEAD`), sorted by remote then name. */
  remote: RemoteBranch[];
  /** What the toolbar's Undo / Redo would do right now. */
  history: GitHistory;
  /** Uncommitted changes in the checkout (the graph's "// WIP" row); null when the tree is clean. */
  wip: WipSummary | null;
  /** `git stash list`, newest first (stash@{0} first). The graph draws each above the commit it was made on. */
  stashes: StashEntry[];
}

/** GET /api/repos/:id/pulls → the repo's open GitHub pull requests (`gh pr list`, the gh CLI's own login). */
export interface PullRequestSummary {
  number: number;
  title: string;
  /** The author's GitHub login. */
  author: string;
  /** The PR's branch, and the branch it merges into. */
  head: string;
  base: string;
  /** The head branch lives in a fork (its owner is `headOwner`). */
  fork: boolean;
  headOwner: string | null;
  draft: boolean;
  /** APPROVED, CHANGES_REQUESTED, REVIEW_REQUIRED, or null. */
  review: string | null;
  url: string;
  /** ISO 8601. */
  updatedAt: string;
}
export interface RepoPullRequests {
  /** owner/name, null when origin isn't on GitHub. */
  slug: string | null;
  pulls: PullRequestSummary[];
  /** Why the list couldn't be read (not a GitHub repo, gh missing or logged out); null when it was. */
  error: string | null;
}

/** One stash (`stash@{index}`). */
export interface StashEntry {
  /** 0 = stash@{0}, the newest. */
  index: number;
  /** The stash commit. */
  hash: string;
  /** The commit it was made on (its first parent). */
  base: string;
  /** "WIP on main: 59bf2b5 Merge …" or "On main: <your message>". */
  message: string;
  /** When it was made, ISO 8601. */
  date: string;
  author: string;
  email: string;
  /** Gravatar id of the author's email (as GraphCommit.avatar). */
  avatar: string;
}

/** Counts of the checkout's uncommitted files (staged, unstaged and untracked), each path counted once. */
export interface WipSummary {
  files: number;
  added: number;
  modified: number;
  deleted: number;
  /** Files with unresolved conflicts (counted in `modified` too). */
  conflicts: number;
  /** A merge stopped on conflicts and waits to be committed or aborted. */
  merging: boolean;
}
/**
 * GET /api/repos/:id/wip → WorkingChanges (read-only `git status` + `git diff`): what isn't committed yet.
 * Untracked files count as unstaged additions. A file can be in both lists (part staged, part not).
 * During a merge that stopped on conflicts, `merge` is set and the staged files are the resolved ones.
 */
export interface WorkingChanges {
  /** The checked-out branch (or commit, when detached). */
  head: string | null;
  staged: CommitFile[];
  unstaged: CommitFile[];
  /** Files with unresolved conflicts (never in `unstaged`). Staging one marks it resolved. */
  conflicted: CommitFile[];
  /** Index vs HEAD (`git diff --cached`). */
  stagedPatch: string;
  /** Working tree vs index (`git diff`), plus untracked files as new files. */
  unstagedPatch: string;
  /** The conflicted files as they are now (conflict markers included) vs HEAD. */
  conflictedPatch: string;
  /** The merge in progress (it stopped on conflicts), or null. */
  merge: MergeState | null;
  /** Part of the diff was over the size limit and left out (each patch stops at about 8 MB; see repo-git.ts). */
  truncated?: boolean;
}

/** A merge that stopped on conflicts: resolve the files, then commit it, or abort it. */
export interface MergeState {
  /** What's being merged in: a branch name, else the commit's short hash. */
  ref: string;
  /** git's message for the merge commit ("Merge branch 'x' into y"): first line, and the rest. */
  summary: string;
  description: string;
}

/**
 * The graph toolbar's actions. Only run when you click them (tasks never touch branches).
 * POST /api/repos/:id/git/undo | /git/redo → GitActionResult
 * POST /api/repos/:id/git/pull GitPullRequest → GitActionResult
 * POST /api/repos/:id/git/branch GitBranchRequest → GitActionResult (creates it at HEAD and checks it out)
 * All refused with 409 while a task is running in the repo.
 */
export interface GitHistory {
  /** "commit \"fix login\"", "pull", "checkout main", "create branch feat/x"; null = nothing to undo. */
  undo: string | null;
  redo: string | null;
}
/**
 * The WIP panel's actions, also only run on a click (refused with 409 while a task runs there).
 * POST /api/repos/:id/git/stage | /git/unstage GitPathsRequest → { ok: true }
 *   (null = every change; paths are relative to the repo root, taken literally)
 * POST /api/repos/:id/git/commit GitCommitRequest → GitActionResult (commits what's staged)
 */
export interface GitActionResult {
  history: GitHistory;
  /** A merge (right-click menu) stopped on conflicts: it is left in progress for the WIP panel. */
  conflicts?: true;
}

/**
 * "Compose commits with AI": the AI commits the staged changes in the background, outside the queue.
 * POST /api/repos/:id/git/compose → ComposeStatus (started; 409 while a task runs there or it already composes,
 *   400 when no subscription in the repo's chain can run it)
 * GET /api/repos/:id/git/compose → ComposeStatus
 */
export interface ComposeStatus {
  /** The AI is composing commits in the repo right now (every other graph action there is refused). */
  composing: boolean;
  /** Why the last compose in the repo failed; null when it worked (or none ran since the app started). */
  error: string | null;
}

/** GET /api/repos/:id/rebase-plan?onto=<ref> → RebasePlan (read-only: the commits it would replay, oldest first) */
export interface RebasePlan {
  onto: string;
  commits: { hash: string; subject: string }[];
}
/** GET /api/repos/:id/compare/:hash → CompareResult (read-only `git diff <hash>`: the commit vs the working directory) */
export interface CompareResult {
  hash: string;
  files: CommitFile[];
  patch: string;
  /** Part of the diff was over the size limit and left out (each patch stops at about 8 MB; see repo-git.ts). */
  truncated?: boolean;
}
export interface LocalBranch {
  /** "main", "fix/announce-notice-banner". */
  name: string;
  commit: string;
  /** The checked-out branch. */
  current: boolean;
  /** Upstream as git shortens it ("origin/main"), null when none. */
  upstream: string | null;
  ahead: number;
  behind: number;
  /** The upstream branch is gone from the remote. */
  gone: boolean;
}
export interface RemoteBranch {
  /** "origin". */
  remote: string;
  /** Branch name on the remote: "main". */
  name: string;
  /** "origin/main", as it appears in commit refs. */
  ref: string;
  commit: string;
}

/** GET /api/repos/:id/commits/:hash → CommitDetail (read-only `git show`, compared to the first parent) */
export interface CommitFile {
  /** A = added, M = modified, D = deleted, R = renamed, C = copied, T = type changed. */
  status: "A" | "M" | "D" | "R" | "C" | "T";
  path: string;
  /** The old path of a rename or copy. */
  oldPath: string | null;
}
export interface CommitDetail extends GraphCommit {
  /** The message after the subject line (may be empty). */
  body: string;
  committer: string;
  /** Committer date, ISO 8601. */
  committerDate: string;
  /** People credited by `Co-authored-by: Name <email>` trailers in the message, each email once. */
  coAuthors: { name: string; email: string; avatar: string }[];
  files: CommitFile[];
  /** Unified diff against the first parent (or against nothing, for a root commit). */
  patch: string;
  /** Part of the diff was over the size limit and left out (each patch stops at about 8 MB; see repo-git.ts). */
  truncated?: boolean;
}

/** GET /api/fs/browse?path=<abs>&host=<ssh host> (defaults to home; host omitted = this Mac) */
export interface FsBrowseResponse {
  path: string;
  parent: string | null;
  isGitRepo: boolean;
  dirs: { name: string; path: string; isGitRepo: boolean }[];
}

// ── Repo prompts ────────────────────────────────────────────────────────────
/** GET /api/repos/:id/knowledge → KnowledgeFile */
export type Knowledge = KnowledgeFile;
/** GET /api/repos/:id/prompts → RepoPrompt[] (send order) · POST (CreateRepoPromptRequest) → RepoPrompt */
/** PATCH /api/repos/:id/prompts/:promptId → RepoPrompt · DELETE → { ok } · PUT /api/repos/:id/prompts/order (ReorderRequest) */

// ── Prompt preview ──────────────────────────────────────────────────────────
/** POST /api/prompt/preview */
export interface PromptPreviewResponse {
  prompt: string;
  layers: { name: "global" | "repo" | "prompts" | "message" | "repos" | "attachments"; included: boolean }[];
}

// ── Tasks ───────────────────────────────────────────────────────────────────
export type TaskView = Task & {
  /** e.g. "All accounts in the chain are limited; next free at 15:45". null when not waiting. */
  waitingNote: string | null;
};
/** GET /api/tasks → TaskView[] (queue order) */
/** POST /api/tasks → TaskView */
/** PUT /api/tasks/order (body ReorderRequest, only pending tasks move) */
/** POST /api/tasks/:id/cancel — pending: removed from queue; running: stopped → interrupted */
/** POST /api/tasks/:id/retry — interrupted/needs-review: back to pending, runs again in a new session (the repo is left as it is) */
/** POST /api/tasks/:id/reply (body ReplyRequest) — needs-review/interrupted (with a session): resumes the CLI session */

// ── Prompt library ──────────────────────────────────────────────────────────
/**
 * GET /api/prompts → SavedPrompt[] (library order)
 * POST /api/prompts (CreatePromptRequest) → SavedPrompt
 * PATCH /api/prompts/:id (UpdatePromptRequest) → SavedPrompt
 * PUT /api/prompts/order (ReorderRequest)
 * DELETE /api/prompts/:id → { ok: true } (tasks that bound it skip it, with a warning in their history)
 */
export type SavedPromptView = SavedPromptT & {
  /** Attachment ids whose file isn't on this computer (the prompt came from cloud sync, files don't). */
  missingAttachmentIds?: string[];
};
/** GET /api/repos/:id/prompts → RepoPromptView[] */
export type RepoPromptView = RepoPrompt & { missingAttachmentIds?: string[] };

// ── Attachments ─────────────────────────────────────────────────────────────
/**
 * POST /api/attachments?name=<file name> with the raw file as the body
 * (Content-Type: application/octet-stream) → Attachment. One file per request.
 * GET /api/attachments/:id → the image bytes, only for byte-verified images (previews).
 */
/** GET /api/tasks/:id/history → ActivityEntry[] */
export type TaskHistoryResponse = ActivityEntry[];
/** One of a task's recorded runs, in `DiffResponse.runs`. */
export interface DiffRun {
  at: string;
  /** 0 = the task's message, n = its nth reply. */
  prompt: number;
  /** The start of that prompt's text. */
  text: string;
  /** It changed no files. */
  empty: boolean;
}
/** GET /api/tasks/:id/diff[?run=N] (N = index in `runs`; default: the latest run that changed something) */
export interface DiffResponse {
  /** The task's recorded runs, oldest first. Absent: none were recorded, so `patch` is what changed since the task started. */
  runs?: DiffRun[];
  /** Which of `runs` the patch is from. */
  run?: number;
  /** What the run changed (committed, uncommitted and new files). */
  patch: string;
  /** The branch checked out at the run's end, or now without recorded runs (or the commit, when detached). */
  ref: string;
  /** The commit the run started on ("" in a repo without commits), or the one the changes are compared to. */
  from: string;
  /** Where the checkout was when the task started; null for a task from an older version (legacy ai/ branch). */
  startedOn: { ref: string; commit: string } | null;
  repoPath: string;
  /** Part of the diff was over the size limit and left out (each patch stops at about 8 MB; see repo-git.ts). */
  truncated?: boolean;
}
/** POST /api/tasks/:id/finish → { ok: true } — off the queue, into History as done; nothing in the repo is touched */
/** POST /api/tasks/:id/discard (body { confirm: true }) → { ok: true } — stops it if running, off the queue; nothing in the repo is touched */

// ── History ─────────────────────────────────────────────────────────────────
/** GET /api/history?offset=0&limit=50&q=<search>&repo=<id> (repeated for several) → HistoryPage (newest first; tasks no longer in the queue) */
export interface HistoryPage {
  items: HistoryItem[];
  /** How many history items there are in all. */
  total: number;
  /** The offset to ask for next, or null when this page reached the end. */
  nextOffset: number | null;
  /** Every repo in History with its number of tasks, whatever the search and filter. Absent from an older server. */
  repos?: { id: string; count: number }[];
}
export interface HistoryItem {
  taskId: string;
  title: string;
  repo: string;
  message: string;
  outcome: Extract<TaskStatus, "done" | "failed"> | "discarded" | "cancelled";
  lastAccount: string | null;
  branch: string | null;
  queuedAt: string;
  endedAt: string;
}

/** The package manager a repo's scripts are run with (from package.json's `packageManager`, else its lockfile). */
export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/** One of a repo's Claude Code skills (`.claude/skills/<name>/SKILL.md`) or custom commands (any `.md` under `.claude/commands/`). */
export interface RepoSkill {
  /** What follows "/" when you invoke it. */
  name: string;
  kind: "skill" | "command";
  /** Its frontmatter `description`, else the first line of its text. */
  description: string;
  /** Its frontmatter `argument-hint`, e.g. `[issue-number]`. */
  argumentHint?: string;
  /** One of yours (~/.claude skills, commands or plugins on the computer that runs the task), not one of the repo's. */
  personal?: true;
  /** From this plugin of yours (`/<plugin>:<name>`). */
  plugin?: string;
}

/** GET /api/repos/:id/skills → the repo's own skills and commands + your personal skills, commands and plugins, by name. */
export interface RepoSkills {
  skills: RepoSkill[];
}

/** GET /api/repos/:id/scripts → the `scripts` of the repo's package.json, in file order. */
export interface RepoScripts {
  /** False when the repo has no package.json at its root. */
  found: boolean;
  packageManager: PackageManager;
  scripts: { name: string; command: string }[];
}

export type ScriptRunStatus = "running" | "done" | "failed" | "stopped";

/** One run of a repo script started from the app (the latest per script is kept in memory). */
export interface ScriptRunInfo {
  id: string;
  repoId: string;
  script: string;
  /** What was run, e.g. "npm run dev". */
  commandLine: string;
  status: ScriptRunStatus;
  exitCode: number | null;
  startedAt: string;
  endedAt: string | null;
}

export interface ScriptRun extends ScriptRunInfo {
  /** stdout + stderr as it came (the last 256 KB). */
  output: string;
}

/** One script running right now, for the Running Scripts page. */
export interface RunningScript extends ScriptRunInfo {
  repoName: string;
  /** The SSH host it runs on; null = this computer. */
  host: string | null;
  /** TCP ports it (or anything it started) listens on; null = they couldn't be read (or weren't asked for). */
  ports: number[] | null;
}

/** GET /api/scripts[?ports=0] → every script running right now (hidden repos' left out), oldest first. */
export interface RunningScriptsResponse {
  scripts: RunningScript[];
}

/** A repo's terminal: its shell's state and the output so far (escape codes included, the last 256 KB). */
export interface TerminalSnapshot {
  running: boolean;
  /** Once it ended on its own: the shell's exit code (null after End). */
  exitCode: number | null;
  output: string;
}

// ── Statistics ──────────────────────────────────────────────────────────────
/** One run's token usage, from the activity log. */
export interface UsageRecord {
  at: string;
  taskId: string;
  repo: string;
  /** Account (subscription) id the run used. */
  account: string;
  usage: TokenUsage;
}
/** GET /api/stats/usage → every recorded run's usage, oldest first (deleted subscriptions' runs left out). The page adds them up. */
export interface UsageStatsResponse {
  records: UsageRecord[];
}

// ── Cloud sync ──────────────────────────────────────────────────────────────
/**
 * Settings sync between your machines through your own Firebase project. The server does all the
 * Firebase traffic; the page only talks to these local endpoints:
 * GET  /api/cloud/status → CloudStatus (also sent as `cloud.status` to `cloud` subscribers)
 * PUT  /api/cloud/config (CloudConfigRequest) → CloudStatus
 * POST /api/cloud/sign-in (CloudSignInRequest) → CloudStatus
 * POST /api/cloud/sign-out → CloudStatus
 * POST /api/cloud/choice (CloudChoiceRequest) → CloudStatus
 * POST /api/cloud/sync → CloudStatus (sync now)
 * POST /api/cloud/take-over → CloudStatus (make this machine the active one; 409 when another took it first)
 */
export type CloudSyncState = "signed-out" | "connecting" | "needs-choice" | "syncing" | "synced" | "offline" | "error";

export interface CloudMachine {
  id: string;
  name: string;
  platform: string;
  lastSeenAt: string | null;
  current: boolean;
  /** Holds the "active machine" lease (only one machine at a time). */
  active?: boolean;
  /** Tasks running on it (shown repos only), as it last wrote. */
  runningTasks?: number;
}

/** The machine that holds the lease (`users/{uid}/presence/active`). */
export interface CloudActiveMachine {
  machineId: string;
  /** e.g. "Largs-MacBook-Pro (Mac)". */
  name: string;
  /** "Mac" / "PC" / "computer". */
  kind: string;
  platform: string;
  /** When it became active (the server's clock), null until known. */
  since: string | null;
  /** Tasks running there, from its machine document. */
  runningTasks: number;
}

/**
 * One active machine at a time. Only while signed in; signed out this is absent and nothing is ever
 * locked. Locked: the server refuses changes (423) and starts nothing new; running tasks finish.
 */
export interface CloudLock {
  locked: boolean;
  /** Who is active (null = unknown yet, e.g. offline since before the first read). */
  active: CloudActiveMachine | null;
  /** Tasks still running here (hidden repos left out). */
  running: { id: string; title: string }[];
  /** Take over here was clicked while Firebase was unreachable: applied once it's back. */
  takeOverPending: boolean;
  /** Locked and Firebase can't be reached right now (a pending take over waits for it). */
  offline?: boolean;
  /**
   * Active here, but this data folder's queue is missing changes another machine made (its cloud drive hasn't
   * delivered them yet): nothing starts and changes are refused until it catches up or "Use this copy anyway".
   */
  catchingUp?: { machineId: string; name: string; kind: string } | null;
}

export interface CloudStatus {
  state: CloudSyncState;
  /** Signed-in Firebase user's email. */
  email: string | null;
  machineId: string;
  /** "Mac" / "PC". */
  machineName: string;
  lastSyncedAt: string | null;
  error: string | null;
  /** The Firebase web config in use (from Settings or the env), null = not set up yet. */
  config: { apiKey: string; authDomain: string; projectId: string; appId: string } | null;
  /** The config comes from SLAVES_FIREBASE_* env vars (the fields are read-only then). */
  configFromEnv: boolean;
  /** Machines seen syncing with this Firebase user. */
  machines: CloudMachine[];
  /** Shown (not hidden) repos that need their path set on this machine, first one first. */
  pathMissing: { count: number; firstRepoId: string | null };
  /** Bumped each time changes from the cloud were applied here, so open pages reload. */
  revision: number;
  /** One active machine at a time (absent while signed out). */
  lock?: CloudLock;
}
