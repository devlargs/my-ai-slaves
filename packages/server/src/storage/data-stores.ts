import { type FSWatcher, watch } from "node:fs";
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  AccountsFile,
  CloudFile,
  CloudSessionFile,
  type DataFileRecovery,
  formatLocalIso,
  GithubIssuesFile,
  KNOWLEDGE_RETIRED_KEYS,
  KnowledgeFile,
  PlatformAccountsFile,
  PlatformReposFile,
  PlatformSettingsFile,
  PlatformsFile,
  PromptsFile,
  QueueFile,
  RepoSlug,
  ReposFile,
  SettingsFile,
  SshHostsFile,
  Task,
  TaskDiffsFile,
  UsageLimitsFile,
} from "@my-ai-slaves/shared";
import type { z } from "zod";
import { type DataPaths, dataPaths } from "../paths";
import { ActivityLog } from "./activity-log";
import { consoleLogger, freeBackupName, isNotFound, type Logger } from "./fs-utils";
import { JsonStore, type LoadOutcome } from "./json-store";
import { accountsView, type DataFile, type PlatformLayout, reposView, resolvePlatformLayout, settingsView } from "./platform-layout";

export interface DataStores {
  paths: DataPaths;
  /** settings / accounts / repos: seen through this platform's own part when the folder is shared (platform-layout.ts). */
  settings: DataFile<SettingsFile>;
  accounts: DataFile<AccountsFile>;
  repos: DataFile<ReposFile>;
  /** Which platform this is and whether the folder is its own. */
  platform: PlatformLayout;
  queue: JsonStore<QueueFile>;
  /** `.data/prompts.json`: the saved prompt library. */
  prompts: JsonStore<PromptsFile>;
  /** `.data/github-issues.json`: issues already queued per repo, and the last list's ETag. */
  githubIssues: JsonStore<GithubIssuesFile>;
  /** `.data/usage-limits.json`: each account's last reported usage windows. Only written once a run reports some. */
  usageLimits: JsonStore<UsageLimitsFile>;
  activity: ActivityLog;
  /** `.data/cloud.json`: this machine's cloud sync state (machine id, Firebase config, what was synced). */
  cloud: JsonStore<CloudFile>;
  /** `.data/cloud-session.json`: Firebase's saved login. Never served or logged. */
  cloudSession: JsonStore<CloudSessionFile>;
  /** `ssh-hosts.json`: this computer's names for the saved SSH hosts. Only written once one is set. */
  sshHosts: JsonStore<SshHostsFile>;
  /**
   * Called after a file cloud sync covers was saved (settings, accounts, repos, prompts, a repo's
   * prompts). Nothing else is watched, so queue / activity writes cost nothing extra.
   */
  onSyncedChange(listener: () => void): void;
  /**
   * Called when `queue.json` was found changed by someone else: the other computer of a data folder
   * shared through Google Drive / OneDrive (it marked a task finished, queued one…), or a hand edit.
   */
  onQueueChangedElsewhere(listener: () => void): void;
  /**
   * Called with every new `queue.json` before it is written (cloud sync counts this machine's writes in it).
   * One stamper at a time; it runs inside the file's queue, so it must not await the queue store.
   */
  stampQueueWrites(stamp: (queue: QueueFile) => void): void;
  /**
   * Looks at `queue.json` again when the folder says it changed (one `fs.watch` on the data folder: no
   * timer, nothing while idle). Returns a function that stops watching. A folder that can't be watched
   * is fine: the queue is still re-read on every use and when a window becomes the active one.
   */
  watchQueue(): () => void;
  /**
   * Looks at `queue.json` now and a few more times over the next two minutes (a stat each, then nothing):
   * after a take over, a cloud drive can deliver the other computer's last queue change (a draft it
   * saved, a task it queued) a little later, and the folder watcher may not hear it. A new call starts
   * the series again; stopping the watcher stops it.
   */
  recheckQueue(): void;
  /**
   * Copies every file cloud sync can change to `<file>.before-sync-<time>` and lists them under
   * Settings → Repaired data files, so the first sync can be undone by hand.
   */
  backupForSync(): Promise<DataFileRecovery[]>;
  /** `.data/knowledge/<slug>.json`; created blank on first load. */
  knowledge(repoSlug: string): JsonStore<KnowledgeFile>;
  /** `.data/diffs/<task id>.json`: what the task's runs changed. Opened per use: patches can be big, so none stay in memory. */
  taskDiffs(taskId: string): JsonStore<TaskDiffsFile>;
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
  /** This computer's platform (default: process.platform). */
  platform?: NodeJS.Platform;
  /** When `recheckQueue()` looks again, in ms from the call (tests make it short). */
  queueRecheckDelaysMs?: number[];
}

/** A cloud drive usually brings the other computer's change within seconds, sometimes a minute or two. */
const QUEUE_RECHECK_DELAYS_MS = [0, 2_000, 5_000, 15_000, 30_000, 60_000, 120_000];

