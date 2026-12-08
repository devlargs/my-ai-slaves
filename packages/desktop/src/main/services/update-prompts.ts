import type { DesktopUpdateState } from "@my-ai-slaves/shared";
import { dialog } from "electron";
import { appState } from "../app-context";
import { sendUpdateState } from "../windows/main-window";
import { openExternal } from "./external-links";

// The updater's dialogs: the menu's "Check for Updates…" and the offer to switch from the Intel build.

/** A message box on the app's window (or on its own when the window is closed). */
function show(options: Electron.MessageBoxOptions): Promise<Electron.MessageBoxReturnValue> {
  const win = appState.mainWindow;
  return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
}

function install(): Promise<unknown> {
  if (!appState.updater) return Promise.resolve();
  return appState.updater.install().catch((err: Error) => show({ type: "error", message: err.message }));
}

let offeredAppleSiliconBuild = false;

/** Every update state change goes to the window; the Apple Silicon build is offered once per launch. */
export function onUpdateState(state: DesktopUpdateState): void {
  sendUpdateState(state);
  if (state.rosetta && state.status === "available" && !offeredAppleSiliconBuild) {
    offeredAppleSiliconBuild = true;
    void offerAppleSiliconBuild(state);
  }
}

/**
 * This copy is the Intel build on a Mac with an Apple Silicon chip: macOS runs it through Rosetta,
 * and everything in it (pages, typing, the server, git) is many times slower. Offers to replace it
 * with the Apple Silicon build of the latest release, which the updater has already found.
 */
async function offerAppleSiliconBuild(state: DesktopUpdateState): Promise<void> {
  if (!appState.updater) return;
  const answer = await show({
    type: "warning",
    message: "This is the Intel build of My AI Slaves",
    detail:
      "This Mac has an Apple Silicon chip, so macOS runs the Intel build through Rosetta. That makes the whole app slow: opening pages, typing, and the tasks themselves.\n\n" +
      `Switching installs the Apple Silicon build (v${state.newVersion}) and reopens the app. Running tasks stop and start again once it's back.`,
    buttons: ["Switch and Restart", "Later"],
    defaultId: 0,
    cancelId: 1,
  });
  if (answer.response === 0) await install();
}

/** The menu's "Check for Updates…": the same check, answered in a dialog. */
export async function checkForUpdatesFromMenu(): Promise<void> {
  if (!appState.updater) return;
  const state = await appState.updater.check();
  if (state.rosetta && state.status === "available") {
    offeredAppleSiliconBuild = true;
    await offerAppleSiliconBuild(state);
  } else if (state.status === "available") {
    const answer = await show({
      type: "info",
      message: `My AI Slaves ${state.newVersion} is available`,
      detail: `You have ${state.currentVersion}. Updating stops running tasks, installs the new version and reopens the app; the stopped tasks then run again.`,
      buttons: ["Update Now", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (answer.response === 0) await install();
  } else if (state.status === "manual") {
    const answer = await show({
      type: "info",
      message: `My AI Slaves ${state.newVersion} is available`,
      detail: "This release can't be installed from the app (it has no checksum to verify). Download it from the release page.",
      buttons: ["Open Release Page", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (answer.response === 0 && state.releaseUrl) openExternal(state.releaseUrl);
  } else if (state.status === "latest") {
    await show({ type: "info", message: "You're up to date", detail: `My AI Slaves ${state.currentVersion} is the latest version.` });
  } else if (state.status === "error") {
    await show({ type: "error", message: "Couldn't check for updates", detail: state.error ?? "" });
  }
}
