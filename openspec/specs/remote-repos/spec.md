# remote-repos Specification

## Purpose

Repos and subscriptions that live on an SSH host, the way VS Code Remote-SSH works: git and the CLIs run on that server
over `ssh`, safely quoted, and each computer can map a saved host to its own `~/.ssh/config` name.

## Requirements

### Requirement: Listing SSH hosts like Remote Explorer
The system SHALL offer, when adding a repo on an SSH host, the concrete `Host` entries of this computer's `~/.ssh/config` (wildcard and negated patterns skipped, `Include` followed up to three levels deep, with each host's `HostName`), plus the remote folders VS Code, VS Code Insiders and Cursor remember opening over Remote-SSH, as recent folders under their host.

#### Scenario: SSH config with a wildcard and an Include
- **GIVEN** `~/.ssh/config` has `Host *`, `Host dev` (HostName 34.224.110.95) and `Include extra`, where `extra` has `Host staging`
- **AND** VS Code's history holds `vscode-remote://ssh-remote+dev/home/me/projects/api`
- **WHEN** the host list is requested
- **THEN** it holds `dev` (with that HostName and recent folder `/home/me/projects/api`) and `staging`
- **AND** it holds no entry for `*`

#### Scenario: No SSH config
- **WHEN** `~/.ssh/config` does not exist
- **THEN** the host list is empty (or only editor-history hosts) and no error is shown
- **AND** the Repos page says no SSH hosts were found and to add one to `~/.ssh/config`

### Requirement: Registering a repo on an SSH host
The system SHALL register a repo on an SSH host picked from the host list, from an absolute path or a `~` path on that server, by resolving the folder's git top-level and default branch on that server over ssh (within 30 seconds). It SHALL refuse a host it cannot reach with "Unable to reach <host>: <reason>" and a folder that is not a git repo with "Not a git repository on <host>: <path> (<reason>)".

#### Scenario: Register a remote repo
- **WHEN** the user registers `/home/me/api` on host `dev`
- **THEN** the repo is saved as a repo on `dev` with the server's path, its default branch and the folder's name
- **AND** its account chain holds only the subscriptions on `dev`

#### Scenario: Folder on the server is not a repository
- **WHEN** ssh works but the path is not a git checkout
- **THEN** registration is refused with "Not a git repository on dev: <path> (<reason>)"

### Requirement: Browsing folders on an SSH host
The Register card's folder browser SHALL browse the picked host's folders the same way it browses this computer's (`repo-management` › "Folder browser"), starting at the remote home; a folder it can't read SHALL show "Can't open <path> on <host>: <reason>".

#### Scenario: Browse the server
- **WHEN** the user opens the folder browser with host `dev` picked
- **THEN** it lists the sub-folders of the home folder on `dev`, marking git repositories

#### Scenario: Host down when registering
- **WHEN** the user registers a folder on a host that refuses the connection
- **THEN** the request fails with "Unable to reach <host>: <ssh's reason>" and nothing is saved

### Requirement: Commands run on the server over ssh
The system SHALL run every git command, CLI run and script of a repo or subscription that has a `host` on that server as `ssh <options> <host> <command>`, non-interactive (`BatchMode=yes`), failing fast (`ConnectTimeout=8`) and noticing dead connections (`ServerAliveInterval=15`, `ServerAliveCountMax=3`), and SHALL run commands with no host on this computer directly.

#### Scenario: Git on a remote repo
- **WHEN** the app reads the checkout of a repo on host `dev`
- **THEN** it starts `ssh -o BatchMode=yes … -T dev "<cd path && exec git …>"` on this computer
- **AND** git runs in the repo's folder on the server

#### Scenario: Local repo
- **WHEN** the repo has no host
- **THEN** git runs on this computer in the repo's folder, with no ssh

### Requirement: Connection reuse per host
The system SHALL reuse one ssh connection per host for 60 seconds (its connection sockets kept in a private `~/.ssh/my-ai-slaves` folder) on macOS and Linux, and SHALL connect separately for every command on Windows, when that folder isn't private to this user, or when the socket path would be too long.

#### Scenario: macOS
- **WHEN** several git commands run on host `dev` within a minute on a Mac
- **THEN** they share one connection through `ControlPath=~/.ssh/my-ai-slaves/%C` with `ControlPersist=60`

#### Scenario: Windows
- **WHEN** the app runs on Windows
- **THEN** no ControlMaster options are passed and every command opens its own connection

