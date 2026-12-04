# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

**My AI Slaves**: a local web app, also packaged as an Electron desktop app for
**macOS and Windows**, that queues AI coding tasks and runs them through the
Claude Code CLI and the Cursor Agent CLI, falling back across several logged-in subscriptions when one
hits a usage limit. Each task runs **directly in the repo, exactly as it's checked out**: the app never
creates, switches, resets, commits or deletes branches, and never makes worktrees. The repo prompts tell
the agent how to handle changes (branching, commits, MRs). You review what changed, then mark the task
finished or discard it.

## Commands

```bash
npm install            # also fixes node-pty's spawn-helper permission (postinstall)
npm run dev            # server + Vite (middleware mode) at http://localhost:3005
npm run build          # build the web app (packages/web/dist)
npm start              # production mode, serves the built web app
npm test               # Vitest (server, desktop, web): fake CLIs + real temp git repos; web tests the pure parts only
npm run typecheck      # tsc in every package (TypeScript 7)
npm run lint           # Biome lint (biome.json; formatter off), warnings fail too
npx vitest run test/<file>.test.ts   # one test file (run inside packages/server, packages/desktop or packages/web)
npm run desktop        # build web, stage packages/desktop/app, open it in Electron
npm run desktop:dist   # same, then electron-builder → packages/desktop/release (this Mac's CPU only)
npm run data:init | data:demo-activity | prompt:preview   # server scripts (src/scripts/)
npm run landing        # marketing site (packages/landing) at http://localhost:5175; landing:build → packages/landing/dist
npm run landing:shots  # real app screenshots from demo data → packages/landing/public/shots (needs Chrome)
npm run landing:cards  # marketing infographics (PNG, light + dark) → packages/landing/public/cards
```

There is no watch mode for the server: restart `npm run dev` after server changes. Web changes hot-reload.
Node 22 (`.nvmrc`). The dev server's Vite HMR uses port `SLAVES_PORT + 1`.

## Layout

