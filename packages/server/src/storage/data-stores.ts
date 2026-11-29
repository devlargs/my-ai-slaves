import { copyFile, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  AccountsFile,
  CloudFile,
  CloudSessionFile,
  type DataFileRecovery,
  formatLocalIso,
  GithubIssuesFile,
  KnowledgeFile,
  PromptsFile,
  QueueFile,
  RepoSlug,
  ReposFile,
  SettingsFile,
} from "@my-ai-slaves/shared";
import { type DataPaths, dataPaths } from "../paths";
import { ActivityLog } from "./activity-log";
import { consoleLogger, freeBackupName, isNotFound, type Logger } from "./fs-utils";
import { JsonStore, type LoadOutcome } from "./json-store";

export interface DataStores {
  paths: DataPaths;
  settings: JsonStore<SettingsFile>;
  accounts: JsonStore<AccountsFile>;
  repos: JsonStore<ReposFile>;
  queue: JsonStore<QueueFile>;
  /** `.data/prompts.json`: the saved prompt library. */
  prompts: JsonStore<PromptsFile>;
  /** `.data/github-issues.json`: issues already queued per repo, and the last list's ETag. */
  githubIssues: JsonStore<GithubIssuesFile>;
  activity: ActivityLog;
  /** `.data/cloud.json`: this machine's cloud sync state (machine id, Firebase config, what was synced). */
  cloud: JsonStore<CloudFile>;
  /** `.data/cloud-session.json`: Firebase's saved login. Never served or logged. */
  cloudSession: JsonStore<CloudSessionFile>;
  /**
   * Called after a file cloud sync covers was saved (settings, accounts, repos, prompts, a repo's
   * prompts). Nothing else is watched, so queue / activity writes cost nothing extra.
   */
  onSyncedChange(listener: () => void): void;
  /**
   * Copies every file cloud sync can change to `<file>.before-sync-<time>` and lists them under
   * Settings → Repaired data files, so the first sync can be undone by hand.
   */
  backupForSync(): Promise<DataFileRecovery[]>;
  /** `.data/knowledge/<slug>.json`; created blank on first load. */
  knowledge(repoSlug: string): JsonStore<KnowledgeFile>;
  /** Files backed up and repaired since the server started (oldest first), shown on the Settings page. */
  recoveries: DataFileRecovery[];
}

export interface OpenDataStoresOptions {
  dataDir: string;
  logger?: Logger;
  now?: () => Date;
  activityMaxBytes?: number;
  /** See `ActivityLogOptions.flushDelayMs`. */
  activityFlushDelayMs?: number;
}

/** The only entry point to `.data/`. Loads (or creates/recovers) every file and reports what happened. */
export async function openDataStores(
  options: OpenDataStoresOptions,
): Promise<{ stores: DataStores; report: Record<string, LoadOutcome> }> {
  const paths = dataPaths(options.dataDir);
  const logger = options.logger ?? consoleLogger;
  const recoveries: DataFileRecovery[] = [];
  const common = { logger, now: options.now, onRecovery: (r: DataFileRecovery) => void recoveries.push(r) };
  const syncListeners: (() => void)[] = [];
  const synced = {
    ...common,
    onUpdate: () => {
      for (const listener of syncListeners) listener();
    },
  };

  await mkdir(paths.cliConfigDir, { recursive: true });
  await mkdir(paths.knowledgeDir, { recursive: true });

  const settings = new JsonStore({ file: paths.settings, schema: SettingsFile, ...synced });
  const accounts = new JsonStore({ file: paths.accounts, schema: AccountsFile, ...synced });
  const repos = new JsonStore({ file: paths.repos, schema: ReposFile, ...synced });
  const queue = new JsonStore({ file: paths.queue, schema: QueueFile, ...common });
  const prompts = new JsonStore({ file: paths.prompts, schema: PromptsFile, ...synced });
  const githubIssues = new JsonStore({ file: paths.githubIssues, schema: GithubIssuesFile, ...common });
  // Cloud sync's own files: only written once you use sync, so a data folder that never did stays as it is.
  const cloud = new JsonStore({ file: paths.cloud, schema: CloudFile, optional: true, ...common });
  const cloudSession = new JsonStore({ file: paths.cloudSession, schema: CloudSessionFile, optional: true, ...common });

  const knowledgeStores = new Map<string, JsonStore<KnowledgeFile>>();
  const knowledge = (repoSlug: string) => {
    const slug = RepoSlug.parse(repoSlug);
    let store = knowledgeStores.get(slug);
    if (!store) {
      store = new JsonStore({
        file: join(paths.knowledgeDir, `${slug}.json`),
        schema: KnowledgeFile,
        defaults: () => ({ repo: slug }),
        ...synced,
      });
      knowledgeStores.set(slug, store);
    }
    return store;
  };

  const report: Record<string, LoadOutcome> = {};
  for (const store of [settings, accounts, repos, queue, prompts, githubIssues, cloud, cloudSession]) {
    report[store.file] = await store.load();
  }

  for (const name of await readdir(paths.knowledgeDir)) {
    const slug = name.endsWith(".json") ? name.slice(0, -".json".length) : null;
    if (!slug || !RepoSlug.safeParse(slug).success) continue;
    const store = knowledge(slug);
    report[store.file] = await store.load();
  }

  const activity = new ActivityLog({
    dir: paths.activityDir,
    maxBytes: options.activityMaxBytes,
    flushDelayMs: options.activityFlushDelayMs,
    ...common,
  });
  await activity.init();

  const now = options.now ?? (() => new Date());
  const backupForSync = async (): Promise<DataFileRecovery[]> => {
    const files = [paths.settings, paths.accounts, paths.repos, paths.prompts];
    for (const name of await readdir(paths.knowledgeDir)) if (name.endsWith(".json")) files.push(join(paths.knowledgeDir, name));
    const made: DataFileRecovery[] = [];
    for (const file of files) {
      const backup = await freeBackupName(file, "before-sync", now());
      try {
        await copyFile(file, backup);
      } catch (error) {
        if (isNotFound(error)) continue;
        throw error;
      }
      const recovery: DataFileRecovery = {
        file,
        outcome: "backup",
        backup,
        reason: "Copied before the first cloud sync on this machine.",
        dropped: [],
        at: formatLocalIso(now()),
      };
      recoveries.push(recovery);
      made.push(recovery);
    }
    return made;
  };

  return {
    stores: {
      paths,
      settings,
      accounts,
      repos,
      queue,
      prompts,
      githubIssues,
      activity,
      knowledge,
      cloud,
      cloudSession,
      recoveries,
      onSyncedChange: (listener) => void syncListeners.push(listener),
      backupForSync,
    },
    report,
  };
}
