import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import Fastify from "fastify";
import { registerRoutes } from "./http/routes";
import { PROJECT_ROOT, resolveDataDir } from "./paths";
import { createAdapters } from "./providers";
import { registerCsp } from "./security/csp";
import { createRequestGuard } from "./security/request-guard";
import { AccountService } from "./services/account-service";
import { CloudSync } from "./services/cloud/cloud-sync";
import { GITHUB_POLL_CHECK_MS, GithubIssueWatcher } from "./services/github-issues";
import { PromptAssembler } from "./services/prompt-assembler";
import { PromptLibrary } from "./services/prompt-library";
import { QueueService } from "./services/queue-service";
import { checkOnActivation, REACHABILITY_TICK_MS, reachabilityDue } from "./services/reachability-cadence";
import { RepoService } from "./services/repo-service";
import { RepoActions } from "./services/repo-actions";
import { ComposeCommits } from "./services/compose-commits";
import { RepoGit } from "./services/repo-git";
import { ScriptService } from "./services/script-service";
import { TerminalService } from "./services/terminal-service";
import { applySshAliases } from "./services/ssh-hosts";
import { hiddenHere } from "./services/visibility";
import { AttachmentStore } from "./storage/attachment-store";
import { openDataStores } from "./storage/data-stores";
import { NewerDataFileError } from "./storage/json-store";
import { LoginService } from "./login/login-service";
import { RepoWatcher } from "./services/repo-watch";
import { WsHub } from "./ws/hub";

// Started by the desktop app (Electron running as plain Node): the CLIs this server spawns must not
// inherit that, or an Electron-based CLI would start as Node too.
delete process.env.ELECTRON_RUN_AS_NODE;

// SLAVES_PORT lets a second instance (e.g. a test copy on scratch data) run next to yours.
const PORT = Number(process.env.SLAVES_PORT) || 3005;
const HOST = "127.0.0.1"; // never 0.0.0.0
const HMR_PORT = PORT + 1;
const isProduction = process.env.NODE_ENV === "production";
// SLAVES_WEB_DIR: where the built web app sits when this runs bundled inside the desktop app.
const webRoot = process.env.SLAVES_WEB_DIR ? resolve(process.env.SLAVES_WEB_DIR) : join(PROJECT_ROOT, "packages", "web");

// Desktop app: listen for it from the very start, so a desktop app that goes away (or quits) while this
// is still starting doesn't leave it holding the port. Until shutdown() exists nothing has started yet,
// so exiting is all there is to do.
let desktopGone: (reason: string) => void = () => process.exit(0);
let desktopMessage: (message: { type?: string; resumeRunning?: boolean } | null) => void = (m) => {
  if (m?.type === "shutdown") process.exit(0);
};
if (process.send) {
  process.on("disconnect", () => desktopGone("desktop app closed"));
  process.on("message", (message) => desktopMessage(message as { type?: string; resumeRunning?: boolean } | null));
  if (!process.connected) process.exit(0);
}

