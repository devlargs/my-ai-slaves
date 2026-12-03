import { SIGNATURE_SUFFIX } from "./signature";
import { isNewerVersion, isSameVersion } from "./version";

// Reading GitHub's releases: which asset to install, where it
// may be downloaded from, and the checksum to verify it against. Pure
// (test/updater.test.ts).

export const REPO = "devlargs/my-ai-slaves";
/**
 * The newest releases, newest first, and the one GitHub marks latest. A check
 * reads both and takes the highest version in either: each can lag behind a
 * newly published release for hours (the list was seen leaving out a release
 * that /releases/latest already returned, and the other way round), which left
 * "Check for updates" saying "up to date".
 */
export const RECENT_RELEASES_URL = `https://api.github.com/repos/${REPO}/releases?per_page=20`;
export const LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

/**
 * The releases to pick from: the list's entries plus the latest release, from
 * whichever answers came back (null for one that failed). Null when neither did.
 */
export function combineReleaseAnswers(list: unknown, latest: unknown): unknown[] | null {
  const releases: unknown[] = Array.isArray(list) ? [...list] : [];
  if (typeof latest === "object" && latest !== null && !Array.isArray(latest)) releases.push(latest);
  return Array.isArray(list) || releases.length > 0 ? releases : null;
}
/** Asset downloads go through the API, which serves a public repo's assets without a token. */
const ASSET_API_PREFIX = `https://api.github.com/repos/${REPO}/releases/assets/`;

export interface ReleaseAsset {
  name: string;
  /** API URL of the asset: `…/releases/assets/<id>`. */
  url?: string;
  digest?: string;
}

/**
 * True when this is the Intel build running through Rosetta on an Apple Silicon
 * Mac. It works, but every click, keystroke and page is many times slower (the
 * whole app, V8's compiled JavaScript included, is translated on the fly).
 * `translated` is Electron's `app.runningUnderARM64Translation`.
 */
export function isIntelBuildOnAppleSilicon(platform: NodeJS.Platform, arch: string, translated: boolean): boolean {
  return platform === "darwin" && arch === "x64" && translated;
}

/**
 * The CPU to pick a download for. Not simply `process.arch`: under Rosetta that
 * says "x64" on an Apple Silicon Mac, so going by it kept every update on the
 * Intel build, however many releases went by.
 */
export function machineArch(platform: NodeJS.Platform, arch: string, translated: boolean): string {
  return isIntelBuildOnAppleSilicon(platform, arch, translated) ? "arm64" : arch;
}

/** Where to download a build by hand. */
export const LATEST_RELEASE_PAGE_URL = `https://github.com/${REPO}/releases/latest`;

/**
 * Picks the release asset this machine should install: the NSIS `.exe` on
 * Windows, or the DMG built for this CPU on macOS (the release ships one per
 * arch, named `…-arm64.dmg` / `…-x64.dmg`). Anything else gets no update.
 */
export function pickUpdateAsset(assets: unknown, platform: NodeJS.Platform, arch: string): ReleaseAsset | null {
  if (!Array.isArray(assets)) return null;
  const named = assets.filter(
    (a): a is ReleaseAsset => typeof a?.name === "string" && !a.name.endsWith(".blockmap"),
  );
  if (platform === "win32") return named.find((a) => a.name.endsWith(".exe")) ?? null;
  if (platform === "darwin") return named.find((a) => a.name.endsWith(`-${arch}.dmg`)) ?? null;
  return null;
}

/** Hosts a download may touch: the API, then the storage it redirects to. */
const UPDATE_HOST_ALLOWLIST = new Set([
  "api.github.com",
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

/** Every hop of the download, redirects included, must pass this. */
export function isAllowedUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && UPDATE_HOST_ALLOWLIST.has(parsed.hostname);
  } catch {
    return false;
  }
}

/** Only the GitHub API ever gets the token, never the storage host a download redirects to. */
/**
 * GitHub's answer when unauthenticated requests are rate-limited (60 an hour per IP). Only then
 * does the updater retry with the user's token: the repo is public, so it is otherwise not sent.
 */
export function isRateLimited(status: number | undefined): boolean {
  return status === 403 || status === 429;
}

export function sendsToken(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && parsed.hostname === "api.github.com";
  } catch {
    return false;
  }
}

