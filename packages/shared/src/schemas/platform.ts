import { z } from "zod";
import { AccountStatus } from "./accounts";
import { Timestamp } from "./common";

/**
 * One data folder can be shared by a Mac and a PC (a folder on Google Drive, OneDrive, iCloud…).
 * What only makes sense on one computer (its repo paths, CLI commands, subscription logins and their
 * status, its cloud sync id and Firebase login) is kept per platform:
 *
 *   .data/                 the platform that used the folder first (its files, exactly as before)
 *   .data/windows/         a PC's own part, when the folder came from a Mac (or `mac/`, `linux/`)
 *     repos.json           its repo paths          (PlatformReposFile)
 *     accounts.json        its subscriptions' status (PlatformAccountsFile)
 *     settings.json        its CLI commands         (PlatformSettingsFile)
 *     cloud.json, cloud-session.json, cli-config/<account>/   as in .data/
 *
 * Everything else (the queue, history, prompts, settings, the repo and account lists) is shared.
 */
export const PLATFORM_KEYS = ["mac", "windows", "linux"] as const;
export const PlatformKey = z.enum(PLATFORM_KEYS);
export type PlatformKey = z.infer<typeof PlatformKey>;

export function platformKey(platform: string): PlatformKey {
  if (platform === "darwin") return "mac";
  if (platform === "win32") return "windows";
  return "linux";
}

/** `.data/platforms.json`: which platform's files are the folder's own (written when a new folder is created, or for an older one once a second platform opens it). */
export const PlatformsFile = z.object({
  root: PlatformKey.nullable().default(null),
});
export type PlatformsFile = z.infer<typeof PlatformsFile>;

/** `.data/<platform>/repos.json`: this platform's path for each local repo (repo id → path). */
export const PlatformReposFile = z.object({
  paths: z.record(z.string(), z.string().min(1)).default({}),
});
export type PlatformReposFile = z.infer<typeof PlatformReposFile>;

export const PlatformAccountState = z.object({
  status: AccountStatus.default("unknown"),
  limitedUntil: Timestamp.nullable().default(null),
  lastLimitReason: z.string().nullable().default(null),
});
export type PlatformAccountState = z.infer<typeof PlatformAccountState>;

/** `.data/<platform>/accounts.json`: each subscription's login / limit status on this platform. */
export const PlatformAccountsFile = z.object({
  accounts: z.record(z.string(), PlatformAccountState).default({}),
});
export type PlatformAccountsFile = z.infer<typeof PlatformAccountsFile>;

/** `.data/<platform>/settings.json`: the CLI commands on this platform (null = the default command). */
export const PlatformSettingsFile = z.object({
  binaries: z
    .object({
      "claude-code": z.string().min(1).nullable().default(null),
      "cursor-agent": z.string().min(1).nullable().default(null),
      /** No default: older files load unchanged. */
      antigravity: z.string().min(1).nullable().optional(),
    })
    .default({ "claude-code": null, "cursor-agent": null }),
});
export type PlatformSettingsFile = z.infer<typeof PlatformSettingsFile>;

/**
 * `ssh-hosts.json` (next to this computer's cloud.json: `.data/` or `.data/<platform>/`): what a repo's or
 * subscription's SSH host is called in this computer's ~/.ssh/config, when it differs. The host saved on
 * a repo is the alias of the computer that added it (`dev` on the Mac); the PC may know the same server
 * as `tinsel.dev`. Shared alias → this computer's alias. Never synced; only written once you set one.
 */
export const SshHostsFile = z.object({
  aliases: z.record(z.string(), z.string().min(1)).default({}),
});
export type SshHostsFile = z.infer<typeof SshHostsFile>;
