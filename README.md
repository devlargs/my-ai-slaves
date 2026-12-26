# My AI Slaves

A desktop app (macOS and Windows) that queues AI coding tasks and runs them through the
[Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI and the Cursor Agent CLI, falling back
across several logged-in subscriptions when one hits a usage limit. Tasks run directly in your repo as
it's checked out; you review what changed, then mark the task finished or discard it.

## What it does

- **Queue tasks** for one repo or several at once (cross-repo), each with its own account, model, effort and
  mode (Ask = read-only, Plan, Auto). Replies resume the same session and can switch the mode, so an
  approved plan runs in Auto.
- **Fall back across subscriptions:** when one Claude Code or Cursor login hits its usage limit, the task
  moves on to the next one in the chain.
- **Exactly what you wrote reaches the CLI:** a global base prompt, the repo prompts you tick and saved
  prompts from the library, then your message. No hidden text is added.
- **Review, then decide:** live output, the diff since the task started and its history, in the queue and
  in History. Mark it finished or discard it. The app never creates branches or worktrees.
- **A GitKraken-style commit graph** on the Repos page: date dividers, stashes drawn where they were made,
  authors' GitHub avatars (off by default, fetched by the app's server) and co-authors, a sidebar with
  branches, stashes and the repo's open pull requests (read through your `gh` login), and the usual
  pull / push / merge / rebase / cherry-pick / reset / stage / commit actions, run only when you click them.
- **GitHub issues to tasks:** new issues in a repo (opened by you, assigned to you, with a label, or any)
  can be queued automatically through the `gh` CLI.
- **Remote repos over SSH**, repo scripts from `package.json`, a terminal per repo, token usage stats per account.
- **Settings sync between your computers** (optional) through your own free Firebase project: accounts
  (never their logins), committers, settings, prompts and repos, with each computer's own repo paths.
  See [docs/cloud-sync.md](docs/cloud-sync.md).

## Install

**macOS**: install from Terminal, so macOS never shows *"My AI Slaves" Not Opened* (see below):

```bash
curl -fsSL https://github.com/devlargs/my-ai-slaves/releases/latest/download/install-mac.sh | bash
```