/**
 * An update the main process has checked and will download. The web UI only
 * ever sees the version; the URL and checksum stay in the main process.
 */
export interface PendingUpdate {
  version: string;
  /** The installer asset's name, which its signature covers. */
  assetName: string;
  url: string;
  /**
   * Lowercase hex sha256 the download must match, or null when GitHub gave
   * none. Such an update is offered for manual download only, never installed.
   */
  sha256: string | null;
  /**
   * API URL of the installer's `.sig` asset, or null when the release has none.
   * Without one the update is offered for manual download only: the sha256 comes
   * from the same release metadata as the download, so only the signature (made
   * with the key pinned in signature.ts) shows the installer is genuine.
   */
  signatureUrl: string | null;
}

/** The hex sha256 from a GitHub asset digest ("sha256:<64 hex>"), or null. */
export function parseSha256Digest(digest: unknown): string | null {
  if (typeof digest !== "string") return null;
  const match = /^sha256:([0-9a-f]{64})$/i.exec(digest.trim());
  return match ? match[1]!.toLowerCase() : null;
}

/** The API URL of `<assetName>.sig` in the same release, or null when there is none (or it isn't this repo's). */
export function signatureAssetUrl(assets: unknown, assetName: string): string | null {
  if (!Array.isArray(assets)) return null;
  const sig = assets.find((a) => a?.name === `${assetName}${SIGNATURE_SUFFIX}`) as ReleaseAsset | undefined;
  const url = sig?.url;
  return typeof url === "string" && url.startsWith(ASSET_API_PREFIX) && isAllowedUpdateUrl(url) ? url : null;
}

/** The GitHub page of a release, for downloading it by hand. */
export function releasePageUrl(version: string): string {
  return `https://github.com/${REPO}/releases/tag/v${encodeURIComponent(version)}`;
}

/**
 * The update to offer from the latest-release JSON, or null when there is none
 * for this machine: not newer than `currentVersion`, no asset for this
 * platform/arch, or an asset URL that isn't this repo's.
 *
 * `arch` is the CPU the download is for (see `machineArch`). With
 * `sameVersion`, the latest release is offered even when this copy already has
 * that version: for a copy built for the wrong CPU, whose fix is the same
 * version built for the right one.
 */
export function resolveUpdate(
  release: unknown,
  currentVersion: string,
  platform: NodeJS.Platform,
  arch: string,
  options: { sameVersion?: boolean } = {},
): PendingUpdate | null {
  if (typeof release !== "object" || release === null) return null;
  const { tag_name, assets } = release as { tag_name?: unknown; assets?: unknown };
  const latest = (typeof tag_name === "string" ? tag_name : "").replace(/^v/, "");
  const wanted = isNewerVersion(latest, currentVersion) || (options.sameVersion === true && isSameVersion(latest, currentVersion));
  if (!wanted) return null;
  const asset = pickUpdateAsset(assets, platform, arch);
  const url = asset?.url;
  if (!asset || !url?.startsWith(ASSET_API_PREFIX) || !isAllowedUpdateUrl(url)) return null;
  return {
    version: latest,
    assetName: asset.name,
    url,
    // GitHub publishes a sha256 digest per release asset
    sha256: parseSha256Digest(asset.digest),
    signatureUrl: signatureAssetUrl(assets, asset.name),
  };
}

/**
 * The update to offer from a list of releases (GitHub's /releases answer): the
 * highest published, non-prerelease version that resolveUpdate accepts for this
 * machine. Drafts (visible with the owner's token while CI uploads the
 * installers) and pre-releases are skipped. Null when none qualifies.
 */
export function resolveUpdateFromReleases(
  releases: unknown,
  currentVersion: string,
  platform: NodeJS.Platform,
  arch: string,
  options: { sameVersion?: boolean } = {},
): PendingUpdate | null {
  if (!Array.isArray(releases)) return null;
  let best: PendingUpdate | null = null;
  for (const release of releases) {
    if (typeof release !== "object" || release === null) continue;
    const { draft, prerelease } = release as { draft?: unknown; prerelease?: unknown };
    if (draft === true || prerelease === true) continue;
    const update = resolveUpdate(release, currentVersion, platform, arch, options);
    if (update && (!best || isNewerVersion(update.version, best.version))) best = update;
  }
  return best;
}