```
packages/shared   zod schemas for every .data file and every REST request body (schemas/requests.ts: the server
                  validates with them, the web app uses their inferred types) + REST/WS contract types (api.ts, ws.ts, stream.ts)
packages/server   Fastify 5 + @fastify/websocket + node-pty (Node 22, run with tsx)
  src/storage     JsonStore (atomic writes, per-file queue, corrupt-file backup), ActivityLog (append-only JSON Lines, 5 MB rotation, index file),
                  AttachmentStore. The only code that touches .data/.
  src/providers   ProviderAdapter per CLI: claude-code/, cursor-agent/ (args, stream parser, limit detection)
  src/services    PromptAssembler, AccountRouter (pure) + AccountService, RepoService,
                  QueueService (scheduler, runs, fallback, replies, review actions; what a run
                  sends is the pure planRun in run-plan.ts), RepoActions (graph
                  toolbar: undo/redo/pull/branch), ScriptService
                  (runs a repo's package.json scripts from the Repos page, locally or over ssh; stopped on quit;
                  script-ports.ts reads the TCP ports a run's process tree listens on: ps + lsof, netstat + PowerShell
                  on Windows, done over ssh for remote runs, only when the Running Scripts page asks),
                  GithubIssueWatcher (github-issues.ts: new GitHub issues → queued tasks, via the gh CLI),
                  cloud/ (settings sync through Firebase: cloud-sync.ts = CloudSync, docs.ts = the pure doc mapping /
                  hashes / per-machine maps, cloud-store.ts = the CloudStore boundary, firebase-store.ts = the real one on
                  @firebase/app + auth + firestore; tests use test/fixtures/memory-cloud.ts), settings.ts (saveSettings)
  src/login       LoginService: drives `claude auth login` / `agent login` in a hidden pty
  src/remote        machine.ts (run git/CLIs locally or over ssh), hosts.ts (~/.ssh/config aliases)
  src/http, src/ws, src/security (Host / Origin / Sec-Fetch-Site guard; no token)
  src/scripts       data-init, demo-activity, prompt-preview, run-task
packages/web      React 19 + Vite 8 + Tailwind 4, hand-written shadcn-style components (radix-ui)
                  components/cloud-sync.tsx: the Account page's Cloud sync card (+ first-sync choice dialog), the sidebar's
                  sync state and the "repos need their path" alert at the top of every page
                  pages: queue, history, repos, prompts, settings, account (Cloud sync),
                  stats (token usage per account + overall), scripts (Running Scripts: every repo script running now,
                  its ports as localhost links, its output, Stop; refetched on the `scripts` WS topic's `scripts.changed`,
                  ports re-read every 5 s only while the page is open in the active window; the sidebar shows the count)
                  components/git-graph/ (layout.ts, view-state.ts, columns.ts + date-groups.ts (GitKraken's "today / yesterday /
                  last week…" row dividers) are pure; header (resizable columns), rows, toolbar, sidebar, files,
                  details, menu, rebase dialog) and pages/queue/ (list, composer, task detail) are split by part.
                  Queue and History have a search box (shared `matchesSearch`: every word in title, message, repo id/name,
                  account, branch, status or id). The queue filters in the browser (drag-reorder is off while searching or filtering) and also has status chips under the search
                  (All / Running / Pending / Review / Interrupted / Draft with counts, `lib/queue-order.ts` `filterByStatus`, not remembered);
                  History is paged, so it searches on the server (`GET /api/history?q=`).
                  The queue list is grouped: running tasks at the very top, then pending, then needs-review, then the rest, each group in queue order (`lib/queue-order.ts` `byStatusGroup`, view only:
                  the stored order and what runs next are unchanged).
                  A queue row's Edit (pencil; pending / running / interrupted / needs-review, no replies yet) takes a message sent
                  too soon back to the composer: QueueService.editAsDraft stops a running one, logs the task as discarded and puts a
                  draft with the same message, repos, prompts, files and picks in its place, opened in the composer.
                  Each prompt in the live output has a timer (`user` event `at` → `run-end` event; History rebuilds both from
                  the activity log), and the row under the output says what the run is doing (`lib/working-reason.ts`: starting the
                  CLI, thinking about a tool's result, retrying the API, compacting, waiting on N background tasks by name,
                  "the agent is done; waiting for the CLI to exit"; from the Claude parser's `background` / `compacting` /
                  `turn-end` events, read off the CLI's `task_*` / `background_tasks_changed` / `status` / `result` lines),
                  the prompt's elapsed time and when the CLI last wrote
                  anything (`task.pulse`, at most every 5 s from the run's raw lines; warning colour after 2 min of silence).
                  A History task has the queue's Live / Diff / History tabs, read-only: its Live output is rebuilt by
                  the server from the task's activity log, and its diff uses the checkout recorded on its first run.
                  Its reply box puts the task back on the queue (QueueService.replyFromHistory, rebuilt from the
                  activity log) and resumes the session logged when it ended (`data.session` on finished / cancelled /
                  marked-finished / discarded); with none recorded, the reply runs as the task's message in a new session. Its "Back to queue" button
                  (QueueService.restore) puts the same task back with the status it had before it ended (statusBeforeEnd:
                  needs-review / interrupted, pending only if it never ran), so it doesn't run again
packages/desktop  Electron 45 shell (main.ts, preload.ts): picks the data folder (remembered in
                  <userData>/desktop.json), forks the bundled server on Electron's Node
                  (ELECTRON_RUN_AS_NODE, SLAVES_DATA_DIR/SLAVES_PORT/SLAVES_WEB_DIR), loads the same UI,
                  pulls the login shell's PATH on macOS (shell-env.ts), and src/updater/ (in-app updates
                  from GitHub Releases: installed only when the installer's `.sig` verifies against the Ed25519 key pinned in
                  updater/signature.ts (release.yml's `sign` job, secret UPDATE_SIGNING_KEY, scripts/sign-update.mjs), then sha256-verified; no token unless GitHub rate-limits, then GH_TOKEN/GITHUB_TOKEN
                  or `gh auth token`;
                  downloads are picked for the Mac's real chip, and an Intel build running under Rosetta
                  offers to replace itself with the Apple Silicon one).
                  scripts/build.mjs stages app/ (esbuild + node-pty prebuilds); electron-builder.config.cjs
                  packages it unsigned (macOS ad-hoc signed in scripts/after-pack.cjs, asar off).
packages/landing  the marketing site: static Vite + React page (no Tailwind; styles.css on the app's tokens.css), base "./"
                  so dist/ can be hosted anywhere. src/components/queue-sim.tsx is the hero's live fallback simulation;
                  src/cards.tsx renders the exportable infographics at #cards/<name>. scripts/shots.mjs seeds a scratch
                  data folder + demo git repos in /tmp (never .data), runs a second server on 3115 with scripts/demo-cli.mjs
                  standing in for claude/agent (no AI is called), queues real tasks through the API and screenshots
                  every page with headless Chrome (scripts/chrome.mjs, DevTools protocol, no extra dependency).
scripts/install-mac.sh  the README's `curl … | bash` macOS installer (served as the latest release's `install-mac.sh` asset,
                  uploaded by release.yml from the released commit, never from main): latest release's DMG for this chip, sha256-checked,
                  into /Applications. curl adds no quarantine flag, so the unnotarized app never gets Gatekeeper's
                  "Not Opened" dialog (a browser download does). Keep it in step with the DMG names in electron-builder.config.cjs.
.github/workflows checks.yml (audit, typecheck, lint on Linux; tests on macOS and Windows,
                  Windows not yet blocking; Linux tests skipped, not supported yet) runs on pull requests and other branches, and from release.yml:
                  every push to main (except *.md / .github/** only) runs checks.yml, builds arm64 + x64 DMGs and a Windows NSIS .exe, commits
                  `chore: bump version to vX.Y.Z` and publishes a GitHub Release.
docs/history/DESIGN.md  original architecture proposal (history: its worktree/branch parts are gone)
design.md         locked visual design system (Hallmark, Coral theme): read before UI changes
```

