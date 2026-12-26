# CLAUDE.md

Guidance for Claude Code when working in this repository: how to work here. **What the app does lives in
`openspec/specs/`** (one folder per capability); this file never describes features.

## What this is

**My AI Slaves**: a local web app, also packaged as an Electron desktop app for **macOS and Windows**, that
queues AI coding tasks and runs them through the Claude Code CLI, the Cursor Agent CLI and the Antigravity CLI
(`agy`, Gemini / Google AI Pro), falling back across
several logged-in subscriptions. Start with `openspec/specs/task-queue` and `task-run`; `openspec list --specs`
lists every capability.

## OpenSpec workflow

- **`openspec/specs/` is the source of truth** for behaviour. Before changing an area, read its capability spec
  (`openspec/specs/<capability>/spec.md`); the code must keep every requirement there true.
- **Every new or changed behaviour is an OpenSpec change**: propose it (`/openspec-propose` or
  `openspec new change <name>`, delta specs under `openspec/changes/<name>/specs/`), implement it, then archive it
  (`openspec archive <name>`, which merges the deltas into `openspec/specs/`) **before** the commit. The code, the
  archived change and the updated specs go in that request's one commit.
- **A bug fix that changes no requirement** commits code only (no change needed). Open bug-fix changes
  (`openspec/changes/fix-*`, `skip_specs: true`) are tracked fixes not done yet.
- A rule lives in one capability; other specs refer to it by name. Specs describe behaviour, not implementation
  (name a file, flag, endpoint or status code only when it is the contract). `openspec/config.yaml` holds the
  context every artifact gets.
- Check with `openspec validate --all --strict` before committing a spec change.
- A push that changes only `openspec/**` or `*.md` starts no release.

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
openspec list --specs | openspec validate --all --strict   # specs
```

There is no watch mode for the server: restart `npm run dev` after server changes. Web changes hot-reload.
Node 22 (`.nvmrc`). The dev server's Vite HMR uses port `SLAVES_PORT + 1`.

## Layout

```
packages/shared   zod schemas for every .data file and every REST request body (schemas/requests.ts: the server
                  validates with them, the web app uses their inferred types) + REST/WS contract types (api.ts, ws.ts, stream.ts)
packages/server   Fastify 5 + @fastify/websocket + node-pty (Node 22, run with tsx)
  src/storage     JsonStore, ActivityLog, AttachmentStore, platform layout, carry (unknown fields kept). The only code that touches .data/.
  src/providers   one ProviderAdapter per CLI: claude-code/, cursor-agent/, antigravity/ (args, stream parser, limit detection)
  src/services    QueueService (scheduler, runs, fallback, replies, review; what a run sends is the pure planRun in
                  run-plan.ts), PromptAssembler, AccountRouter (pure) + AccountService, RepoService, RepoActions (commit
                  graph actions), RepoWatcher, ScriptService + script-ports.ts, TerminalService, GithubIssueWatcher, repo-skills.ts +
                  personal-skills.ts, visibility.ts, avatar-proxy.ts, ssh-hosts.ts, settings.ts,
                  cloud/ (cloud-sync.ts, docs.ts = pure doc mapping, cloud-store.ts = boundary, firebase-store.ts = the real one)
  src/login       LoginService (CLI logins in a hidden pty)
  src/remote      machine.ts (run git/CLIs locally or over ssh), hosts.ts (~/.ssh/config aliases)
  src/http        routes.ts, lock-guard.ts;  src/ws (WsHub);  src/security (request guard, child-env.ts, csp.ts)
  src/scripts     data-init, demo-activity, prompt-preview, run-task
  test/           Vitest; fixtures: fake-claude/fake-cursor/fake-gh/fake-ssh, memory-cloud.ts, pre-sync-schemas/, newer-build/
packages/web      React 19 + Vite 8 + Tailwind 4, hand-written shadcn-style components (radix-ui)
                  pages/ (queue/ split into list, composer, task detail; history, repos, prompts, settings, account,
                  stats, scripts), components/ (git-graph/ with pure layout/view-state/columns/date-groups, cloud-sync,
                  active-machine-lock, skill-picker), lib/ (store, api, queue-order, working-reason, window-active)