/** The only entry point to `.data/`. Loads (or creates/recovers) every file and reports what happened. */
export async function openDataStores(
  options: OpenDataStoresOptions,
): Promise<{ stores: DataStores; report: Record<string, LoadOutcome> }> {
  const layout = await resolvePlatformLayout(options.dataDir, options.platform ?? process.platform);
  const paths = dataPaths(options.dataDir, layout.ownDir);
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

  if (layout.record) {
    // A new folder, or a second platform opened it: write down whose it is, so that never changes.
    const platforms = new JsonStore({ file: paths.platforms, schema: PlatformsFile, optional: true, ...common });
    await platforms.load();
    await platforms.update((f) => {
      f.root = layout.root;
    });
  }
  await mkdir(paths.cliConfigDir, { recursive: true });
  await mkdir(paths.knowledgeDir, { recursive: true });

  const sharedSettings = new JsonStore({ file: paths.settings, schema: SettingsFile, ...synced });
  const sharedAccounts = new JsonStore({ file: paths.accounts, schema: AccountsFile, ...synced });
  const sharedRepos = new JsonStore({ file: paths.repos, schema: ReposFile, ...synced });
  let settings: DataFile<SettingsFile> = sharedSettings;
  let accounts: DataFile<AccountsFile> = sharedAccounts;
  let repos: DataFile<ReposFile> = sharedRepos;
  const own = layout.ownDir;
  if (own) {
    const ownFile = <T>(name: string, schema: z.ZodType<T>, extra = {}) =>
      new JsonStore({ file: join(own, name), schema, optional: true, ...common, ...extra });
    settings = settingsView(sharedSettings, ownFile("settings.json", PlatformSettingsFile, synced), layout.here);
    accounts = accountsView(sharedAccounts, ownFile("accounts.json", PlatformAccountsFile));
    repos = reposView(sharedRepos, ownFile("repos.json", PlatformReposFile, synced));
  }
  const queueListeners: (() => void)[] = [];
  let queueStamp: (queue: QueueFile) => void = () => {};
  const queue = new JsonStore({
    file: paths.queue,
    schema: QueueFile,
    ...common,
    beforeWrite: (next) => queueStamp(next),
    // Outside the file's queue, so listeners can read the queue again.
    onExternalChange: () => void setImmediate(() => {
      for (const listener of queueListeners) listener();
    }),
  });
  const prompts = new JsonStore({ file: paths.prompts, schema: PromptsFile, ...synced });
  const githubIssues = new JsonStore({ file: paths.githubIssues, schema: GithubIssuesFile, ...common });
  const usageLimits = new JsonStore({ file: paths.usageLimits, schema: UsageLimitsFile, optional: true, ...common });
  // Cloud sync's own files: only written once you use sync, so a data folder that never did stays as it is.
  const cloud = new JsonStore({ file: paths.cloud, schema: CloudFile, optional: true, ...common });
  const cloudSession = new JsonStore({ file: paths.cloudSession, schema: CloudSessionFile, optional: true, ...common });
  const sshHosts = new JsonStore({ file: paths.sshHosts, schema: SshHostsFile, optional: true, ...common });

  const knowledgeStores = new Map<string, JsonStore<KnowledgeFile>>();
  const knowledge = (repoSlug: string) => {
    const slug = RepoSlug.parse(repoSlug);
    let store = knowledgeStores.get(slug);
    if (!store) {
      store = new JsonStore({
        file: join(paths.knowledgeDir, `${slug}.json`),
        schema: KnowledgeFile,
        defaults: () => ({ repo: slug }),
        retiredKeys: KNOWLEDGE_RETIRED_KEYS,
        ...synced,
      });
      knowledgeStores.set(slug, store);
    }
    return store;
  };

  const taskDiffs = (taskId: string) =>
    new JsonStore({ file: join(paths.diffsDir, `${Task.shape.id.parse(taskId)}.json`), schema: TaskDiffsFile, optional: true, ...common });

  const report: Record<string, LoadOutcome> = {};
  for (const store of [settings, accounts, repos, queue, prompts, githubIssues, usageLimits, cloud, cloudSession, sshHosts]) {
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

  const rereadQueue = () =>
    queue.read().catch((error) => logger.warn(`Couldn't read ${paths.queue} again: ${(error as Error).message}`));
  // A take over: the other computer's activity lines come with (or after) its queue changes.
  const lookAgain = () => Promise.all([rereadQueue(), activity.refresh()]);
  let rechecks: ReturnType<typeof setTimeout>[] = [];
  const stopRechecks = () => {
    for (const timer of rechecks) clearTimeout(timer);
    rechecks = [];
  };
  const recheckQueue = () => {
    stopRechecks();
    for (const delay of options.queueRecheckDelaysMs ?? QUEUE_RECHECK_DELAYS_MS) {
      const timer = setTimeout(() => {
        rechecks = rechecks.filter((t) => t !== timer);
        void lookAgain();
      }, delay);
      timer.unref?.();
      rechecks.push(timer);
    }
  };

  const watchQueue = (): (() => void) => {
    const name = basename(paths.queue);
    let timer: ReturnType<typeof setTimeout> | null = null;
    let watcher: FSWatcher;
    const recheck = () => {
      timer = null;
      void rereadQueue();
    };
    try {
      watcher = watch(paths.root, { persistent: false }, (_event, file) => {
        // Some platforms don't say which file; a cloud drive renames its download into place.
        if (file !== null && basename(String(file)) !== name) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(recheck, 300);
      });
    } catch (error) {
      logger.warn(`Not watching ${paths.root} for queue changes: ${(error as Error).message}`);
      return stopRechecks;
    }
    watcher.on("error", (error) => {
      logger.warn(`Stopped watching ${paths.root} for queue changes: ${error.message}`);
      watcher.close();
    });
    return () => {
      if (timer) clearTimeout(timer);
      stopRechecks();
      watcher.close();
    };
  };

  return {
    stores: {
      paths,
      platform: layout,
      settings,
      accounts,
      repos,
      queue,
      prompts,
      githubIssues,
      usageLimits,
      activity,
      knowledge,
      taskDiffs,
      cloud,
      cloudSession,
      sshHosts,
      recoveries,
      onSyncedChange: (listener) => void syncListeners.push(listener),
      onQueueChangedElsewhere: (listener) => void queueListeners.push(listener),
      stampQueueWrites: (stamp) => {
        queueStamp = stamp;
      },
      watchQueue,
      recheckQueue,
      backupForSync,
    },
    report,
  };
}
