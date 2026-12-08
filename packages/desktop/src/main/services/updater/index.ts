import fs from "node:fs";
import { app } from "electron";
import type { DesktopUpdateState } from "@my-ai-slaves/shared";
import { fetchGitHubJson, fetchSmallAsset, downloadVerified, HttpStatusError } from "./download";
import { createUpdateDir, installUpdate, installerPathIn, removeStaleUpdates } from "./install";

export { consumeUpdateRestart, isQuittingForUpdate } from "./install";
import {
  isIntelBuildOnAppleSilicon,
  combineReleaseAnswers,
  isRateLimited,
  LATEST_RELEASE_PAGE_URL,
  LATEST_RELEASE_URL,
  machineArch,
  type PendingUpdate,
  RECENT_RELEASES_URL,
  releasePageUrl,
  resolveUpdateFromReleases,
} from "./release";
import { MAX_SIGNATURE_BYTES, verifyUpdateSignature } from "./signature";
import { singleFlight } from "./single-flight";

// In-app updater, ported from Largs Hub: checks the newest GitHub releases of
// devlargs/my-ai-slaves, checks the installer's Ed25519 signature (`.sig` asset) against the
// key pinned in signature.ts, downloads it, verifies it against the signed sha256
// (which GitHub also publishes for the asset), and runs it (NSIS on
// Windows, a swap-and-relaunch script on macOS). The main process owns the
// whole state; the web UI gets a read-only copy on every change and can only
// ask to check or install, never say what to download.
//
//   version.ts       version parsing and comparison (pure)
//   release.ts       picking the asset, checksum and signature from a release (pure)
//   signature.ts     the pinned signing key and signature check (pure)
//   verify.ts        redirect, size and checksum rules (pure)
//   paths.ts         where a download goes, what cleanup removes (pure)
//   mac-update.ts    the macOS swap script (pure)
//   download.ts      the allowlisted, checksum-verified download
//   install.ts       running the installer / swap script, cleanup

const FIRST_CHECK_DELAY_MS = 10_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
// Long enough that the installer which relaunched us has exited.
const STALE_CLEANUP_DELAY_MS = 15_000;

export interface UpdaterDeps {
  /**
   * A GitHub token, or null (`gh auth token`). The repo is public, so it is only asked for, and
   * sent, when GitHub rate-limits the unauthenticated request.
   */
  getToken(): Promise<string | null>;
  /** Called on every state change. */
  onChange(state: DesktopUpdateState): void;
}

export interface Updater {
  state(): DesktopUpdateState;
  check(): Promise<DesktopUpdateState>;
  install(): Promise<void>;
  releaseUrl(): string | null;
}