### Requirement: Every remote argument is quoted
The system SHALL single-quote every command, argument, working folder and environment value sent to the remote shell so it is taken literally, SHALL keep `~/` paths relative to the remote home, and SHALL pass only environment names made of capitals, digits and underscores.

#### Scenario: Shell syntax in arguments
- **WHEN** a remote command gets the arguments `a b`, `it's`, `$HOME`, `` `whoami` ``, `; rm -rf /`, a newline and an empty string
- **THEN** the remote program receives exactly those values, unexpanded and unsplit

### Requirement: Host names are validated
The system SHALL refuse any host name (saved or mapped) that does not start with a letter, digit or underscore and consist only of letters, digits and `._@:-`, with "\"<host>\" isn't a valid SSH host name.", so a host can never be read as an ssh option or shell syntax.

#### Scenario: Option-like host
- **WHEN** a repo, subscription or mapping uses the host `-oProxyCommand=touch /tmp/x` or `dev;ls`
- **THEN** it is refused and no ssh is started

#### Scenario: Ordinary host
- **WHEN** the host is `dev-server.example.com`
- **THEN** it is accepted

### Requirement: Remote PATH includes user bin folders
The system SHALL prefix every remote command's PATH with `$HOME/.local/bin`, `$HOME/bin` and `/usr/local/bin`, because non-interactive ssh shells do not read the login profile where the CLIs are usually installed.

#### Scenario: Claude installed in ~/.local/bin
- **GIVEN** `claude` exists only in `~/.local/bin` on the server
- **WHEN** a task runs on a subscription on that host
- **THEN** `claude` is found and the run starts

### Requirement: Remote accounts use the server's own login
The system SHALL let a subscription be created on an SSH host for Claude Code, Cursor or Gemini (Antigravity), using the server's own CLI login and commands (`claude`, `cursor-agent` or `agy`) with no config folder on this computer, SHALL allow only one per CLI per host, and SHALL refuse a second with "<host> already has a <CLI> account. It uses the server's own login, so one is enough."

#### Scenario: Second Claude account on the same host
- **GIVEN** host `dev` already has a Claude Code subscription
- **WHEN** the user adds another Claude Code subscription on `dev`
- **THEN** it is refused with the "already has a Claude Code account" message

#### Scenario: Remote account created
- **WHEN** the user adds a Claude Code subscription on `dev`
- **THEN** it is tied to `dev`, runs `dev`'s own `claude`, and has no login folder on this computer

### Requirement: Deleting a remote account never logs the server out
The system SHALL, when a subscription on an SSH host is deleted, only drop it from the app (accounts, chains, task overrides) and SHALL NOT run any logout on the server.

#### Scenario: Delete a remote subscription
- **WHEN** the user deletes the subscription on `dev`
- **THEN** no logout command runs on `dev` and the server's CLI stays logged in
- **AND** the subscription is gone from every repo's chain

### Requirement: Accounts serve only repos on the same machine
The system SHALL keep each repo's chain to subscriptions on the same machine as the repo (the same host, or both on this computer), SHALL refuse a chain edit that adds one from another machine ("… run on a different machine than <repo>"), and SHALL skip such a subscription when picking one for a run.

#### Scenario: Local account on a remote repo's chain
- **WHEN** the user sets a remote repo's chain to a subscription on this computer
- **THEN** the change is refused with "different machine"

#### Scenario: Picking an account
- **WHEN** a task on a `dev` repo is about to run and the chain's first subscription is on another machine
- **THEN** that subscription is skipped with the reason "runs on <its machine>, not dev"

### Requirement: Cursor login is never status-checked on a server
The system SHALL NOT run `cursor-agent status` on an SSH host, because older Cursor CLIs start a login instead of reporting; a remote Cursor subscription's login state SHALL stay unknown until a run's output shows it is logged out.

#### Scenario: Auth check of a remote Cursor account
- **WHEN** the app checks the login of a Cursor subscription on `dev`
- **THEN** no command is run on `dev` and the state is "unknown"

### Requirement: Cancel stops the run on the server
The system SHALL have every remote CLI run print its process id first, SHALL stop a cancelled remote run by sending the signal on the server to that process and every process under it (INT, then harder signals), and SHALL wait for the id before signalling when cancel comes before it is known.

#### Scenario: Cancel a slow remote run
- **WHEN** the user cancels a task running on `dev`
- **THEN** the CLI process on `dev` is signalled and the task becomes interrupted within seconds
- **AND** the repo's checkout is unchanged

