# security Specification

## Purpose

Keeps the local app reachable only from this computer's own page, keeps the user's credentials and the app's own
settings away from every process it starts, and keeps the page from contacting anyone but its own server.

## Requirements

### Requirement: Loopback only
The server SHALL listen on 127.0.0.1 only (never 0.0.0.0 or another interface), on `SLAVES_PORT` (default 3005).

#### Scenario: Another machine on the network
- **WHEN** another computer on the LAN connects to this computer's address on the app's port
- **THEN** the connection is refused because nothing listens on that interface

### Requirement: No access token
The app SHALL NOT require or issue an access token: the page is opened directly at `http://localhost:<port>` and is protected by the request guard instead.

#### Scenario: Opening the page
- **WHEN** the user opens `http://localhost:3005` in a browser on the same computer
- **THEN** the app loads with no token in the URL, cookie or header

### Requirement: Host header guard
Every HTTP and WebSocket request SHALL be refused with 403 "Forbidden host." unless its Host header is exactly `localhost:<port>` or `127.0.0.1:<port>`, before any other handling.

#### Scenario: DNS rebinding
- **WHEN** a request arrives with `Host: evil.example:3005`
- **THEN** the response is 403 "Forbidden host."

### Requirement: Origin guard
A request that carries an Origin header SHALL be refused with 403 "Forbidden origin." unless the origin is `http://localhost:<port>` or `http://127.0.0.1:<port>`. This applies to the `/ws` WebSocket upgrade too.

#### Scenario: Another website calls the API
- **WHEN** a page on `https://example.com` sends a request to `http://localhost:3005/api/tasks`
- **THEN** the response is 403 "Forbidden origin."

### Requirement: Cross-site fetch guard
A request whose `Sec-Fetch-Site` header is `cross-site` or `same-site` SHALL be refused with 403, which also covers requests without an Origin header such as images or links from other sites.

#### Scenario: Image tag on another site
- **WHEN** another site embeds `<img src="http://localhost:3005/api/avatars/...">` and the browser sends `Sec-Fetch-Site: cross-site`
- **THEN** the response is 403 "Forbidden: cross-site request."

### Requirement: Child processes are spawned without a shell
The system SHALL start every child process (CLI runs, logins, git, gh, repo scripts, ssh) with a command and an argument array, never a shell command string built from user text, and on Windows SHALL never open a console window for one. Remote commands sent over ssh SHALL have every argument shell-quoted (see `remote-repos`).

#### Scenario: Message with shell characters
- **WHEN** a task's message contains `; rm -rf ~ $(whoami)`
- **THEN** the CLI receives it verbatim as data and no shell interprets it

#### Scenario: npm shim on Windows
- **WHEN** a configured CLI binary is an npm `.cmd` shim on Windows
- **THEN** the app starts the shim's script with Node and the same argument array
- **AND** a batch file it cannot resolve that way runs with every argument escaped for the Windows command interpreter, and is refused when an argument contains a line break

### Requirement: Credentials never reach a child process
Every child process SHALL start with an environment that omits `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `CURSOR_API_KEY`, `GEMINI_API_KEY` and `GOOGLE_API_KEY`, so a CLI always bills the subscription it is logged in with.

#### Scenario: API key in the app's environment
- **WHEN** the app was started with `ANTHROPIC_API_KEY` set and a task runs
- **THEN** the Claude CLI's environment has no `ANTHROPIC_API_KEY`

#### Scenario: Gemini key in the app's environment
- **WHEN** the app was started with `GEMINI_API_KEY` set and a task runs on a Gemini account
- **THEN** the CLI's environment has no `GEMINI_API_KEY`

### Requirement: The app's own variables never reach a child process
Every child process (CLI runs, git and its hooks, gh, repo scripts, logins) SHALL start without `NODE_ENV`, `ELECTRON_RUN_AS_NODE`, any `SLAVES_*` variable or the variables npm and Yarn set for the app's own scripts (`npm_*`, `INIT_CWD` and the like), and otherwise SHALL see the app's environment plus only the variables the app adds (for example `CLAUDE_CONFIG_DIR`, `GIT_*` identity).

#### Scenario: Git hook from a graph commit
- **WHEN** the user commits from the commit graph and the repo has a hook that records its environment
- **THEN** the hook's environment has `PATH` but none of `NODE_ENV`, `ELECTRON_RUN_AS_NODE`, `SLAVES_*`, `npm_*`

#### Scenario: Repo script in the desktop app
- **WHEN** the desktop app (which runs its server with `NODE_ENV=production`) runs a repo's `dev` script
- **THEN** the script does not see `NODE_ENV=production`

### Requirement: Strict Content-Security-Policy on the built page
In production the server SHALL send on every response that sets none of its own: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://localhost:<port> ws://127.0.0.1:<port>; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`. The page SHALL contain no inline script; the code that applies the theme before the page draws is loaded as a file from the app.

#### Scenario: Page response
- **WHEN** the built app serves `/`
- **THEN** the Content-Security-Policy header is the policy above with no `unsafe-inline` in `script-src`

#### Scenario: Development mode
- **WHEN** the server runs under `npm run dev`
- **THEN** the policy is not sent, since Vite injects inline scripts

