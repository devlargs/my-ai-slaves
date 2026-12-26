import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Repo root (packages/server/src → ../../..). */
export const PROJECT_ROOT = resolve(fileURLToPath(new URL("../../../", import.meta.url)));

/** `.data/` at the project root, or `SLAVES_DATA_DIR` if set (used by tests and demos). */
export function resolveDataDir(): string {
  const override = process.env.SLAVES_DATA_DIR;
  return override ? resolve(override) : join(PROJECT_ROOT, ".data");
}

/**
 * `ownDir`: `.data/<platform>/` when this computer's platform isn't the data folder's own (one folder
 * shared by a Mac and a PC): its cloud sync files and CLI logins live there instead (platform-layout.ts).
 */
export function dataPaths(dataDir: string, ownDir: string | null = null) {
  const own = ownDir ?? dataDir;
  return {
    root: dataDir,
    settings: join(dataDir, "settings.json"),
    accounts: join(dataDir, "accounts.json"),
    repos: join(dataDir, "repos.json"),
    queue: join(dataDir, "queue.json"),
    prompts: join(dataDir, "prompts.json"),
    /** Issues already queued per repo + the last issue list's ETag. */
    githubIssues: join(dataDir, "github-issues.json"),
    /** The last 5-hour / weekly usage each account's runs reported (never synced). */
    usageLimits: join(dataDir, "usage-limits.json"),
    /** Cloud sync: this machine's id, the Firebase config and what was last synced. */
    cloud: join(own, "cloud.json"),
    /** Firebase's saved login (refresh token): never read into logs or responses. */
    cloudSession: join(own, "cloud-session.json"),
    /** What saved SSH hosts are called in this computer's ~/.ssh/config (never synced). */
    sshHosts: join(own, "ssh-hosts.json"),
    /** Which platform the folder is (written once a second platform opens it). */
    platforms: join(dataDir, "platforms.json"),
    /** This platform's own part of a shared folder, or null when the folder is this platform's. */
    ownDir,
    knowledgeDir: join(dataDir, "knowledge"),
    activityDir: join(dataDir, "activity"),
    /** What each task's runs changed: `<task id>.json`. */
    diffsDir: join(dataDir, "diffs"),
    cliConfigDir: join(own, "cli-config"),
    attachmentsDir: join(dataDir, "attachments"),
  };
}
export type DataPaths = ReturnType<typeof dataPaths>;