#### Scenario: Something the agent started on the server
- **WHEN** the agent started a background process on `dev` and the user cancels the task
- **THEN** that process is signalled along with the CLI

### Requirement: Connection failures make a run wait instead of failing
The system SHALL treat a remote run whose ssh exits with code 255 before any output as not started ("Could not connect to <host>: <reason>"), so the task waits and is tried again instead of failing.

#### Scenario: Host goes down
- **GIVEN** a repo's host has become unreachable
- **WHEN** a task for it is queued
- **THEN** the task stays pending with a waiting note instead of failing

### Requirement: Attachments are copied to the server
The system SHALL stream a remote task's attached files over ssh to `~/.my-ai-slaves/attachments/<id>/<name>` on the server (folder mode 700, file mode 600), once per host while the app runs, SHALL give the CLI those server paths, and SHALL delete the copies when the attachments are deleted and sweep unused copies older than a day.

#### Scenario: Image attached to a remote task
- **WHEN** a task on `dev` has `bug.png` attached
- **THEN** the file is written to `~/.my-ai-slaves/attachments/<id>/bug.png` on `dev`
- **AND** the prompt's "Attached files:" list and the CLI's `--add-dir` name that server path

#### Scenario: Unreadable local file
- **WHEN** the local attachment file can't be read
- **THEN** the copy fails without leaving an ssh waiting for input

### Requirement: Per-computer SSH host names
The system SHALL let each computer map a saved host (the `~/.ssh/config` alias of the computer that added it) to its own alias on Settings, SHALL keep the mapping only in this computer's `ssh-hosts.json` next to its `cloud.json` (never synced; the file is created the first time the user saves or clears a name on Settings, never on load), SHALL use it in every ssh command, and SHALL leave repos and subscriptions unchanged.

#### Scenario: PC knows the server by another name
- **GIVEN** a repo was added on the Mac with host `dev` and the PC's `~/.ssh/config` calls it `tinsel.dev`
- **WHEN** the user picks `tinsel.dev` for `dev` on the PC's Settings
- **THEN** every ssh command for that repo on the PC targets `tinsel.dev`
- **AND** the repo's saved host is still `dev`, and the repo and its subscriptions are checked again right away

#### Scenario: Clear the mapping
- **WHEN** the user picks the saved name itself (or clears it)
- **THEN** the mapping is removed and ssh targets `dev` again

#### Scenario: Invalid alias
- **WHEN** the alias is `-oProxyCommand=x`
- **THEN** it is refused as not a valid SSH host name

### Requirement: SSH hosts card
The system SHALL show the Settings "SSH hosts on this <Mac/PC>" card only once a shown repo or subscription uses an SSH host, listing each such host with the repos and subscriptions using it, a picker of this computer's `~/.ssh/config` hosts, and a warning when the saved name is neither mapped nor in this computer's `~/.ssh/config`.

#### Scenario: No remote repos
- **WHEN** no shown repo or subscription has a host
- **THEN** the card is not shown

#### Scenario: Unknown host name here
- **GIVEN** a repo uses host `dev`, which this computer's `~/.ssh/config` lacks, and no mapping is set
- **WHEN** Settings opens
- **THEN** the `dev` row says "Not a host in this computer's ~/.ssh/config: pick its name here."

### Requirement: Unknown host name is explained
The system SHALL, when a remote repo's reachability check fails because ssh cannot resolve the host name, the saved host has no mapping on this computer and it is not a host in this computer's `~/.ssh/config`, give the reason "<host> isn't a host in this <Mac/PC>'s ~/.ssh/config: pick its name under Settings → SSH hosts." instead of ssh's own error; every other failure keeps ssh's reason.

#### Scenario: Repo added on the Mac, opened on the PC
- **GIVEN** a repo with host `dev`, which the PC's `~/.ssh/config` lacks, and no mapping for `dev` on the PC
- **WHEN** the PC checks whether the repo can be reached and ssh can't resolve `dev`
- **THEN** the repo is unreachable with the reason "dev isn't a host in this PC's ~/.ssh/config: pick its name under Settings → SSH hosts."
- **AND** its waiting tasks' note carries that reason

#### Scenario: Host in the config that doesn't resolve
- **GIVEN** a repo whose host is in this computer's `~/.ssh/config`
- **WHEN** ssh can't resolve it
- **THEN** the reason is ssh's own error
