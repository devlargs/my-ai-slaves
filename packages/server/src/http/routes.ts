import {
  ATTACHMENT_LIMITS,
  CloudChoiceRequest,
  CloudConfigRequest,
  CloudSignInRequest,
  CreateAccountRequest,
  CreatePromptRequest,
  CreateRepoPromptRequest,
  CreateTaskRequest,
  type DataFolderUsage,
  DiscardRequest,
  PauseQueueRequest,
  BacklogTaskRequest,
  PinTaskRequest,
  PauseTaskRequest,
  GitBranchRequest,
  GitCommitRequest,
  GitPathsRequest,
  GitPullRequest,
  GitRefAction,
  LoginCodeRequest,
  NO_REPO,
  PREVIEWABLE_IMAGE_TYPES,
  PromptPreviewRequest,
  type RepoPrompt,
  RegisterRepoRequest,
  ReorderRequest,
  ReplyRequest,
  ScriptRequest,
  TerminalStartRequest,
  SetLabelColorRequest,
  SetRepoPathRequest,
  SettingsFile,
  SetSshHostRequest,
  SetVisibilityRequest,
  UpdatePromptRequest,
  UpdateRepoPromptRequest,
  UpdateRepoRequest,
  promptHasContent,
} from "@my-ai-slaves/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AdapterRegistry } from "../providers";
import type { AccountService } from "../services/account-service";
import type { CloudSync } from "../services/cloud/cloud-sync";
import { AvatarProxy } from "../services/avatar-proxy";
import { badRequest, conflict, HttpError, notFound } from "../services/common";
import { CommandError } from "../services/git";
import type { GithubIssueWatcher } from "../services/github-issues";
import { EmptyMessageError, type PromptAssembler } from "../services/prompt-assembler";
import { listRemoteHosts } from "../remote/hosts";
import type { PromptLibrary } from "../services/prompt-library";
import type { QueueService } from "../services/queue-service";
import type { RepoActions } from "../services/repo-actions";
import { ComposeCommits } from "../services/compose-commits";
import type { RepoGit } from "../services/repo-git";
import { identityOf, noRepo } from "../services/queue-service";
import type { RepoService } from "../services/repo-service";
import { listRepoSkills } from "../services/repo-skills";
import { readSshHosts, setSshAlias } from "../services/ssh-hosts";
import type { ScriptService } from "../services/script-service";
import type { TerminalService } from "../services/terminal-service";
import { saveSettings } from "../services/settings";
import { hiddenHere, readHidden, readVisibility, shownUsage, tasksOnHiddenExtraRepos } from "../services/visibility";
import { AttachmentError, type AttachmentStore } from "../storage/attachment-store";
import type { DataStores } from "../storage/data-stores";
import { measureDataFolder } from "../storage/data-usage";
import type { LoginService } from "../login/login-service";
import { changesAnything } from "./lock-guard";

export interface RouteDeps {
  stores: DataStores;
  accounts: AccountService;
  repos: RepoService;
  queue: QueueService;
  assembler: PromptAssembler;
  adapters: AdapterRegistry;
  logins: LoginService;
  attachments: AttachmentStore;
  prompts: PromptLibrary;
  git: RepoGit;
  actions: RepoActions;
  scripts: ScriptService;
  terminals: TerminalService;
  /** GitHub issues → queued tasks. */
  issues: GithubIssueWatcher;
  /** Settings sync through Firebase (all Firebase traffic is the server's). */
  cloud: CloudSync;
  /** A repo or subscription was hidden or shown: the WS hub closes views open on what is now hidden. */
  visibilityChanged?: () => Promise<void>;
  /** "Compose commits with AI" runs; defaults to one on these deps (index.ts passes its own, to stop it on quit). */
  compose?: ComposeCommits;
  /** Commit-graph avatars; defaults to one that asks GitHub, then Gravatar. */
  avatars?: AvatarProxy;
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw badRequest(`Invalid request: ${issue?.path.join(".") || "body"}: ${issue?.message}`);
  }
  return result.data;
}