### Requirement: User files and avatars are served sandboxed
Attachment and avatar responses SHALL carry their own `Content-Security-Policy: default-src 'none'; sandbox` and `X-Content-Type-Options: nosniff`. `GET /api/attachments/:id` SHALL serve only an attachment whose bytes were found to be a PNG, JPEG, GIF or WebP image, and answer 404 for any other file. Avatars SHALL be served only as PNG, JPEG, GIF or WebP, at most 512 KB.

#### Scenario: Avatar that is an SVG
- **WHEN** an avatar lookup answers with an `image/svg+xml` body
- **THEN** it is dropped and the avatar request answers 404

#### Scenario: Attached HTML file
- **WHEN** the page asks for an attachment that is an HTML file
- **THEN** the response is 404 and the file is not served

### Requirement: The browser never contacts a third party
The page SHALL load scripts, styles, fonts, images and connections only from the app's own server. Commit-graph author pictures SHALL be fetched by the server through `GET /api/avatars/:hash?s=<16-256>`, never by the browser.

#### Scenario: Avatars on
- **WHEN** avatars are on and the commit graph shows a commit
- **THEN** the browser requests `/api/avatars/<sha256 of email>` from the app and makes no request to GitHub or Gravatar

### Requirement: Avatars are off by default
`GET /api/avatars/:hash` SHALL answer 404 "Avatars are off" while Settings → "Show author avatars" is off (the default), and 400 for a hash that is not 64 hex characters or a size outside 16 to 256; in both cases nothing is fetched.

#### Scenario: Default settings
- **WHEN** a fresh install's commit graph asks for an avatar
- **THEN** the response is 404 and no third-party request is made

### Requirement: Avatar lookup order
With avatars on, the server SHALL look up an author's picture in this order: the GitHub picture of a GitHub noreply address (without a lookup), else the GitHub account found through the gh CLI's own login by searching commits for the email, then Gravatar by the email's SHA-256; with none, the request answers 404 and the graph shows initials. Pictures SHALL be cached a day; a failure is retried after a few minutes.

#### Scenario: Author without GitHub picture
- **WHEN** the gh lookup finds no account for an email
- **THEN** the server tries Gravatar, and answers 404 if Gravatar has none

#### Scenario: Noreply address
- **WHEN** the author's email is `123+alice@users.noreply.github.com`
- **THEN** the server fetches `avatars.githubusercontent.com/u/123` without running gh

### Requirement: Logins are never read, logged or served
The system SHALL NOT read, log or serve the login data in a subscription's CLI config folder (`cli-config/<account>/`) or the cloud login file (`cloud-session.json`). The only file it reads there is Cursor's own settings file, `cli-config.json`, which it reads and merges its own settings into (attribution off, see below, and the worktree deny rule of `repo-safety`), keeping every other key. No response or log line SHALL include a token.

#### Scenario: Account list
- **WHEN** the page asks for the subscription list
- **THEN** each account carries its status, email and plan as the CLI reports them, and no token or file content from its config folder

### Requirement: Request limits
The server SHALL refuse a request body over 10 MB (attachment uploads have their own 20 MB limit, see `data-storage`) and SHALL answer any unknown `/api/*` path with a JSON 404 `{ "error": "Not found" }`, never the page.

#### Scenario: Unknown API path
- **WHEN** the client requests `GET /api/nope`
- **THEN** the response is 404 with a JSON error, not the app's HTML

#### Scenario: Oversized request
- **WHEN** a client sends a 12 MB JSON body to `PUT /api/settings`
- **THEN** the request is refused without being handled

### Requirement: No AI attribution in commits or PRs
Claude runs SHALL get `--settings` with `attribution: false`, and a local Cursor account's `cli-config.json` SHALL have `attribution.attributeCommitsToAgent` and `attribution.attributePRsToAgent` set to false before each run, so no Co-Authored-By trailer, "Made with" line or PR footer is added. A remote Cursor account's server config SHALL be left as it is. The Antigravity CLI has no attribution setting, so none is set for it.

#### Scenario: Claude run arguments
- **WHEN** a task runs on a Claude account
- **THEN** the CLI arguments include `--settings` with `{"autoContinueAtUsageLimit":false,"attribution":false}`

#### Scenario: Cursor config
- **WHEN** a task runs on a local Cursor account whose config has attribution on
- **THEN** the file is rewritten with both attribution keys false and its other keys kept

### Requirement: Commits use the repo's committer
Every CLI run SHALL get `GIT_AUTHOR_NAME`, `GIT_COMMITTER_NAME`, `GIT_AUTHOR_EMAIL` and `GIT_COMMITTER_EMAIL` from the repo's chosen committer, else the default committer from Settings; with neither, no `GIT_*` identity is set and git config applies.

#### Scenario: Repo with no committer of its own
- **WHEN** a repo picks no committer and Settings has a default committer "Ada <ada@example.com>"
- **THEN** the CLI's environment has `GIT_AUTHOR_NAME=Ada` and `GIT_COMMITTER_EMAIL=ada@example.com`

#### Scenario: No committers at all
- **WHEN** neither the repo nor Settings names a committer
- **THEN** no `GIT_AUTHOR_*` or `GIT_COMMITTER_*` variable is set and the agent's commits use git config