## Data (`.data/`, gitignored, never commit it)

Plain pretty-printed JSON: `settings.json`, `accounts.json`, `repos.json`, `queue.json`,
`prompts.json` (saved prompt library), `github-issues.json` (per repo: issue numbers already queued + the last
issue list's ETag), `usage-limits.json` (per account: the 5-hour session and weekly usage from the
`rate_limit_event` `unifiedWindows` every Claude run streams, shown as bars on Settings → Subscriptions; no login is
read for it; written only once a run reports it, never synced), `knowledge/<repo>.json` (the repo's prompts; repos also carry
a display name and `labels` for filtering, renaming never touches the folder), `activity/NNNN_activity.jsonl` (JSON Lines, only ever appended to, 5 MB rotation;
older `NNNN_activity.json` files are still read) + `activity/activity-index.json` (summaries + usage cache, so startup
doesn't parse every file; rebuilt when it doesn't match), `attachments/<id>/`,
`cli-config/<account>/` (CLI logins: never read, log or serve; Claude's own lock folders there, `.oauth_refresh.lock` / `.storage-write.lock` / `<account>.lock`, get stuck on a cloud drive and make every run a 401: one older than a minute is moved to `cli-config/.stale-locks/` before each local Claude run and auth check, and a 401 run clears them and retries once, `providers/claude-code/stale-locks.ts`), `cloud.json` (cloud sync: this install's
`machineId` + name, the Firebase config, the last agreed hash per synced document, unpushed edits, the repos
that `needsPath` here and the `blockedAccounts`; only written once you use sync) and
`cloud-session.json` (Firebase Auth's saved login / refresh token: treat like `cli-config/`, never read into
logs or responses). It can contain the user's API tokens.
**One folder, a Mac and a PC** (`storage/platform-layout.ts`, `shared/schemas/platform.ts`): a data folder on a synced
drive can be opened on both. The platform that used it first (`platforms.json` `root`, written when a new folder is created and
never moved after; for an older folder that has none, written when a second platform opens it, worked out from the
first local account's `configDir` separator (`cli-config\x` = a PC), else `cloud.json`'s "Mac"/"PC", else the repo paths' shape) keeps the files above exactly as they are.
Another platform keeps its own part in `.data/<platform>/` (`windows/`, `mac/`, `linux/`): `repos.json` (its repo
paths), `accounts.json` (its subscriptions' status), `settings.json` (its CLI commands), `cloud.json`,
`cloud-session.json` and `cli-config/<account>/` (its own logins and cloud sync id). `stores.repos` / `accounts` /
`settings` show those merged in and write them back there (`PlatformView`), so services never see the split; a
task's `runningOn` keeps one platform from marking the other's running tasks interrupted. An existing folder only one platform
ever opened gets no new file. Everything else (queue, history, activity, prompts, the repo and account lists) is shared;
with cloud sync signed in, only the active machine runs tasks.
What a newer build on the other computer wrote and this one can't read is **kept, never stripped**
(`storage/carry.ts`, used by every `JsonStore`): unknown fields, an unknown enum value (in an optional field or a
record entry: the default is used here and the raw value written back while this build leaves it alone) and a list
item holding one in a required field (hidden here, put back in place on every write). Only a failure that isn't an
unknown option counts as a bad hand edit (backed up). A field a schema's own migration removes on purpose is listed
in `retiredKeys` (knowledge files' `basePrompt`).
A queue change written by the other computer (`stores.watchQueue`: one `fs.watch` on the data folder, plus a re-read
whenever a window becomes the active one, `WsHub.onWindowFocus`, and a few times over the two minutes after this
machine is locked or takes over, `stores.recheckQueue`, since the cloud drive can bring the other computer's last
change late) is pushed to the page (`onQueueChangedElsewhere` → `queue.publish`); it starts nothing.
Use `SLAVES_DATA_DIR=<dir>` to point the server or scripts at a scratch folder when testing, and
`SLAVES_PORT=<port>` (default 3005) to run that test copy next to the user's running app. Never stop
a process on 3005 without checking it isn't the user's own app (no `SLAVES_DATA_DIR` = theirs; the
desktop app also uses 3005 and refuses to start if it's taken).

## Rules that must hold

- **Prompts:** the only text sent to a CLI is global base prompt → the repo prompts ticked for that task
  (main repo first, then each other repo of a cross-repo task; each repo has a list in `knowledge/<repo>.json`, in list order; `default` ones come pre-ticked, and a
  task queued without `repoPromptIds` gets the defaults) → saved prompts bound to that message (from the
  Prompts library, `.data/prompts.json`, in library order) → task message, joined by a blank line, empty
  layers skipped. The only app-written text is two visible path lists: "Other repositories:" (a
  cross-repo task's other repos, after the message) and "Attached files:" (when files are attached: the ticked/bound prompts' saved screenshots
  first, in prompt order, then the message's). Never add hidden system/role/wrapper text anywhere. Replies resume
  the session and send only the reply (+ its attachments).
- **Every started run is logged** in activity with its full assembled prompt.
- **No AI attribution** in commits or PRs: Claude runs with `attribution: false`, Cursor's cli-config sets
  `attributeCommitsToAgent/attributePRsToAgent: false`. The agent's commits use the repo's committer
  (picked from the committers saved on the Settings page, else the default committer, else git config;
  passed as GIT_* env).
- **No branches, no worktrees, ever.** The app does **not** create `ai/…` (or any) branches, check out,
  reset, commit, stash, push or delete anything in a repo: not in the main repo, not in a cross-repo
  task's other repos. Runs happen in the checkout as it is (no clean-tree requirement); the repo prompts
  decide how changes are handled. The only git the app runs on a task is read-only (where the checkout
  is, and the diff since the task started), plus the one-time legacy worktree migration. Claude runs with
  `--disallowedTools EnterWorktree ExitWorktree "Bash(git worktree *)" "Agent(isolation:worktree)"` (plus `ScheduleWakeup CronCreate`:
  a `/loop` timer keeps a finished headless run alive and silent until it fires), and Cursor never
  gets `-w` and its cli-config denies `Shell(git:worktree*)` (local accounts). So "no worktrees" needs no prompt text.
  The one exception is the Repos commit graph (`src/services/repo-actions.ts`): the toolbar's Undo, Redo,
  Pull, Push (the checked-out branch, to its upstream), Branch, Stash (every change, untracked too) and Pop (stash@{0}), and the WIP panel's Stage / Unstage file (or all) and Commit (summary + description,
  amend, skip hooks; uses the repo's committer), and the right-click menu on a branch or commit
  (GitKraken's: pull/push/set upstream, merge, rebase, interactive rebase, checkout, create branch,
  cherry-pick (merge is always `--no-ff`: a merge commit, never a fast-forward), reset soft/mixed/hard, revert, rename/delete branch, tags; a conflicting rebase/
  cherry-pick/revert is aborted; a merge that stops on conflicts is left in progress and the WIP panel
  becomes GitKraken's "Merge conflicts detected" panel: conflicted files (Mark Resolved = stage), resolved
  files, Commit and Merge / Abort Merge; a merge that fails for another reason shows a red "Merge Failed" alert), a double click on a local or remote branch (label or sidebar row: checks it out; a remote branch whose local branch is behind it fast-forwards that local branch, like a pull,
  and an alert says why when it can't: a merge in progress, changes that would be overwritten; one whose same-named local branch is ahead or diverged gets GitKraken's "A local 'x' already exists" bar above the graph: Create Branch Here (a new tracking branch) / Reset Local to Here (`checkout -B`) / Cancel), and the sidebar's Stashes group (right-click: apply, pop, delete,
  edit message, hide; each stash is also drawn in the graph above the commit it was made on, dotted down to it; clicking it in the sidebar or the graph selects it and previews its diff, GitKraken-style, untracked files of a `stash -u` included) change the repo **only when you click them**, and are refused while a
  task runs there. Every one of them ends with an alert in the top-right corner (`git-graph/toasts.tsx`, titles from
  `outcomeLabel`): green when it worked (gone after 4 s), red with git's message when it failed (stays until closed). Its Hide / Solo / Pin to Left (and a stash's Hide) only change the view (localStorage); its "Create
  worktree" and "Explain Branch Changes" items are left out on purpose.
  Undo/Redo read HEAD's reflog (their own commands are tagged `my-ai-slaves` via GIT_REFLOG_ACTION).
  The toolbar's GitHub button (shown when origin is on GitHub, from the pulls response's `slug`) opens the repo on GitHub.
  The sidebar's Pull Requests group (`GET /api/repos/:id/pulls`, `GithubIssueWatcher.pullRequests`) lists the
  repo's open GitHub PRs through the `gh` CLI's own login, read-only, when the graph opens or is refreshed (never
  polled); clicking one selects its branch (local, else origin's), or opens it on GitHub when that isn't fetched.
  The open graph refreshes on its own when the repo changes outside the app (git in a terminal, an editor, a task's
  agent): while it's open the server watches the repo's git folder only (`services/repo-watch.ts` RepoWatcher: HEAD,
  index, packed-refs, `refs/**`, never the working tree; one watch per repo, debounced, none while no graph is open;
  the `repo-git` WS topic → `repo.changed`), and the page reads it again when its window comes back to the front
  (edited files, SSH repos, which aren't watched).
- **Model and effort per task:** the composer's Model and Effort pickers (beside the account picker) are stored on
  the task (`model`, `effort`) and sent to Claude Code as `--model` / `--effort` on every run of it (replies too);
  no pick = the Settings model and the CLI's own effort. Cursor ignores both and keeps its Settings model.
- **Mode per task:** the composer's Mode picker (Ask / Plan / Auto, default Auto, not remembered) is stored on the
  task (`mode`) and applies to every run of it: Ask = read-only (`RunInput.readOnly`: Claude `--permission-mode plan` + `--disallowedTools Edit Write NotebookEdit`, Cursor `--mode ask`, never `--force`), Plan =
  `RunInput.plan` (Claude `--permission-mode plan`, Cursor `--mode plan`), Auto = the provider's Settings permission mode.
  The reply box has the same Mode picker (starts on Auto for a Plan task, else the task's mode); the picked mode
  becomes the task's `mode` from that reply on, so an approved plan is carried out in Auto.
- **No repository (Ask only):** the composer's repo picker has "No repository" (`NO_REPO` = `"_none"` as the task's
  `repo`, never a valid repo slug). Such a task needs a picked subscription (`accountOverride`, local accounts only:
  there is no chain), is always `mode: "ask"` (replies too), runs in an empty scratch folder (`noRepo()` in
  queue-service.ts: `<tmp>/my-ai-slaves-ask`, `SLAVES_ASK_DIR` overrides it), gets no repo prompts, no other repos and
  no git (no checkout recorded, no diff). Its prompt is the global base prompt → bound saved prompts → message.
- **Repo skills and commands** (`services/repo-skills.ts`, `GET /api/repos/:id/skills`, web
  `components/skill-picker.tsx`, `pages/queue/message-input.tsx`): typing `/` in the composer's or reply box's message
  (or its Skills button, which types it) opens a menu of the main repo's own
  `.claude/skills/<dir>/SKILL.md` (`/<frontmatter name, else dir>`) and `.claude/commands/**/*.md` (`/a:b`), read-only,
  locally or over SSH (a skill hides a command of the same name; `user-invocable: false` ones are left out),
  plus everything **you installed for yourself** in `~/.claude` of the computer that runs the task: personal skills
  (`skills/`, linked folders too), personal commands (`commands/<name>.md`) and, locally, your plugins' skills and commands
  (`/<plugin>:<name>`: user-scope plugins in `plugins/installed_plugins.json` not turned off in `settings.json`; hooks-only
  plugins are left out). They're marked "personal" (or "plugin x"), the repo's own wins a name clash. A local account's own
  `CLAUDE_CONFIG_DIR` hides `~/.claude` from Claude, so every local Claude run gets one more `--add-dir`:
  `<tmp>/my-ai-slaves-personal-skills/<id>/.claude/skills/<dir>`, links (junctions on Windows) to your skill folders plus a
  copied skill folder per personal command (Claude loads skills, not commands, from an `--add-dir`), and a `--plugin-dir` per
  such plugin the account hasn't installed itself (`services/personal-skills.ts`; only links and its own command folders are
  ever deleted; `SLAVES_CLAUDE_HOME` overrides `~/.claude`, the tests point it at an empty one). Remote accounts use the server's `~/.claude`.
  Project tools like Spec Kit (`specify init`) install their skills into the repo's `.claude/skills/`, so they show as the repo's own. The menu filters as you type
  (`matchSkills`), arrows / Enter / Tab / Esc work in it, and picking one only completes `/<name> ` where it was typed: Claude Code expands a `/<name>` found anywhere in a `-p`
  prompt, so **no text is added** and the prompt order above is unchanged. The names the message really contains
  (`skillRefs`) are stored on the task / reply (`skills`, optional) and logged on `queued` / `reply` / `started`; the
  indicator is the `/<name>` highlighted in the box (a layer under the transparent textarea, `skillSegments`), a mark on the queue row, "skill: /name" in the "received" line and the
  live output's "you said" bubble, and Claude's `Skill` tool call is highlighted there. Cursor ignores them.
- **Cross-repo tasks:** a task can have several repos (`extraRepos`, same machine as the main `repo`). The composer's
  repo picker is single select (picking one drops any other repos a draft carried), so only the API makes new ones.
  The CLI runs in the main repo and gets the others via `--add-dir` + the "Other repositories:" list.
  Their ticked repo prompts (sent after the main repo's) say how to handle changes in them. A repo is in
  at most one running task at a time.
- **Base prompts reach the CLI:** tests assert the exact text the (fake) CLIs receive; each task view shows
  "… received: ✓ global base prompt ✓ repo: <ticked prompts>" from the run's recorded prompt.
- **Security:** bind 127.0.0.1 only; spawn with argument arrays, never a shell string; every child process (CLI runs, git
  and its hooks, gh, repo scripts) gets `childEnv()` (`src/security/child-env.ts`): no `ANTHROPIC_API_KEY` /
  `CURSOR_API_KEY` etc., and none of the app's own `NODE_ENV` / `ELECTRON_RUN_AS_NODE` / `SLAVES_*` / `npm_*`. The built page gets a strict
  Content-Security-Policy (`src/security/csp.ts`: everything `'self'`, no inline scripts, so keep
  index.html's early theme code in `public/theme-init.js`). The browser never contacts a third party:
  commit-graph avatars are off by default (Settings → General) and, when on, fetched by the server
  (`/api/avatars/:hash`, `services/avatar-proxy.ts`: the author's GitHub profile picture (straight from a noreply address,
  else via `gh api search/commits` by email) → Gravatar → none; with no picture, or avatars off, the graph shows
  the author's initials: first name + surname letter, `git-graph/initials.ts`). The commit panel lists `Co-authored-by:` trailers as Co-authors.
- **Hidden repos and subscriptions (Settings → Security, a collapsed accordion below Desktop app):** `hidden` on a
  repo (`repos.json`) or account (`accounts.json`). The server leaves hidden ones out of every response
  (`services/visibility.ts`: repo and account lists, chains, tasks, history, usage, notifications); only
  `GET/PUT /api/visibility` lists them. Every `/api/repos/:id/*` and `/api/tasks/:id/*` route answers 404 for a hidden
  repo, and every `/api/accounts/:id*` and `/api/logins/:id*` route for a hidden subscription (a taken name is refused
  in the same words whether its account is shown or hidden) (one `preHandler` hook in routes.ts; the WS hub refuses its `task` / `task-raw` / `repo-scripts` subscriptions, and
  hiding one closes those already open: `WsHub.recheckVisibility` after `PUT /api/visibility` or a synced change sends
  `task.closed` / `scripts.closed` and nothing more of theirs), and
  a task's activity names a hidden subscription nowhere (`shownActivity`). A hidden subscription stays logged in and is skipped by every chain; a hidden repo's queued tasks wait until it is shown again. Chain and order edits keep hidden ones in
  place. New lists or endpoints that name a repo or account must filter the same way.
- **GitHub issues → tasks** (`services/github-issues.ts`): only through the `gh` CLI's own login (no token is
  stored or read), only while the app is open and Settings → General "Allow issue polling" is on: every `githubIssuePollMinutes` (Settings, default 2),
  with ETags (an unchanged list is a 304). Each repo picks a mode on the Repos page (Off / Opened by me / Assigned to
  me / With label / Any open issue); turning it on sets `since`, and issues opened before it are never polled in.
  Its "Check for issues" button (`POST /api/repos/:id/github-issues/check`, `GithubIssueWatcher.checkNow`) asks right
  away, polling setting or not, and queues every open matching issue (Off = any), queued before or not (only one already on the queue is skipped), one task each,
  oldest first, `since` ignored, without touching the polling ETag.
  The task message is the repo's template (`{number} {title} {body} {url}` filled in), visible and editable by
  you, so it is the task message, not hidden text. Issue tasks always run on Opus (`model: "opus"`, `ISSUE_TASK_MODEL`). `closeOnFinish` comments on and closes the issue only when you
  click Mark finished. Hidden repos are skipped.
- **Cloud sync** (`services/cloud/`, Account → Cloud sync, docs/cloud-sync.md, `firestore.rules`): Firebase Auth
  (email + password; `CloudCredentials` leaves room for Google later) + Firestore only (free Spark plan: no
  Functions, no Storage). **The browser never talks to Firebase**: the server runs the SDK and the page only calls
  `/api/cloud/*` + the `cloud` WS topic; the password is passed to Firebase once, never stored or logged. The
  Firebase config comes from Settings (`cloud.json`) or `SLAVES_FIREBASE_*` env vars, never committed. Layout:
  `users/{uid}/settings/{general,committers}`, `labels/colors`, `accounts/{id}`, `repos/{id}`, `repoPrompts/{repoId}`,
  `prompts/library`, `machines/{machineId}`; each doc has `updatedAt` / `updatedBy`, deletions are tombstones
  (`deleted: true`). Last write wins per document, except repo `paths` and the providers' `binaries`, which are
  maps keyed by `machineId` and written with merge (**never overwrite another machine's key**).
  **Logins never sync** (no cli-config, Keychain or token is read or uploaded; accounts carry metadata only, a pulled
  one is created locally like `AccountService.create` and shows logged out; a second local Cursor account is kept
  `blocked` (in `cloud.json`); a pulled deletion uses `AccountService.forget`, which never logs anything out). **Paths are per
  machine**: `repos.json` keeps this machine's `path`; a repo pulled without one `needsPath` (in `cloud.json`) and,
  while signed in, is `path-missing` (tasks wait, not pickable in the composer, the Repos page's overlay "Set the
  path on this Mac/PC" → `POST /api/repos/:id/path`); so is one whose path can't be one on this OS (a Mac's `/Users/…` on a PC),
  and a `cloud.json` made on the other kind of computer (a shared data folder) gets a new `machineId` here; a local folder that is gone is `unreachable`, as before sync.
  SSH repos keep one shared `path`.
  **Never synced**: Desktop app settings (`desktop.json`), queue, history, activity, attachments (files; prompts keep
  references and show "Screenshot not on this computer"), `cli-config/`, Data recoveries, `github-issues.json` and
  `githubIssues.since`, account status/limits/configDir. Pulled data goes through the zod schemas and the same
  service methods the UI uses (`saveSettings`, `AccountService.applySynced`, `RepoService.applySynced`,
  `PromptList.replaceAll`); a change to a repo in a running task waits until the run ends (`queue.onRunEnded`).
  Hidden repos/accounts sync as hidden and never appear in a cloud response. Only `JsonStore` writes `.data`
  (`stores.onSyncedChange` → debounced upload; a Firestore `onSnapshot` listener while signed in; no polling).
  The first sign-in with data on both sides asks cloud / upload / merge after `stores.backupForSync()`.
- **Cloud sync is optional** (`test/cloud-optional.test.ts`). With no Firebase config, or nobody signed in, the app is
  exactly the pre-sync one: **no Firebase code runs** (the SDK is loaded only by the `import()` in index.ts's
  `storeFactory`, when signing in or restoring a saved login; nothing imports `firebase-store.ts` or `@firebase/*`
  statically), no network traffic, no timer, no new repo state (`path-missing` exists only while signed in), no new
  prompt, dialog, alert or badge (only the signed-out Cloud sync card; the sidebar's sync state is hidden). **A data
  folder from before sync loads with no migration and no rewritten file**: new fields in existing files
  (`repos.json`, `accounts.json`, `settings.json`, `prompts.json`, `knowledge/*.json`) must be optional with **no
  zod default** (a default is written into every file on its next load), and sync state goes in sync's own files
  (`cloud.json`, `cloud-session.json`: `JsonStore` `optional`, never created on load, `remove()` deletes them).
  **Downgrades lose nothing**: the existing files keep the previous release's shape, so an older build that
  rewrites them drops nothing sync needs (`test/fixtures/pre-sync-schemas/` = v0.1.60's schemas; a synced folder
  must parse with them field for field), and an edit made while sync was off counts as newer than the cloud on the
  next sync. **Sign out** stops the listener, deletes `cloud-session.json`, keeps every local file and is the
  signed-out app at once. A bad / missing config, an expired login, Firebase down or offline never block startup,
  the queue or a run: the error shows only in the Cloud sync card (and the sidebar's sync state when signed in);
  retries back off (30 s doubling to 15 min) only while signed in and only while a window is the active one (the
  page's `window` WS message). A corrupt cloud file is backed up like any other and the app starts signed out.
  `/api/cloud/*` answers signed out with `state: "signed-out"` or a 4xx, never a 500; new response fields are
  optional and additive.
- **One active machine** (`services/cloud/cloud-sync.ts`, `http/lock-guard.ts`, web
  `components/active-machine-lock.tsx`): signed in on several machines, only the one holding the lease
  `users/{uid}/presence/active` is active. Signing in takes it; **Take over here** claims it in a Firestore
  transaction (`CloudStore.claimLease`, expecting the holder seen: of two clicks exactly one wins); `since` /
  `updatedAt` are `serverTimestamp()`. It is watched through the same listener (no heartbeat, no polling) and
  written only on sign-in, take over and when `runningTasks` changes (also on `machines/{machineId}`). The lock
  is **server-enforced**: every non-GET `/api/*` except `/api/cloud/*` and the prompt preview gets **423**
  (one `onRequest` hook, not per endpoint); **running tasks finish**; **nothing new starts** (the scheduler's
  `useMachineLock`: queued tasks, replies, fallbacks) and issue polling pauses; the locked machine keeps
  pulling but pushes nothing except edits made before it got locked. Offline keeps the last known state
  (`cloud.json` `activeMachine`; `prepare()` reads it before the queue starts) and a take over waits for
  Firebase. **Signed out never locks** (no lease read, no 423); signing out doesn't release the lease. The
  overlay sits over the mounted pages (unsaved form edits survive), names hidden repos' tasks nowhere, and
  the desktop app shows one silent notification when locked in the background (server → `notify` IPC).
- Cursor supports **one** account on this Mac (its login lives in the macOS Keychain under a fixed name).
- **Remote repos (SSH, like VS Code Remote Explorer):** a repo or account can have a `host` (an alias from
  `~/.ssh/config`). For those, git and the CLI run **on that server** via `ssh` (`src/remote/machine.ts`):
  every argument is `shq`-quoted, host names are validated, `~/.local/bin` is added to PATH, remote runs
  announce their PID so Cancel kills them on the server, and attachments are streamed to
  `~/.my-ai-slaves/attachments/` there. Remote accounts use the server's own login (one per CLI per host;
  deleting one never logs the server out) and only serve repos on the same host. Never run
  `cursor-agent status` on a server: old versions start a login instead. Repos are checked for
  reachability every minute; unreachable ones show disabled with an alert, and their tasks wait.
  A saved `host` is the alias of the computer that added it; another computer that knows the same server
  by another name maps it on Settings → SSH hosts (`services/ssh-hosts.ts`, `ssh-hosts.json` next to this
  computer's `cloud.json`, never synced; `machine.ts` `sshHostFor` swaps it in for every ssh command), so
  the repo and its account stay one entry on both computers.
  Tests use `test/fixtures/fake-ssh.mjs` (`SLAVES_SSH_BIN`), which runs the remote command locally.
- **macOS and Windows:** everything must work on both. Use `node:path` (`join`, `delimiter`), not
  hard-coded `/` or `:`; no POSIX-only shell tricks in npm scripts or spawns (use Node, as
  `scripts/postinstall.mjs` does); pass `windowsHide: true` to child processes; remember Windows has no
  SIGTERM to catch (the desktop app sends a `shutdown` IPC message instead). Windows won't start a
  process in a missing folder (node-pty: "error code: 267"), so never assume a folder under `.data`
  exists on this computer: a data folder first used on the other OS keeps this one's logins in
  `.data/<platform>/cli-config/`, created on first use. Get an account's context only through
  `AccountService.context()` (async; it creates the config folder). Remote/SSH and node-pty logins are
  the macOS-tested paths; check Windows behaviour when touching them.
- **Narrow windows:** every page must work from 320px wide (design.md, "Narrow windows"). Below `lg`
  (1024px) the sidebar is a drawer behind the top bar's menu button, two-pane pages (Queue, History)
  show one pane at a time with a `BackBar`, and the commit graph swaps its panes with tabs. Use the
  `max-lg:` / `lg:` variants for this; a row of actions wraps as a group and its labels never wrap.
- **Performance:** the app must cost nothing while idle and next to nothing in the background. No
  looping animation unless a task is running, and those stop while the window isn't the active one
  (`lib/window-active.ts`, `.window-inactive` in `index.css`: mark such a spinner `pause-when-inactive`;
  a spinner waiting on something you started, like the login dialog's, keeps spinning); live output is applied 10×/s in the active
  window and 1×/s otherwise; raw CLI lines are only sent to an open "Raw output" view (`task-raw` topic);
  long lists draw lazily (diff files, activity log, live rows). When the desktop app feels slow, check the
  build before the code: `file "/Applications/My AI Slaves.app/Contents/MacOS/My AI Slaves"` must say
  `arm64` on an Apple Silicon Mac (an `x86_64` build runs through Rosetta, 20 to 100 times slower). Then
  measure in the real Electron app (a copy on scratch data with `SLAVES_DATA_DIR`, `SLAVES_PORT`,
  `--user-data-dir` and `--remote-debugging-port`) instead of guessing.
- Verify CLI flags against the official docs before using them; don't guess.

## Commits

- Work on `main` directly. Never create worktrees or feature branches. `git pull` main before starting.
- **Commit every finished request right away and push it to `main`**, one commit per request.
  Pushing code to main triggers a desktop release (see `.github/workflows/release.yml`; its actions are
  pinned by commit SHA, keep it that way), and CI then
  pushes its own `chore: bump version` commit, so pull before the next commit.
- **Don't wait for CI after pushing.** Once the push lands, the request is done: don't watch, poll or
  wait on GitHub Actions (checks, build, `sign`, release jobs). They take a long time; the local
  `npm test` + `npm run typecheck` before the push is the check. Only look at a run when asked to.
- **Author / committer is always `Ralph Largo <devlargs@gmail.com>`** (set in this repo's local git
  config; check with `git config user.email` before committing, never commit as anyone else).
- **No signature**: no `Co-Authored-By`, no "Generated with Claude Code", no emoji footer.
- **Always [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):**

  ```
  <type>[optional scope][!]: <description>

  [optional body]

  [optional footer(s)]
  ```

  - `type`: `feat` (new feature → MINOR), `fix` (bug fix → PATCH), or `docs`, `style`, `refactor`,
    `perf`, `test`, `build`, `ci`, `chore`, `revert`.
  - `scope` (optional) is a noun in parentheses for the area touched, e.g. `feat(queue):`,
    `fix(login):`, `refactor(server):`, `docs(claude-md):`.
  - `description`: imperative, lowercase start, no trailing period, right after `: `.
  - Body (optional): one blank line after the description; explain what and why.
  - Breaking changes: `!` before the colon (`feat(api)!: ...`) and/or a `BREAKING CHANGE: <what>`
    footer. Footers otherwise follow git-trailer format (`Refs: #123`), but never signature trailers.

## Working with the user
- The user prefers getting things done in one go and refining after.
- UI changes follow `design.md` (modern-minimal, Coral theme, Geist). Reuse `PageHeader`, the
  `Button` variants (`signal` = the one coral main action per view) and the tokens in `tokens.css`.
- `../ai-worker` is the user's earlier app; when unsure how a flow should feel, check how it does it.