const params = (req: { params: unknown }) => req.params as { id: string };

export function registerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { stores, accounts, repos, queue, assembler, logins, attachments, prompts, git, actions, scripts, terminals, issues, cloud } = deps;
  const avatars = deps.avatars ?? new AvatarProxy();
  const compose =
    deps.compose ?? new ComposeCommits({ stores, accounts, adapters: deps.adapters, actions, busy: (id) => queue.busyRepoIds().has(id) });

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message });
    if (error instanceof EmptyMessageError) return reply.code(400).send({ error: error.message });
    if (error instanceof AttachmentError) return reply.code(error.status).send({ error: error.message });
    if (error instanceof CommandError) return reply.code(500).send({ error: error.message });
    if (error instanceof z.ZodError) {
      return reply.code(400).send({ error: error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    }
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (error as Error).message });
    console.error(error);
    return reply.code(500).send({ error: (error as Error).message || "Internal error" });
  });

  // Another machine is the active one (cloud sync): nothing changes here until you take over.
  // Signed out, `lockedReason` is always null: no lease is read and nothing is refused.
  app.addHook("onRequest", async (req, reply) => {
    // The matched route, not the raw URL: the router decodes the path (`/%61pi/…` runs an /api route).
    if (!changesAnything(req.method, req.url, req.routeOptions.url)) return;
    const reason = cloud.lockedReason();
    if (reason) return reply.code(423).send({ error: reason, locked: true });
  });

  // Hidden repos, their tasks and hidden subscriptions (Settings → Security) don't exist for the page:
  // every route that takes a repo, task, account or login id answers 404 for them (one hook, so a new route can't forget it).
  app.addHook("preHandler", async (req) => {
    const route = req.routeOptions.url ?? "";
    const id = (req.params as { id?: string } | undefined)?.id;
    if (!id) return;
    // A task with no repository still gets your personal skills in the composer's `/` menu.
    if (id === NO_REPO && route === "/api/repos/:id/skills") return;
    if (route === "/api/repos/:id" || route.startsWith("/api/repos/:id/")) await repos.getShown(id);
    else if (route.startsWith("/api/tasks/:id/") && !(await queue.isShown(id))) throw notFound(`Task "${id}" is not in the queue or History.`);
    else if (route === "/api/accounts/:id" || route.startsWith("/api/accounts/:id/")) await accounts.getShown(id);
    else if (route === "/api/logins/:id" || route.startsWith("/api/logins/:id/")) {
      const accountId = logins.accountOf(id);
      if (accountId && (await accounts.get(accountId).catch(() => null))?.hidden) throw notFound("That login session has ended. Start a new one.");
    }
  });

  app.get("/api/session", async () => ({ ok: true, dataDir: stores.paths.root }));

  app.get("/api/data/recoveries", () => stores.recoveries);

  // Settings → Desktop app: how much the data folder uses. Measured on request only; one walk at a time.
  let measuring: Promise<DataFolderUsage> | null = null;
  app.get("/api/data/usage", () => {
    measuring ??= measureDataFolder(stores.paths.root).finally(() => {
      measuring = null;
    });
    return measuring;
  });

  // ── settings ──────────────────────────────────────────────────────────────
  app.get("/api/settings", () => stores.settings.read());
  app.put("/api/settings", async (req) => {
    const body = parseBody(SettingsFile.omit({ updatedAt: true }), req.body);
    const wasPolling = (await stores.settings.read()).githubIssuePolling;
    // A default that was just deleted falls back to your git config.
    const saved = await saveSettings(stores, body);
    void queue.tick(); // concurrency may have changed
    if (!wasPolling && saved.githubIssuePolling) void issues.pollAll();
    return saved;
  });

  // ── cloud sync (Account → Cloud sync) ──────────────────────────────────────
  // The page only talks to these; the server does every Firebase request. The password is passed
  // to Firebase Auth once and never stored or logged; the saved login (cloud-session.json) is never served.
  app.get("/api/cloud/status", () => cloud.status());
  app.put("/api/cloud/config", async (req) => cloud.setConfig(parseBody(CloudConfigRequest, req.body)));
  app.post("/api/cloud/sign-in", async (req) => {
    const body = parseBody(CloudSignInRequest, req.body);
    return cloud.signIn({ method: body.method, email: body.email, password: body.password, create: body.create });
  });
  app.post("/api/cloud/sign-out", () => cloud.signOut());
  app.post("/api/cloud/choice", async (req) => cloud.choose(parseBody(CloudChoiceRequest, req.body).choice));
  app.post("/api/cloud/sync", () => cloud.syncNow());
  app.post("/api/cloud/take-over", () => cloud.takeOver());
  // "Use this copy anyway": stop waiting for the other computer's queue changes to reach this data folder.
  app.post("/api/cloud/use-local-queue", () => cloud.useLocalQueue());

  // ── visibility (Settings → Security) ──────────────────────────────────────
  // The one place hidden repos and subscriptions are listed. Hiding changes nothing on disk but the
  // flag: logins stay, and a hidden repo's queued tasks wait until it is shown again.
  app.get("/api/visibility", () => readVisibility(stores));
  app.put("/api/visibility", async (req) => {
    const body = parseBody(SetVisibilityRequest, req.body);
    if (body.kind === "repo") await repos.setHidden(body.id, body.hidden, body.platform);
    else if (body.platform) throw badRequest("Only a repo can be hidden on one kind of computer.");
    else await accounts.setHidden(body.id, body.hidden);
    await Promise.all([accounts.publish(), queue.publish(), deps.visibilityChanged?.()]);
    void queue.tick(); // a repo shown again runs its waiting tasks; a hidden account is skipped from now on
    return readVisibility(stores);
  });

  // ── SSH hosts on this computer (Settings → SSH hosts) ─────────────────────
  // A saved host is the alias of the computer that added it; this one can call the server something else.
  app.get("/api/ssh-hosts", () => readSshHosts(stores));
  app.put("/api/ssh-hosts", async (req) => {
    const body = parseBody(SetSshHostRequest, req.body);
    await setSshAlias(stores, body.host, body.alias);
    // Look again with the new name: a repo that comes back runs its waiting tasks.
    for (const r of await repos.list()) if (r.host === body.host) void repos.checkAvailability(r).then(() => queue.publish());
    for (const a of await accounts.listRaw()) {
      if (a.host === body.host) void accounts.checkAuth(a.id).then(() => queue.tick(), () => undefined);
    }
    return readSshHosts(stores);
  });

  // ── accounts ──────────────────────────────────────────────────────────────
  app.get("/api/accounts", () => accounts.list());
  app.post("/api/accounts", async (req) => {
    const body = parseBody(CreateAccountRequest, req.body);
    return accounts.create(body.label.trim(), body.provider, body.host ?? null);
  });
  app.put("/api/accounts/order", async (req) => {
    await accounts.reorder(parseBody(ReorderRequest, req.body).ids);
    return { ok: true };
  });
  app.delete("/api/accounts/:id", async (req) => {
    await accounts.remove(params(req).id);
    await queue.publish();
    void queue.tick(); // a task that waited for it to be deleted picks another account
    return { ok: true };
  });
  app.post("/api/accounts/:id/login", (req) => logins.start(params(req).id));
  app.get("/api/logins/:id", (req) => logins.get(params(req).id));
  app.post("/api/logins/:id/code", (req) =>
    logins.submitCode(params(req).id, parseBody(LoginCodeRequest, req.body).code),
  );
  app.post("/api/logins/:id/cancel", (req) => logins.cancel(params(req).id));
  app.post("/api/accounts/:id/check", async (req) => {
    const view = await accounts.checkAuth(params(req).id);
    void queue.tick();
    return view;
  });
  app.post("/api/accounts/:id/clear-limit", async (req) => {
    const view = await accounts.clearLimit(params(req).id);
    void queue.tick();
    return view;
  });

  // ── repos & knowledge ─────────────────────────────────────────────────────
  app.get("/api/repos", () => repos.listViews());
  app.post("/api/repos", async (req) => {
    const body = parseBody(RegisterRepoRequest, req.body);
    return repos.register(body.path, body.host ?? null);
  });
  // This machine's folder for a repo (one cloud sync brought without a path here, or one that moved).
  app.post("/api/repos/:id/path", async (req) => {
    const { path } = parseBody(SetRepoPathRequest, req.body);
    const id = params(req).id;
    if (queue.busyRepoIds().has(id)) throw conflict("A task is running in this repo. Let it finish first.");
    const view = await repos.setPath(id, path);
    void queue.tick();
    return view;
  });
  app.post("/api/repos/:id/check", async (req) => {
    const repo = await repos.get(params(req).id);
    await repos.checkAvailability(repo);
    void queue.tick();
    return repos.view(repo);
  });
  // Read-only commit graph (git log --all) for the repo's graph view.
  app.get("/api/repos/:id/graph", async (req) => {
    const q = req.query as { limit?: string };
    const limit = Math.min(Math.max(Number.parseInt(q.limit ?? "", 10) || 300, 1), 5000);
    const repo = await repos.get(params(req).id);
    const [graph, history] = await Promise.all([git.graph(repo, limit), actions.history(repo)]);
    return { ...graph, history };
  });
  // The graph sidebar's Pull Requests: the repo's open GitHub PRs via the gh CLI (read-only).
  app.get("/api/repos/:id/pulls", async (req) => issues.pullRequests(await repos.get(params(req).id)));
  // The graph toolbar (Undo / Redo / Pull / Branch): the only repo changes the app makes, and only on a click.
  app.post("/api/repos/:id/git/undo", async (req) => ({ history: await actions.undo(await repos.get(params(req).id)) }));
  app.post("/api/repos/:id/git/redo", async (req) => ({ history: await actions.redo(await repos.get(params(req).id)) }));
  app.post("/api/repos/:id/git/pull", async (req) => {
    const { mode } = parseBody(GitPullRequest, req.body);
    const repo = await repos.get(params(req).id);
    return { history: await actions.pull(repo, mode, identityOf(repo, await stores.settings.read())) };
  });
  app.post("/api/repos/:id/git/branch", async (req) => {
    const { name } = parseBody(GitBranchRequest, req.body);
    return { history: await actions.createBranch(await repos.get(params(req).id), name) };
  });
  // The WIP panel: stage / unstage files and commit them, only when you click it.
  app.post("/api/repos/:id/git/stage", async (req) => {
    const { paths } = parseBody(GitPathsRequest, req.body);
    await actions.stage(await repos.get(params(req).id), paths);
    return { ok: true };
  });
  app.post("/api/repos/:id/git/unstage", async (req) => {
    const { paths } = parseBody(GitPathsRequest, req.body);
    await actions.unstage(await repos.get(params(req).id), paths);
    return { ok: true };
  });
  app.post("/api/repos/:id/git/commit", async (req) => {
    const body = parseBody(GitCommitRequest, req.body);
    const repo = await repos.get(params(req).id);
    return { history: await actions.commit(repo, body, identityOf(repo, await stores.settings.read())) };
  });
  // "Compose commits with AI": the AI commits what's staged in the background (no task); the graph asks how it's going.
  app.post("/api/repos/:id/git/compose", async (req) => compose.start(await repos.get(params(req).id)));
  app.get("/api/repos/:id/git/compose", async (req) => compose.status((await repos.get(params(req).id)).id));
  // The graph's right-click menu on a branch / commit (GitKraken's), again only on a click.
  app.post("/api/repos/:id/git/ref", async (req) => {
    const body = parseBody(GitRefAction, req.body);
    const repo = await repos.get(params(req).id);
    const { conflicts, ...history } = await actions.refAction(repo, body, identityOf(repo, await stores.settings.read()));
    return conflicts ? { history, conflicts } : { history };
  });
  // What an interactive rebase onto a branch would replay (read-only).
  app.get("/api/repos/:id/rebase-plan", async (req) => {
    const { onto } = req.query as { onto?: string };
    if (!onto || onto.length > 250) throw badRequest("Which branch to rebase onto?");
    return git.rebasePlan(await repos.get(params(req).id), onto);
  });
  // A commit vs the working directory (read-only), for "Compare commit against working directory".
  app.get("/api/repos/:id/compare/:hash", async (req) => {
    const { id, hash } = params(req) as { id: string; hash: string };
    if (!/^[0-9a-f]{4,64}$/i.test(hash)) throw badRequest("Not a commit hash");
    return git.compare(await repos.get(id), hash);
  });
  // Uncommitted changes (read-only git status + diff), for the graph view's WIP row.
  app.get("/api/repos/:id/wip", async (req) => git.workingChanges(await repos.get(params(req).id)));
  // One commit's message, files and diff (read-only), for the graph view's details pane.
  app.get("/api/repos/:id/commits/:hash", async (req) => {
    const { id, hash } = params(req) as { id: string; hash: string };
    if (!/^[0-9a-f]{4,64}$/i.test(hash)) throw badRequest("Not a commit hash");
    return git.commit(await repos.get(id), hash);
  });
  app.get("/api/remote/hosts", () => listRemoteHosts());
  // One colour per label, shared by every repo that has it. App only; never sent to a CLI.
  // ── repo scripts (package.json) ───────────────────────────────────────────
  app.get("/api/scripts/running", async () => {
    const hidden = await readHidden(stores);
    return { repoIds: scripts.runningRepoIds().filter((id) => !hidden.repos.has(id)) };
  });
  // Every script running right now (Running Scripts page), with the ports each listens on unless `?ports=0`.
  app.get("/api/scripts", async (req) => {
    const withPorts = (req.query as { ports?: string }).ports !== "0";
    const shown = (await repos.list()).filter((r) => !hiddenHere(r));
    return { scripts: await scripts.running(shown, withPorts) };
  });
  // The repo's own Claude Code skills / custom commands (.claude/skills, .claude/commands), read-only.
  app.get("/api/repos/:id/skills", async (req) => {
    const id = params(req).id;
    return listRepoSkills(id === NO_REPO ? noRepo() : await repos.get(id));
  });
  app.get("/api/repos/:id/scripts", async (req) => scripts.list(await repos.get(params(req).id)));
  app.post("/api/repos/:id/scripts/run", async (req) => {
    const { script } = parseBody(ScriptRequest, req.body);
    return scripts.run(await repos.get(params(req).id), script);
  });
  app.post("/api/repos/:id/scripts/stop", async (req) => {
    const { script } = parseBody(ScriptRequest, req.body);
    await scripts.stop(params(req).id, script);
    return { ok: true };
  });
  // The repo's terminal: its output, keys and size go over the WebSocket (`repo-terminal`).
  app.post("/api/repos/:id/terminal/start", async (req) => {
    const size = parseBody(TerminalStartRequest, req.body);
    await terminals.start(await repos.get(params(req).id), size);
    return { ok: true };
  });
  app.post("/api/repos/:id/terminal/stop", async (req) => {
    await terminals.stop(params(req).id);
    return { ok: true };
  });

  app.get("/api/label-colors", () => repos.labelColors());
  app.put("/api/label-colors", async (req) => {
    const body = parseBody(SetLabelColorRequest, req.body);
    return repos.setLabelColor(body.label, body.color);
  });
  app.patch("/api/repos/:id", async (req) => {
    const body = parseBody(UpdateRepoRequest, req.body);
    const repo = await repos.update(params(req).id, body);
    void queue.tick();
    if (body.githubIssues) void issues.pollAll();
    return repo;
  });
  app.get("/api/repos/:id/github-issues", async (req) => {
    const id = params(req).id;
    const { githubIssuePolling } = await stores.settings.read();
    return { polling: githubIssuePolling, ...issues.status(id) };
  });
  // "Check for issues": queue the repo's open matching issues now, whatever Settings' polling is.
  app.post("/api/repos/:id/github-issues/check", async (req) => {
    const repo = await repos.get(params(req).id);
    const { githubIssuePolling } = await stores.settings.read();
    return { polling: githubIssuePolling, ...(await issues.checkNow(repo)) };
  });
  app.delete("/api/repos/:id", async (req) => {
    // Check first: a repo that can't be removed (queued tasks) keeps its running scripts and terminal.
    await repos.assertRemovable(params(req).id);
    await Promise.all([scripts.stopAll(params(req).id), terminals.forget(params(req).id)]);
    await repos.remove(params(req).id);
    return { ok: true };
  });
  // The repo's prompts: you tick which ones each task sends (default ones come pre-ticked).
  /** A prompt's `attachmentIds` → the stored files (undefined = leave them as they are). */
  const promptFiles = async (ids: string[] | undefined) => (ids === undefined ? undefined : attachments.resolve(ids));
  const promptParams = (req: { params: unknown }) => req.params as { id: string; promptId: string };
  /** Prompts with the ids of their screenshots that aren't on this computer (synced from another one). */
  const withMissing = async <T extends { attachments: { id: string; name: string; mime: string; size: number }[] }>(list: T[]) =>
    Promise.all(
      list.map(async (p) => {
        const missing = p.attachments.length ? await attachments.missing(p.attachments) : [];
        return missing.length ? { ...p, missingAttachmentIds: missing } : p;
      }),
    );
  app.get("/api/repos/:id/prompts", async (req) => withMissing(await (await repos.prompts(params(req).id)).list()));
  app.post("/api/repos/:id/prompts", async (req, reply) => {
    const body = parseBody(CreateRepoPromptRequest, req.body);
    const list = await repos.prompts(params(req).id);
    const files = (await promptFiles(body.attachmentIds)) ?? [];
    return reply.code(201).send(await list.create(body.name, body.body, { default: body.default ?? false, attachments: files }));
  });
  app.put("/api/repos/:id/prompts/order", async (req) => {
    await (await repos.prompts(params(req).id)).reorder(parseBody(ReorderRequest, req.body).ids);
    return { ok: true };
  });
  app.patch("/api/repos/:id/prompts/:promptId", async (req) => {
    const { id, promptId } = promptParams(req);
    const { attachmentIds, ...patch } = parseBody(UpdateRepoPromptRequest, req.body);
    return (await repos.prompts(id)).update(promptId, { ...patch, attachments: await promptFiles(attachmentIds) });
  });
  app.delete("/api/repos/:id/prompts/:promptId", async (req) => {
    const { id, promptId } = promptParams(req);
    await (await repos.prompts(id)).remove(promptId);
    return { ok: true };
  });
  app.get("/api/fs/browse", (req) => {
    const q = req.query as { path?: string; host?: string };
    return repos.browse(q.path, q.host || null);
  });

  // ── prompt preview ────────────────────────────────────────────────────────
  app.post("/api/prompt/preview", async (req) => {
    const body = parseBody(PromptPreviewRequest, req.body);
    // No repository: the global base prompt, the bound prompts and the message, nothing else.
    const bare = body.repo === NO_REPO;
    const extras = bare ? [] : await repos.extras(await repos.getShown(body.repo), body.extraRepos);
    const files = await attachments.resolve(body.attachmentIds);
    const bound = await prompts.resolve(await prompts.validate(body.promptIds));
    // Nothing to send: no text, no file and no bound prompt that isn't blank.
    if (!body.message.trim() && files.length === 0 && !bound.prompts.some(promptHasContent)) return { prompt: "", layers: [] };
    const repoTicked: RepoPrompt[] = [];
    if (!bare) {
      const repoPrompts = await repos.prompts(body.repo);
      const repoBound = await repoPrompts.resolve(
        body.repoPromptIds === undefined ? await repoPrompts.defaultIds() : await repoPrompts.validate(body.repoPromptIds),
      );
      repoTicked.push(...repoBound.prompts);
    }
    for (const extra of extras) {
      const list = await repos.prompts(extra.id);
      const ticked = body.extraRepoPromptIds?.[extra.id];
      const got = await list.resolve(ticked === undefined ? await list.defaultIds() : await list.validate(ticked));
      repoTicked.push(...got.prompts);
    }
    // A prompt's own files go with it, before the message's (the same order the run uses).
    const allFiles = [...repoTicked, ...bound.prompts].flatMap((p) => p.attachments).concat(files);
    const paths = [...new Map(allFiles.map((a) => [a.id, attachments.pathOf(a)])).values()];
    return assembler.forTask(body.message, {
      repoPrompts: repoTicked.map((p) => p.body),
      boundPrompts: bound.prompts.map((p) => p.body),
      otherRepos: extras.map((r) => ({ name: r.name, path: r.path })),
      attachmentPaths: paths,
    });
  });

  // ── tasks ─────────────────────────────────────────────────────────────────
  app.get("/api/tasks", () => queue.list());
  app.post("/api/tasks", async (req) => queue.create(parseBody(CreateTaskRequest, req.body)));
  app.get("/api/queue/pause", async () => ({ paused: await queue.isPaused() }));
  app.put("/api/queue/pause", async (req) => {
    const { paused } = parseBody(PauseQueueRequest, req.body);
    await queue.setPaused(paused);
    return { paused };
  });
  app.put("/api/tasks/order", async (req) => {
    await queue.reorder(parseBody(ReorderRequest, req.body).ids);
    return { ok: true };
  });
  app.post("/api/tasks/:id/cancel", async (req) => {
    await queue.cancel(params(req).id);
    return { ok: true };
  });
  app.post("/api/tasks/:id/cancel-reply", async (req) => {
    await queue.cancelReply(params(req).id);
    return { ok: true };
  });
  app.post("/api/tasks/:id/retry", async (req) => {
    await queue.retry(params(req).id);
    return { ok: true };
  });
  app.post("/api/tasks/:id/edit", async (req) => queue.editAsDraft(params(req).id));
  app.post("/api/tasks/:id/queue", async (req) => queue.queueDraft(params(req).id));
  app.post("/api/tasks/:id/restore", async (req) => {
    await queue.restore(params(req).id);
    return { ok: true };
  });
  app.post("/api/tasks/:id/reply", async (req) => {
    const body = parseBody(ReplyRequest, req.body);
    await queue.reply(params(req).id, body.message, body.attachmentIds, body.promptIds, body.mode, body.skills);
    return { ok: true };
  });
  app.get("/api/tasks/:id/history", (req) => queue.activityForView(params(req).id));
  app.get("/api/tasks/:id/diff", (req) => {
    const { run } = req.query as { run?: string };
    return queue.diff(params(req).id, run === undefined ? undefined : Number(run));
  });
  app.post("/api/tasks/:id/finish", async (req) => {
    await queue.markFinished(params(req).id);
    return { ok: true };
  });
  app.post("/api/tasks/:id/pin", async (req) => {
    await queue.setPinned(params(req).id, parseBody(PinTaskRequest, req.body).pinned);
    return { ok: true };
  });
  app.post("/api/tasks/:id/backlog", async (req) => {
    await queue.setBacklog(params(req).id, parseBody(BacklogTaskRequest, req.body).backlog);
    return { ok: true };
  });
  app.post("/api/tasks/:id/keep-running", async (req) => {
    await queue.keepRunning(params(req).id);
    return { ok: true };
  });
  app.post("/api/tasks/:id/pause", async (req) => {
    await queue.setTaskPaused(params(req).id, parseBody(PauseTaskRequest, req.body).paused);
    return { ok: true };
  });
  app.post("/api/tasks/:id/discard", async (req) => {
    parseBody(DiscardRequest, req.body);
    await queue.discard(params(req).id);
    return { ok: true };
  });

  app.get("/api/stats/usage", async () => {
    await stores.activity.refresh();
    const [hidden, { accounts }, { tasks }] = await Promise.all([readHidden(stores), stores.accounts.read(), stores.queue.read()]);
    if (hidden.repos.size > 0) await stores.activity.completeSummaries();
    const onHidden = tasksOnHiddenExtraRepos(stores.activity.taskSummaries(), tasks, hidden);
    return { records: shownUsage(stores.activity.usageRecords(), hidden, new Set(accounts.map((a) => a.id)), onHidden) };
  });

  app.get("/api/history", async (req) => {
    const q = req.query as { offset?: string; limit?: string; q?: string; repo?: string | string[] };
    const offset = Math.max(0, Math.floor(Number(q.offset) || 0));
    const limit = Math.min(500, Math.max(1, Math.floor(Number(q.limit) || 50)));
    return queue.historyPage(offset, limit, typeof q.q === "string" ? q.q.slice(0, 500) : "", [q.repo ?? []].flat().filter(Boolean));
  });

  // ── prompt library ────────────────────────────────────────────────────────
  app.get("/api/prompts", async () => withMissing(await prompts.list()));
  app.post("/api/prompts", async (req, reply) => {
    const body = parseBody(CreatePromptRequest, req.body);
    const files = (await promptFiles(body.attachmentIds)) ?? [];
    return reply.code(201).send(await prompts.create(body.name, body.body, { attachments: files }));
  });
  app.put("/api/prompts/order", async (req) => {
    await prompts.reorder(parseBody(ReorderRequest, req.body).ids);
    return { ok: true };
  });
  app.patch("/api/prompts/:id", async (req) => {
    const { attachmentIds, ...patch } = parseBody(UpdatePromptRequest, req.body);
    return prompts.update(params(req).id, { ...patch, attachments: await promptFiles(attachmentIds) });
  });
  app.delete("/api/prompts/:id", async (req) => {
    await prompts.remove(params(req).id);
    return { ok: true };
  });

  // ── attachments ───────────────────────────────────────────────────────────
  // One raw file per request; the name rides in the query string.
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer", bodyLimit: ATTACHMENT_LIMITS.maxBytes + 1024 },
    (_req, body, done) => done(null, body),
  );
  app.post("/api/attachments", async (req, reply) => {
    const name = String((req.query as { name?: string }).name ?? "file");
    if (!Buffer.isBuffer(req.body)) throw badRequest("Send the file as application/octet-stream.");
    const type = req.headers["x-file-type"];
    const saved = await attachments.save(req.body, name, typeof type === "string" ? type : undefined);
    return reply.code(201).send(saved);
  });
  // Previews: only byte-verified images, never anything the browser could run.
  app.get("/api/attachments/:id", async (req, reply) => {
    const a = await attachments.find(params(req).id);
    if (!a || !PREVIEWABLE_IMAGE_TYPES.includes(a.mime)) return reply.code(404).send({ error: "Not found" });
    return reply
      .header("Content-Type", a.mime)
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'; sandbox")
      .header("Cache-Control", "private, max-age=31536000, immutable")
      .send(await attachments.read(a));
  });

  // Commit-graph avatars: only when Settings → "Show author avatars" is on, fetched by the server so the
  // browser never talks to GitHub or Gravatar. Off (the default) = 404 and the graph shows initials.
  app.get("/api/avatars/:hash", async (req, reply) => {
    const hash = (req.params as { hash: string }).hash;
    const size = Number((req.query as { s?: string }).s ?? 48);
    if (!AvatarProxy.valid(hash, size)) return reply.code(400).send({ error: "Invalid avatar request" });
    if (!(await stores.settings.read()).commitAvatars) return reply.code(404).send({ error: "Avatars are off" });
    const avatar = await avatars.get(hash, size);
    if (!avatar) return reply.code(404).send({ error: "No avatar" });
    return reply
      .header("Content-Type", avatar.type)
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'; sandbox")
      .header("Cache-Control", "private, max-age=86400")
      .send(avatar.body);
  });

  // Unknown /api routes → JSON 404 (not the SPA).
  app.all("/api/*", async (_req, reply) => reply.code(404).send({ error: "Not found" }));
}
