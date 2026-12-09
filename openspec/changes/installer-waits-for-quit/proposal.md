# Proposal: the macOS installer waits for the app to finish quitting

## Why

The `curl … | bash` installer asks a running copy of the app to quit, then waits only 20 seconds before it
replaces and opens the app. Since `clean-up-child-processes`, quitting can take up to 35 seconds: the app
gives its server that long to stop running tasks and repo scripts. So when tasks are running, the installer
can replace the app while the old copy is still quitting, and open the new one while the old server still
holds port 3005, which then shows "Port 3005 is already in use" and quits.

## What Changes

- The installer waits up to 40 seconds for the running app to quit, which is longer than the app's own 35-second server stop.
- While it waits, it says so ("Waiting for My AI Slaves to finish stopping its tasks…"), so a long wait doesn't
  look like a hang.
- If the app is still running after 40 seconds, the installer still installs, but it doesn't open the new app. It
  says to open the app once the old one has quit, instead of starting a copy that would find the port taken.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `mac-installer`: "Safe install into /Applications" waits 40 seconds instead of 20, and doesn't open the app
  when the old one is still running.

## Impact

- `scripts/install-mac.sh` (the quit-and-wait step before `install_or_sudo`, and the final `open`)
- `packages/server/test/install-mac.test.ts` if the wait is made testable (for example, a seam for the
  wait limit, as `MY_AI_SLAVES_INSTALL_LIB` is for `install_or_sudo`)
- No app code changes. The 35 s value lives in `packages/desktop/src/main/services/updater/restart.ts`
  (`SERVER_STOP_MS`). Add a comment in each place pointing to the other.