// ── data + services ─────────────────────────────────────────────────────────
// Activity is appended at most about once a second: a streaming run logs many entries, and each write
// appends their lines in one go. Shutdown writes whatever is still waiting and saves the activity index.
const stores = await openDataStores({ dataDir: resolveDataDir(), activityFlushDelayMs: 1000 }).then(
  (opened) => opened.stores,
  async (error: unknown) => {
    if (!(error instanceof NewerDataFileError)) throw error;
    // Refuse to start rather than replace data a newer build wrote. The desktop app shows this message.
    console.error(`\n${error.message}\n`);
    if (process.send) process.send({ type: "startup-error", message: error.message }, () => process.exit(1));
    else process.exit(1);
    return new Promise<never>(() => {});
  },
);
// This computer's names for saved SSH hosts, before anything runs ssh.
await applySshAliases(stores);
const adapters = createAdapters();
const hub = new WsHub();
const accounts = new AccountService(stores, adapters, hub);
await accounts.loadUsageLimits();
const repos = new RepoService(stores);
const git = new RepoGit();
const attachments = new AttachmentStore(stores.paths.attachmentsDir);
const prompts = new PromptLibrary(stores);
const scripts = new ScriptService(hub);
const terminals = new TerminalService(hub);
const assembler = new PromptAssembler({
  globalBasePrompt: async () => (await stores.settings.read()).basePrompt,
});
const queue = new QueueService({ stores, accounts, repos, git, assembler, adapters, broadcaster: hub, attachments, prompts });
const issues = new GithubIssueWatcher({ stores, repos, queue });
// Mark finished on a task from an issue can comment on and close that issue (the repo's setting).
queue.onTaskFinished((task) => issues.closeIssueOnFinish(task));
// Deleting an account is refused while a task runs on it.
accounts.useTaskLock((accountId) => queue.taskUsingAccount(accountId));
const actions = new RepoActions((repoId) => queue.busyRepoIds().has(repoId));
// Tasks wait for a graph action (pull, rebase…) in their repo, and start once it's done.
queue.useRepoActionLock((repoId) => actions.inFlight(repoId));
actions.onIdle(() => void queue.tick());
const compose = new ComposeCommits({ stores, accounts, adapters, actions, busy: (repoId) => queue.busyRepoIds().has(repoId) });
const logins = new LoginService(stores, accounts, adapters, {
  loginUpdated: (state) => hub.loginUpdated(state),
  onLoggedIn: () => void queue.tick(),
});
// Settings sync through your own Firebase project (only while signed in; the server does all of it).
const cloud = new CloudSync({
  stores,
  accounts,
  repos,
  prompts,
  // Firebase is loaded only when signing in or restoring a saved login, so a signed-out start never loads it.
  storeFactory: async (config, session) => (await import("./services/cloud/firebase-store")).firebaseCloudStore(config, session),
  busyRepoIds: () => queue.busyRepoIds(),
  runningTasks: () => queue.runningTasks(),
  onStatus: (status) => hub.cloudStatus(status),
  // One active machine at a time: locked, nothing new starts here and issues aren't polled.
  onLockChanged: (locked) => {
    // A take over: the other computer's last queue changes (a draft it saved…) may still be on their way
    // through a shared folder's cloud drive. Look again for a little while (the page is told when they land).
    stores.recheckQueue();
    void queue.tick();
    if (!locked) void issues.pollAll();
  },
  // The desktop app shows it as a system notification, only while its window isn't the one in use.
  onNotify: (title, body) => process.send?.({ type: "notify", title, body }),
  // Held (lease being read, catching up) or free again: the queue looks again; issues are polled once free.
  onHoldChanged: (reason) => {
    void queue.tick();
    if (!reason) void issues.pollIfDue();
  },
  onApplied: () => {
    void hub.recheckVisibility(); // a pulled change may hide a repo whose task or scripts are open here
    void accounts.publish();
    void queue.publish();
    void queue.tick();
  },
});
queue.onRunEnded(() => cloud.runEnded());
queue.onRunsChanged(() => cloud.runsChanged());
// Nothing new starts while another machine is active, while this folder's queue waits for its changes, or
// before the lease was read since starting or waking up (holdReason); only the first two refuse edits (423).
queue.useMachineLock(() => cloud.holdReason());
issues.pauseWhile(() => cloud.holdReason() !== null);
hub.onWindowActive((active) => cloud.setWindowActive(active));
// The other computer of a shared data folder changed the queue (marked a task finished, queued one…,
// paused it): show it here. Nothing is started from this, so two computers don't race for one pending task.
stores.onQueueChangedElsewhere(() => {
  void queue.queueChangedElsewhere();
  cloud.queueChanged(); // the other computer's queue changes arrived: done waiting for them?
});
const stopWatchingQueue = stores.watchQueue();
// A cloud drive may not tell the folder watcher: look again whenever a window comes to the front.
hub.onWindowFocus(() => {
  void stores.queue.read().catch(() => {});
  void stores.activity.refresh(); // and the activity it logged (History, Stats)
});
// An open commit graph refreshes on its own when the repo changes outside the app (a terminal, an editor's git).
const repoWatcher = new RepoWatcher((id) => repos.get(id), (id) => hub.repoChanged(id));
hub.setSources({
  watchRepo: (repoId) => repoWatcher.acquire(repoId),
  cloudStatus: () => cloud.status(),
  listQueue: () => queue.list(),
  queuePaused: () => queue.isPaused(),
  listAccounts: () => accounts.list(),
  replay: (taskId) => queue.replayForView(taskId),
  scriptRuns: (repoId) => scripts.replay(repoId),
  terminals,
  locked: () => cloud.lockedReason() !== null,
  taskShown: (taskId) => queue.isShown(taskId),
  repoShown: async (repoId) => {
    const repo = (await repos.list()).find((r) => r.id === repoId);
    return !repo || !hiddenHere(repo);
  },
});

// ── http ────────────────────────────────────────────────────────────────────
const app = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 }); // attachments have their own 20 MB limit
app.addHook("onRequest", createRequestGuard(PORT)); // before everything else, including Vite and /ws
if (isProduction) registerCsp(app, PORT); // the built page and its assets; Vite's dev server needs inline scripts
await app.register(fastifyWebsocket);
app.register(async (scope) => {
  scope.get("/ws", { websocket: true }, (socket) => hub.handle(socket));
});
registerRoutes(app, {
  stores,
  accounts,
  repos,
  queue,
  assembler,
  adapters,
  logins,
  attachments,
  prompts,
  git,
  actions,
  compose,
  scripts,
  terminals,
  issues,
  cloud,
  visibilityChanged: () => hub.recheckVisibility(),
});

