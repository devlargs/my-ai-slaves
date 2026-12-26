# Design

- **A real pty, not a command box.** node-pty is already packaged for both platforms. A box that runs one command at a
  time can't answer prompts, keep a `cd`, or run `git rebase -i`, so it wouldn't replace the editor's terminal.
- **Shell:** `$SHELL -l` (else `/bin/zsh`) on macOS, Windows PowerShell on Windows, `ssh -tt <host>` into the server's
  `$SHELL -l` for a remote repo. The environment is `childEnv()`, as for scripts.
- **Start and stop are POSTs** (`/api/repos/:id/terminal/start`, `/stop`), so the existing hooks for hidden repos (404)
  and the inactive computer (423) cover them. Typing and resizing go over the WebSocket, accepted only from a client
  that is following that repo's terminal and only while this computer isn't locked.
- **Output:** sent at most every 16 ms. When a program writes faster than that, the pty is paused until the next send:
  nothing is dropped and memory stays bounded. The last 256 KB are kept for reopening the dialog.
- **Replay:** the saved output can hold terminal queries that xterm.js answers as if typed. Input is ignored until the
  replay is drawn, so reopening never types into the shell.
- **Ending:** SIGHUP to the shell (the system then hangs up what runs in it), SIGKILL after 2 seconds; on Windows
  closing the console ends everything in it.
- **Web:** xterm.js in a lazily loaded chunk; the cursor doesn't blink (nothing animates while idle).
