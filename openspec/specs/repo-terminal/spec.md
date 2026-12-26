# repo-terminal Specification

## Purpose

Let the user run any command in a repo from the app, in a real terminal already in the repo's folder (locally or on its SSH host), without opening an editor.

## Requirements

### Requirement: Open a repo's terminal
Each repo's card header and grid tile SHALL have a Terminal button beside the commit graph button, absent like it while the repo is unreachable or its path isn't set. It SHALL open a dialog with an interactive shell in the repo's folder, usable from 320px wide. Opening it SHALL start the shell when none is running; a repo SHALL have at most one terminal, shared by every window showing it.

#### Scenario: Run a command
- **WHEN** the user opens the terminal of `app` and types `git status` and Enter
- **THEN** the command runs in `app`'s folder and its output shows in the dialog

#### Scenario: Open in two windows
- **WHEN** a repo's terminal is open in two windows
- **THEN** both show the same shell and its output

#### Scenario: Folder missing
- **WHEN** the terminal of a repo whose folder is gone from this computer is started
- **THEN** no shell starts and the dialog says the folder wasn't found

### Requirement: Shell of the terminal
The terminal SHALL run the user's login shell on macOS (`$SHELL`, else zsh), Windows PowerShell on Windows, and for a repo on an SSH host the server user's login shell on that host in the repo's path there (see remote-repos). It SHALL start with the environment every child process gets (see security).

#### Scenario: Remote repo
- **WHEN** the repo is on SSH host `devbox`
- **THEN** commands typed in its terminal run on `devbox`, in the repo's path there

### Requirement: Interactive terminal
The terminal SHALL behave as a terminal: programs see its current size and are told when it changes, colours and full-screen programs are drawn, and every key goes to the shell, Escape included (Escape SHALL NOT close the dialog). On Windows Ctrl+V SHALL paste, and Ctrl+C SHALL copy when text is selected and interrupt otherwise. Links in the output SHALL open in the browser.

#### Scenario: Interrupt
- **WHEN** a command is running and the user presses Ctrl+C with nothing selected
- **THEN** the command is interrupted and the shell stays open

#### Scenario: Escape in an editor
- **WHEN** the user presses Escape in `vim` in the terminal
- **THEN** `vim` receives it and the dialog stays open

### Requirement: Closing the dialog keeps the terminal
Closing the dialog SHALL leave the shell and what runs in it running. Opening it again, or reconnecting to the server, SHALL show its latest output (the last 256 KB) and SHALL NOT type anything into the shell.

#### Scenario: Reopen
- **WHEN** the user closes the dialog while a dev server runs in it and opens it again
- **THEN** the dev server is still running and its output so far is shown

### Requirement: End a terminal
End SHALL end the shell and the command running in it. Once the shell has ended, by End or on its own (`exit`), the open dialog SHALL say so, keep the output and offer Start again, which starts a new shell. The system SHALL end a repo's terminal when that repo is removed (a refused removal leaves it running) and every terminal when the app quits; none is kept across restarts.

#### Scenario: End with a command running
- **WHEN** the user clicks End while `npm run dev` runs in the terminal
- **THEN** both the shell and the dev server end, and the dialog offers Start again

#### Scenario: App quits
- **WHEN** the app quits with a terminal open
- **THEN** its shell is ended

### Requirement: Terminal of a hidden repo or an inactive computer
A hidden repo's terminal SHALL be refused as if the repo didn't exist, and a view already open when the repo is hidden SHALL be told it closed and receive nothing more (see visibility). While another computer is the active one (see active-machine), starting or ending a terminal SHALL be refused and nothing typed SHALL reach a shell.

#### Scenario: Repo hidden while open
- **WHEN** a repo is hidden while its terminal is open in a window
- **THEN** that window gets no more output and nothing it types reaches the shell

#### Scenario: Another computer is active
- **WHEN** another computer is the active one and the page asks to start a terminal
- **THEN** it is refused with 423