let closeVite: (() => Promise<void>) | null = null;
if (isProduction) {
  await app.register(fastifyStatic, { root: join(webRoot, "dist"), wildcard: false });
  const indexHtml = await readFile(join(webRoot, "dist", "index.html"), "utf8").catch(() => null);
  app.setNotFoundHandler((req, reply) => {
    if (req.method === "GET" && indexHtml && !req.url.startsWith("/api")) return reply.type("text/html").send(indexHtml);
    return reply.code(404).send({ error: "Not found" });
  });
} else {
  const { createServer } = await import("vite");
  const middie = (await import("@fastify/middie")).default;
  await app.register(middie);
  const vite = await createServer({
    root: webRoot,
    configFile: join(webRoot, "vite.config.ts"),
    appType: "spa",
    server: { middlewareMode: true, hmr: { port: HMR_PORT, host: "localhost" } },
  });
  closeVite = () => vite.close();
  app.use((req, res, next) => {
    const url = req.url ?? "";
    if (url.startsWith("/api") || url === "/ws" || url.startsWith("/ws?")) return next();
    vite.middlewares(req, res, next);
  });
}

try {
  await app.listen({ host: HOST, port: PORT });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
    console.error(`\nPort ${PORT} is already in use. Is My AI Slaves already running?\n`);
    // The desktop app shows its own message for this; wait for it to arrive before exiting.
    if (process.send) process.send({ type: "port-in-use", port: PORT }, () => process.exit(1));
    else process.exit(1);
    await new Promise(() => {});
  }
  throw error;
}

// Whether this machine starts locked (another one is active) is known before the queue starts anything.
await cloud.prepare();
await queue.init();
// Reachability of every shown repo (SSH hosts can come and go): now, then every minute while the app is
// in use or a repo is unreachable, every 5 minutes otherwise (so an idle app doesn't keep contacting hosts).
let lastReachabilityCheck: number | null = null;
let anyUnreachable = false;
let windowActive = false;
const checkReachability = () => {
  lastReachabilityCheck = Date.now();
  void repos.checkAll().then(
    (unreachable) => {
      anyUnreachable = unreachable;
    },
    () => {},
  );
};
checkReachability();
const availabilityTimer = setInterval(() => {
  if (reachabilityDue({ now: Date.now(), lastCheck: lastReachabilityCheck, active: windowActive, anyUnreachable })) checkReachability();
}, REACHABILITY_TICK_MS);
availabilityTimer.unref();
hub.onWindowActive((active) => {
  windowActive = active;
  if (active && checkOnActivation(Date.now(), lastReachabilityCheck)) checkReachability();
});
// New GitHub issues → queued tasks, only while the app is open and Settings allows it, every
// githubIssuePollMinutes (checked twice a minute, so a changed interval applies without a restart).
void issues.pollAll();
const issuesTimer = setInterval(() => void issues.pollIfDue(), GITHUB_POLL_CHECK_MS);
issuesTimer.unref();
void accounts.checkAll().then(() => queue.tick()); // fresh login status + emails
void cloud.init(); // signs in again with the saved Firebase login, if any

console.log(`
  My AI Slaves is running ${isProduction ? "" : "(dev)"}

  Open: http://localhost:${PORT}

  Data: ${stores.paths.root}
`);

let shuttingDown = false;
async function shutdown(signal: string, opts: { resume?: boolean; exitCode?: number } = {}) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal}: stopping. Running tasks will show as interrupted next time.`);
  logins.closeAll();
  clearInterval(issuesTimer);
  clearInterval(availabilityTimer);
  stopWatchingQueue();
  repoWatcher.closeAll();
  // Runs, scripts and terminals together: a slow run must not hold the others up until the desktop app's force-kill.
  // Both before cloud sync, so nothing it waits on may keep them running after the app is gone.
  await Promise.all([queue.shutdown(opts).catch(() => {}), scripts.stopAll().catch(() => {}), terminals.stopAll(), compose.stopAll()]);
  await cloud.shutdown().catch(() => {});
  await closeVite?.().catch(() => {});
  await app.close().catch(() => {});
  process.exit(opts.exitCode ?? 0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
// The terminal running it closed (on Windows also its console window); Ctrl+Break on Windows.
process.on("SIGHUP", () => void shutdown("SIGHUP"));
if (process.platform === "win32") process.on("SIGBREAK", () => void shutdown("SIGBREAK"));
// An error nothing handled: log it, then stop what this server started instead of orphaning it.
const crashed = (error: unknown) => {
  console.error("\nUnexpected error:", error);
  if (shuttingDown) process.exit(1);
  void shutdown("crash", { exitCode: 1 });
};
process.on("uncaughtException", crashed);
process.on("unhandledRejection", crashed);

// Desktop app: tell it where to load the UI from, stop cleanly when it quits (Windows has no
// SIGTERM to catch), and never outlive it if it crashes.
if (process.send) {
  desktopMessage = (m) => {
    // `resumeRunning`: quitting for "Update and restart", so running tasks run again on the next start.
    if (m?.type === "shutdown") void shutdown(m.resumeRunning ? "update" : "quit", { resume: m.resumeRunning === true });
    // The computer woke from sleep: another machine may have taken over meanwhile. Read the lease again first.
    if (m?.type === "resume") cloud.resumed();
  };
  desktopGone = (reason) => void shutdown(reason);
  if (!process.connected) void shutdown("desktop app closed");
  else process.send({ type: "ready", port: PORT, dataDir: stores.paths.root });
}
