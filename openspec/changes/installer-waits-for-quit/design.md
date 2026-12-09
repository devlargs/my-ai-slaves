# Design: the macOS installer waits for the app to finish quitting

## Context

- `scripts/install-mac.sh` quits the app with `osascript … to quit`, then polls `pgrep -xq` 40 times every 0.5 s
  (20 s).
- The app's `before-quit` handler gives the server `SERVER_STOP_MS` (35 s) before it force-kills it
  (`packages/desktop/src/main/services/updater/restart.ts`, `server-process.ts`).
- The in-app updater's own wait isn't affected: its swap script already waits 60 s (`mac-update.ts`).

## Decisions

- **Polling:** 80 checks every 0.5 s, so 40 s, which is 5 s more than the app's stop.
  - Print the "waiting" line once, after the first 2 seconds, so a quick quit stays quiet.
  - Keep plain `seq`/`sleep`. No new tools.
- **Still running after the wait:** install anyway, which is the current behaviour. The bundle swap is already
  safe for a running app, because macOS keeps the old binary mapped. Skip `open` and print a hint. Opening it
  would only show "Port 3005 is already in use".
- **Both numbers point at each other:** a comment next to the loop names `SERVER_STOP_MS`, and the
  `SERVER_STOP_MS` doc comment mentions the installer.
- **Out of scope:** `MY_AI_SLAVES_INSTALL_DIR` installs still neither quit nor open the app.

## Risks / Trade-offs

- [An update with running tasks now takes up to 20 s longer] → that only happens when the app really is
  still stopping, and the message explains the wait.