export function createUpdater(deps: UpdaterDeps): Updater {
  // The Intel build on an Apple Silicon Mac (Rosetta): process.arch says "x64" there, so the
  // download is picked for the real chip instead, and the Apple Silicon build of the latest
  // release counts as an update even when this copy already has that version.
  const translated = app.runningUnderARM64Translation;
  const rosetta = isIntelBuildOnAppleSilicon(process.platform, process.arch, translated);
  const arch = machineArch(process.platform, process.arch, translated);

  let state: DesktopUpdateState = {
    status: "idle",
    currentVersion: app.getVersion(),
    newVersion: null,
    percent: 0,
    releaseUrl: null,
    error: null,
    checkedAt: null,
    rosetta,
  };
  let pending: PendingUpdate | null = null;
  // The directory of the download in progress, which cleanup must leave alone
  let currentUpdateDir: string | null = null;

  const set = (patch: Partial<DesktopUpdateState>) => {
    state = { ...state, ...patch };
    deps.onChange(state);
  };

  const checkFlight = singleFlight(async (): Promise<DesktopUpdateState> => {
    set({ status: "checking", error: null });
    try {
      const fetchOne = async (url: string) => {
        let answer = await fetchGitHubJson(url, null);
        // Rate-limited without a token (shared IP, many checks): retry with the user's own one.
        if (isRateLimited(answer.status)) {
          const token = await deps.getToken();
          if (token) answer = await fetchGitHubJson(url, token);
        }
        return answer;
      };
      // Both, since either can lag behind a newly published release (see release.ts).
      const [list, latest] = await Promise.allSettled([fetchOne(RECENT_RELEASES_URL), fetchOne(LATEST_RELEASE_URL)]);
      const answers = [list, latest].map((r) => (r.status === "fulfilled" ? r.value : null));
      const body = combineReleaseAnswers(
        answers[0]?.status === 200 ? answers[0].body : null,
        answers[1]?.status === 200 ? answers[1].body : null,
      );
      const checkedAt = new Date().toISOString();
      if (!body) {
        if (answers.some((a) => isRateLimited(a?.status))) {
          pending = null;
          set({
            status: "error",
            error: "GitHub is rate-limiting update checks from this network. Try again later, or log in the GitHub CLI (gh auth login).",
            checkedAt,
          });
          return state;
        }
        const failed = answers.find((a) => a !== null);
        if (failed) throw new Error(`GitHub answered HTTP ${failed.status}`);
        throw list.status === "rejected" ? list.reason : new Error("GitHub didn't answer");
      }
      const update = resolveUpdateFromReleases(body, app.getVersion(), process.platform, arch, { sameVersion: rosetta });
      pending = update;
      if (!update) {
        set({ status: "latest", newVersion: null, releaseUrl: null, checkedAt });
      } else {
        set({
          // No checksum or no signature means nothing to vouch for the download: download it by hand.
          status: update.sha256 && update.signatureUrl ? "available" : "manual",
          newVersion: update.version,
          releaseUrl: releasePageUrl(update.version),
          checkedAt,
        });
      }
    } catch (err) {
      set({ status: "error", error: `Couldn't check for updates: ${message(err)}` });
    }
    return state;
  });

  const installFlight = singleFlight(async () => {
    // What to download comes from the main-process check, never from the UI.
    const update = pending;
    // An unpackaged run (`npm run desktop`) is plain Electron.app: nothing of ours to replace.
    if (!app.isPackaged) throw new Error("Updates install only in the packaged app.");
    if (!update) throw new Error("No update available. Check for updates first.");
    const { sha256, signatureUrl } = update;
    if (!sha256) throw new Error("This update has no checksum to verify; download it from the release page.");
    if (!signatureUrl) throw new Error("This update has no signature to verify; download it from the release page.");
    set({ status: "downloading", percent: 0, error: null });
    const dir = await createUpdateDir();
    currentUpdateDir = dir;
    try {
      const filePath = installerPathIn(dir);
      let last = -1;
      const onProgress = (percent: number) => {
        if (percent !== last) {
          last = percent;
          set({ percent });
        }
      };
      // The signature first: GitHub's sha256 comes from the same release as the download, so it
      // only counts once the key pinned in this app has signed it (for this asset and version).
      let signature: string;
      try {
        signature = await fetchSmallAsset(signatureUrl, null, MAX_SIGNATURE_BYTES);
      } catch (err) {
        const token = err instanceof HttpStatusError && isRateLimited(err.status) ? await deps.getToken() : null;
        if (!token) throw err;
        signature = await fetchSmallAsset(signatureUrl, token, MAX_SIGNATURE_BYTES);
      }
      if (!verifyUpdateSignature({ assetName: update.assetName, version: update.version, sha256 }, signature)) {
        throw new Error("the installer's signature doesn't match this app's signing key, so it wasn't installed");
      }
      try {
        await downloadVerified(update.url, sha256, filePath, null, onProgress);
      } catch (err) {
        // Only a rate-limited download is retried, and only with a token to retry with.
        const token = err instanceof HttpStatusError && isRateLimited(err.status) ? await deps.getToken() : null;
        if (!token) throw err;
        last = -1;
        await downloadVerified(update.url, sha256, filePath, token, onProgress);
      }
      set({ status: "installing", percent: 100 });
      await installUpdate(filePath, sha256);
    } catch (err) {
      currentUpdateDir = null;
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
      set({ status: "error", error: `Update failed: ${message(err)}` });
      throw err;
    }
  });

  // Earlier updates' installers, once the installer that relaunched us is done.
  setTimeout(() => void removeStaleUpdates(app.getPath("temp"), currentUpdateDir), STALE_CLEANUP_DELAY_MS).unref?.();
  // Check soon after launch, then every few hours (not mid-download).
  const autoCheck = () => {
    if (!installFlight.isRunning()) void checkFlight.run();
  };
  setTimeout(autoCheck, FIRST_CHECK_DELAY_MS).unref?.();
  setInterval(autoCheck, CHECK_EVERY_MS).unref?.();

  return {
    state: () => state,
    check: () => (installFlight.isRunning() ? Promise.resolve(state) : checkFlight.run()),
    install: () => installFlight.run(),
    // Under Rosetta there is always something to get by hand, even when the check couldn't run.
    releaseUrl: () => state.releaseUrl ?? (rosetta ? LATEST_RELEASE_PAGE_URL : null),
  };
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