packages/desktop  Electron 45 shell, split by process: src/main/ (index.ts = lifecycle only, app-context.ts,
                  ipc/*.ipc.ts + ipc-guard.ts, services/ incl. updater/ and shell-env.ts, windows/ = window + menu),
                  src/preload/ (window.desktop, one wrapped function per channel), src/shared/ (ipc-channels.ts
                  = every channel name, types/ipc.ts = each channel's payload); scripts/build.mjs stages app/,
                  electron-builder.config.cjs packages it, scripts/after-pack.cjs ad-hoc signs macOS
packages/landing  marketing site (static Vite + React, no Tailwind; not specced). scripts/shots.mjs runs a second
                  server on 3115 with scratch data in /tmp and scripts/demo-cli.mjs instead of real CLIs
scripts/install-mac.sh  the README's `curl … | bash` installer: keep it in step with the DMG names in electron-builder.config.cjs
.github/workflows checks.yml, release.yml, ci-failure-issues.yml (docs/ci.md), autoassign.yml
openspec/         specs/ (source of truth), changes/ (in flight), config.yaml (project context)
docs/             cloud-sync.md (user guide), ci.md, history/DESIGN.md (original proposal, history only)
design.md         locked visual design system (Hallmark, Coral theme): read before UI changes
```

## Data folder and local safety

- `.data/` is gitignored: **never commit it**, never read, log or serve `cli-config/` or `cloud-session.json`
  (logins and tokens). The files and their rules are in `openspec/specs/data-storage` and `shared-data-folder`.
- Test against a scratch folder: `SLAVES_DATA_DIR=<dir>` and `SLAVES_PORT=<port>` (default 3005) run a copy next to
  the user's app. Never stop a process on 3005 without checking it isn't the user's own app (no `SLAVES_DATA_DIR` =
  theirs; the desktop app also uses 3005 and refuses to start if it's taken).

## Code conventions

- **macOS and Windows:** everything must work on both (Linux isn't supported yet). Use `node:path` (`join`,
  `delimiter`), not hard-coded `/` or `:`; no POSIX-only shell tricks in npm scripts or spawns (use Node, as
  `scripts/postinstall.mjs` does); pass `windowsHide: true` to child processes; Windows has no SIGTERM to catch.
  Windows won't start a process in a missing folder (node-pty: "error code: 267"), so never assume a folder under
  `.data` exists on this computer, and get an account's context only through `AccountService.context()` (async; it
  creates the config folder). Remote/SSH and node-pty logins are the macOS-tested paths; check Windows when touching them.
- **Spawning:** argument arrays, never a shell string; every child process gets `childEnv()`
  (`src/security/child-env.ts`). Remote commands go through `src/remote/machine.ts` (`shq` quoting).
- **Storage:** only `JsonStore` writes `.data`. A new field in an existing data file is optional with **no zod
  default** (a default gets written into every file on its next load); sync state goes in sync's own files. A synced
  folder must still parse with `test/fixtures/pre-sync-schemas/`.
- **Cloud sync stays optional:** nothing imports `firebase-store.ts` or `@firebase/*` statically (only the `import()`
  in index.ts's `storeFactory`); `/api/cloud/*` never answers 500, and new response fields are optional and additive.
- **Visibility:** any new list, endpoint or WS topic that names a repo or account filters hidden ones the same way
  (`services/visibility.ts`, the preHandler in routes.ts).
- **Prompts:** never add hidden text to what a CLI receives; tests assert the exact text the fake CLIs get.
- **Git:** app code never runs git that writes in a task's repo; only the commit-graph actions the user clicks do.
- **Security:** bind 127.0.0.1 only; the built page has a strict CSP (no inline scripts: keep index.html's early theme
  code in `public/theme-init.js`); the browser never contacts a third party.
- **Performance:** the app must cost nothing while idle. No looping animation unless a task is running; pulses and
  the caret pause while the window isn't active (`lib/window-active.ts`, class `pause-when-inactive`), spinners
  keep spinning; draw long lists lazily.
  When the desktop app feels slow, check the build first: `file "/Applications/My AI Slaves.app/Contents/MacOS/My AI
  Slaves"` must say `arm64` on Apple Silicon (an `x86_64` build runs through Rosetta). Then measure in the real
  Electron app (a copy on scratch data with `SLAVES_DATA_DIR`, `SLAVES_PORT`, `--user-data-dir`,
  `--remote-debugging-port`) instead of guessing.
- **UI:** follow `design.md` (modern-minimal, Coral theme, Geist). Reuse `PageHeader`, the `Button` variants (`signal`
  = the one coral main action per view) and the tokens in `tokens.css`. Every page works from 320px wide: use the
  `max-lg:` / `lg:` variants; a row of actions wraps as a group and its labels never wrap.
- **Tests:** fake CLIs (`test/fixtures/fake-*.mjs`, `.cmd` shims on Windows), `fake-ssh.mjs` (`SLAVES_SSH_BIN`) runs
  remote commands locally, `memory-cloud.ts` stands in for Firebase, `SLAVES_CLAUDE_HOME` points at an empty
  `~/.claude`, `SLAVES_AGY_HOME` replaces `~/.gemini/antigravity-cli`. Real temp git repos, never the user's.
- Verify CLI flags against the official docs before using them; don't guess.

## React code (packages/web)

Apply these whenever you write, review or refactor web code.

- **File size:** a component file stays under ~200 lines. Past 250 lines, or once it handles more than one concern,
  split it into a feature folder (the shape `pages/queue/` and `components/git-graph/` already use), kebab-case like
  the rest of the app:

  ```text
  pages/<feature>/  (or components/<feature>/)
  ├── <feature>-page.tsx     layout and composition only (keeps the old export name)
  ├── use-<feature>.ts       state, effects, event handlers, api calls
  ├── <feature>.utils.ts     pure helpers: parsing, formatting, validation
  ├── <feature>.types.ts     types, constants, static option lists
  └── components/            one focused component per file
  ```
- **Separation of concerns:** components are declarative. No business logic or data transforms inline in JSX; no
  `fetch` in a component: server calls go through `lib/api.ts` from a hook. Stateless logic lives in `*.utils.ts`
  (or a named pure module like `git-graph/layout.ts`); types, enums and static arrays in `*.types.ts`.
- **State and props:** no prop drilling past 2 levels: compose with `children` / render props or a small scoped
  context. Derive values while rendering instead of syncing state with `useEffect`. `useMemo` / `useCallback` only
  for a measured cost or a memoized child's props.
- **Types:** never `any` (use `unknown` and narrow). Every component has an explicit props type; exported hooks and
  utils have explicit return types.
- **Async states:** every async data flow renders its loading, error and empty state, inline in the view
  (no toasts or alert banners).
- **Tests:** web tests run without a DOM (`packages/web/test/`, pure parts only), so every extracted `*.utils.ts`
  gets a test there; keep a hook thin by moving its decisions (reducers, derivations, validation) into utils.
- **Refactoring:** before splitting a big file, outline the new file tree; keep every export, prop and behaviour
  the same (a pure refactor changes no requirement: code-only commit, no OpenSpec change). Split a file that's
  already too big when you substantively change it rather than growing it further.

## Commits

- Work on `main` directly. Never create worktrees or feature branches. `git pull` main before starting.
- **Commit every finished request right away and push it to `main`**, one commit per request (with its archived
  OpenSpec change, see above). Pushing code to main triggers a desktop release (see `.github/workflows/release.yml`;
  its actions are pinned by commit SHA, keep it that way), and CI then pushes its own `chore: bump version` commit,
  so pull before the next commit.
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
- `../ai-worker` is the user's earlier app; when unsure how a flow should feel, check how it does it.