Or download the latest installer from the
[Releases page](https://github.com/devlargs/my-ai-slaves/releases/latest):

| System                    | File                      |
| ------------------------- | ------------------------- |
| macOS, Apple Silicon (M1+) | `My-AI-Slaves-arm64.dmg`  |
| macOS, Intel              | `My-AI-Slaves-x64.dmg`    |
| Windows (x64)             | `My-AI-Slaves-Setup.exe`  |

On a Mac with an Apple chip (Apple menu → About This Mac shows "Chip: Apple M…"), take the **arm64** file.
The Intel one also opens there, but macOS runs it through Rosetta and the whole app becomes many times
slower. If that happens the app says so and offers to switch to the Apple Silicon build in one click.

Requires macOS 13 or later. You also need the CLIs you want to use installed on your machine
(`claude` and/or Cursor's `agent`); you log in to your accounts from inside the app.

### macOS: "My AI Slaves" Not Opened

The app isn't signed with an Apple Developer ID or notarized, and macOS blocks it when it was
downloaded by a browser (*Apple could not verify "My AI Slaves" is free of malware*). To never see
that, **install from Terminal instead of the browser**:

```bash
curl -fsSL https://github.com/devlargs/my-ai-slaves/releases/latest/download/install-mac.sh | bash
```

The script is the `install-mac.sh` attached to the latest release, built from the same commit as
that release's DMGs (not whatever `main` holds right now). It downloads the latest DMG for your Mac's
chip, checks it against the sha256 GitHub publishes for it (a GitHub digest, not an independent
signature: it shows the download is intact and is the file the release lists, not that the release is
genuine, since whoever can replace a release asset sets its digest too; see [Updates](#updates)),
puts the app in **Applications** (asking for your password only if that folder needs it), and opens
it. `curl` doesn't add the quarantine flag a browser does, so macOS has nothing to ask. Run it again
any time to reinstall or update; updates installed from inside the app don't trigger the dialog either.

Already downloaded the DMG in a browser and got the dialog? Click **Done** (not Move to Trash),
drag the app into **Applications**, then remove the flag:

```bash
xattr -dr com.apple.quarantine "/Applications/My AI Slaves.app"
```

Or: **System Settings → Privacy & Security** → *"My AI Slaves" was blocked…* → **Open Anyway**.
(On macOS 15 Sequoia and later, right-click → Open no longer bypasses this.)

### Windows: "Windows protected your PC"

The installer isn't code-signed, so SmartScreen may block it. Click **More info → Run anyway**.

## Updates

The app checks GitHub Releases and can update itself. Use **Check for updates** in the sidebar. Releases are read without a GitHub token; only when GitHub
rate-limits the request does the app retry with your `GH_TOKEN` / `GITHUB_TOKEN` or GitHub CLI login.

**What an update's checks prove.** The builds aren't code-signed (macOS: ad-hoc only, not notarized;
Windows: no Authenticode), so the app checks two things before it installs anything:

- **Signature.** Release CI signs each installer with an Ed25519 key. The app ships with the public
  key, and it installs an update only when the installer's `.sig` (the signature over its file name,
  version and sha256) checks out against that key. The private key exists only in a CI secret, and
  only the job that signs gets it. That job runs no npm install and has no token that can publish.
  So someone who can only change release assets (a leaked release token, a hijacked upload) can't
  get an installer accepted: replaced bytes change the sha256, and they can't sign the new one. A
  release with no signature, or one that doesn't check out, is never installed. The app offers it
  for download by hand instead.
- **sha256.** The download must match the sha256 GitHub publishes for the asset, which is also the
  one the signature covers, and it's hashed again just before it runs.

**What they don't prove:** that the code itself is safe. Someone who can change this repository's
workflows or secrets can get their own code built and signed. The sha256 on its own only shows the
file matches what the release lists, since whoever can replace an asset sets its digest too. The
first install (the DMG or `.exe` from the release page, or `install-mac.sh`) is checked only against
GitHub's sha256, so it trusts GitHub and this repository. Each update after that is signature-checked.

## Security model

My AI Slaves runs coding agents on your machine with your permissions. Know what that means:

- **Agents work in your real checkout.** Tasks run directly in the repo as it's checked out (no copy,
  no sandbox, no worktree), with the permission mode set on the Settings page (Claude Code defaults to
  `auto`, Cursor to `auto-review`; `bypassPermissions` / `force` let them run any command without
  asking). An agent can edit or delete files, run commands, and commit or push wherever your
  credentials allow, as your repo prompts tell it to. Review what changed before marking a task finished.
- **The local API has no login.** The server listens on `127.0.0.1:3005` only and refuses requests
  from other websites (Host, Origin and Sec-Fetch-Site checks), but any program running on your
  computer can call it, and through it queue tasks, run a repo's scripts or type in a repo's terminal. Don't run it on a
  machine you share with people or software you don't trust.
- **Remote repos** run git and the CLIs on the server over `ssh`, using your `~/.ssh/config` and that
  server's own CLI logins.
- **Your data stays local.** Settings, queue, prompts and the CLI logins live in the data folder you
  picked (`.data/`). It can contain your API tokens: don't share or commit it. Only if you sign in to
  Cloud sync are your settings (never logins, tokens, the queue or history) copied to your own Firebase
  project, by the app's local server; see [docs/cloud-sync.md](docs/cloud-sync.md).

## Development

Node 22 (see `.nvmrc`).

```bash
npm install
npm run dev            # server + web UI at http://localhost:3005
npm test
npm run desktop        # build and open the Electron app
npm run desktop:dist   # package an installer into packages/desktop/release
```

The marketing site lives in [`packages/landing`](packages/landing) (`npm run landing`). Its screenshots and
infographics are generated from demo data, never from your own: `npm run landing:shots` and `npm run landing:cards`
(they need Google Chrome).

A failing CI workflow on `main` opens a `ci-failure` issue that closes itself once it passes again; see
[docs/ci.md](docs/ci.md).

See [CLAUDE.md](CLAUDE.md) for the architecture and the rules the app follows.
[docs/history/DESIGN.md](docs/history/DESIGN.md) is the original design proposal, kept as history.

## License

[MIT](LICENSE)
