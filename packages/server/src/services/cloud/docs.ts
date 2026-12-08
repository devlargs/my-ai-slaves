/**
 * What cloud sync uploads, as plain documents (pure: no I/O). One Firestore document per item under
 * `users/{uid}/`, so a change writes one small document and a listener only reads what changed:
 *
 *   settings/general      General settings + the CLIs' settings (each CLI's command per machine)
 *   settings/committers   committers + the default one
 *   labels/colors         label colours
 *   accounts/{id}         account metadata only (never a login, a token or this machine's status)
 *   repos/{id}            repo settings; a repo on this machine has one path per machine
 *   prompts/library       the Prompts library (text + attachment references, never the files)
 *   repoPrompts/{repoId}  a repo's prompts
 *   machines/{machineId}  the machines that sync (name, platform, last seen, running tasks)
 *   presence/active       which machine is the active one (the lease; only one at a time)
 *
 * Every document also has `updatedAt` and `updatedBy` (machine id); a deleted item is a tombstone
 * (`deleted: true`) so a machine that was offline learns about it. Last write wins per document,
 * except repo `paths` and the CLIs' `binaries`, which are maps merged per machine key.
 */
import { createHash } from "node:crypto";
import type {
  Account,
  LabelColor,
  Repo,
  RepoPrompt,
  SavedPrompt,
  SettingsFile,
} from "@my-ai-slaves/shared";

export type DocData = Record<string, unknown>;

/** A document as stored in the cloud: content + `updatedAt` / `updatedBy` (+ `deleted` for a tombstone). */
export interface CloudDoc {
  /** `<collection>/<id>`, e.g. `repos/my-app`. */
  path: string;
  data: DocData;
}

/** The collections under `users/{uid}/`, in the order changes from the cloud are applied. */
export const COLLECTIONS = ["settings", "labels", "accounts", "repos", "prompts", "repoPrompts", "machines", "presence"] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** Collections that aren't your settings (never reconciled, never "data in the cloud"). */
export const MACHINE_COLLECTIONS: ReadonlySet<string> = new Set(["machines", "presence"]);

export const META_KEYS = ["updatedAt", "updatedBy", "deleted"] as const;

export function collectionOf(path: string): Collection {
  return path.slice(0, path.indexOf("/")) as Collection;
}
export function idOf(path: string): string {
  return path.slice(path.indexOf("/") + 1);
}

/** What this machine has, read from its data files (the sync service gathers it). */
export interface LocalData {
  settings: SettingsFile;
  accounts: Account[];
  repos: Repo[];
  labelColors: Record<string, LabelColor>;
  prompts: SavedPrompt[];
  /** Per repo id (every repo in `repos`). */
  repoPrompts: Map<string, RepoPrompt[]>;
}

/** Plain JSON (no undefined, no class instances): what Firestore and the hash both see. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Every document this machine would upload, by path. Machine-only state is left out on purpose. */
export function localDocs(local: LocalData, machineId: string): Map<string, DocData> {
  const docs = new Map<string, DocData>();
  const s = local.settings;
  const claude = s.providers["claude-code"];
  const cursor = s.providers["cursor-agent"];
  const gemini = s.providers.antigravity;
  docs.set("settings/general", {
    basePrompt: s.basePrompt,
    maxParallelTasks: s.maxParallelTasks,
    limitCooldownMinutes: s.limitCooldownMinutes,
    commitAvatars: s.commitAvatars,
    githubIssuePolling: s.githubIssuePolling,
    githubIssuePollMinutes: s.githubIssuePollMinutes,
    providers: {
      // The CLI command can be a full path, different on every machine: one per machine id.
      "claude-code": { model: claude.model, permissionMode: claude.permissionMode, binaries: { [machineId]: claude.binary } },
      "cursor-agent": {
        model: cursor.model,
        permissionMode: cursor.permissionMode,
        limitPatterns: cursor.limitPatterns,
        binaries: { [machineId]: cursor.binary },
      },
      // Only once this machine has Antigravity settings (older files have none).
      ...(gemini
        ? {
            antigravity: {
              model: gemini.model,
              permissionMode: gemini.permissionMode,
              limitPatterns: gemini.limitPatterns,
              binaries: { [machineId]: gemini.binary },
            },
          }
        : {}),
    },
  });
  docs.set("settings/committers", { committers: s.committers, defaultCommitterId: s.defaultCommitterId });
  docs.set("labels/colors", { colors: local.labelColors });
  local.accounts.forEach((a, order) => {
    // id, label, CLI, machine, command, hidden and its place. Never configDir, status, limits or the login.
    docs.set(`accounts/${a.id}`, {
      id: a.id,
      label: a.label,
      provider: a.provider,
      host: a.host ?? null,
      binary: a.binary ?? null,
      hidden: a.hidden,
      order,
      createdAt: a.createdAt,
    });
  });
  // Repos have no order to keep: the Repos page sorts them by name.
  for (const r of local.repos) {
    const host = r.host ?? null;
    docs.set(`repos/${r.id}`, {
      id: r.id,
      name: r.name,
      host,
      // An SSH repo lives on the server: one path for everyone. A repo on this machine: this machine's only.
      ...(host ? { path: r.path } : { paths: r.needsPath ? {} : { [machineId]: r.path } }),
      defaultBranch: r.defaultBranch,
      accountChain: r.accountChain,
      committerId: r.committerId,
      labels: r.labels,
      hidden: r.hidden,
      hiddenOn: r.hiddenOn ?? [],
      // Not `since`, nor github-issues.json's imported issues / ETag: those stay here, so nothing is queued twice.
      githubIssues: {
        mode: r.githubIssues.mode,
        label: r.githubIssues.label,
        template: r.githubIssues.template,
        closeOnFinish: r.githubIssues.closeOnFinish,
      },
      createdAt: r.createdAt,
    });
    docs.set(`repoPrompts/${r.id}`, { prompts: local.repoPrompts.get(r.id) ?? [] });
  }
  docs.set("prompts/library", { prompts: local.prompts });
  for (const [path, data] of docs) docs.set(path, plain(data));
  return docs;
}

/**
 * A cloud document as this machine sees it: no meta fields, and of the per-machine maps only this
 * machine's key (another machine setting its own path changes nothing here).
 */
export function viewFor(path: string, data: DocData, machineId: string): DocData {
  const view: DocData = { ...data };
  for (const key of META_KEYS) delete view[key];
  const own = (map: unknown) => {
    const m = (map && typeof map === "object" ? map : {}) as Record<string, unknown>;
    return machineId in m ? { [machineId]: m[machineId] } : {};
  };
  const collection = collectionOf(path);
  if (collection === "repos" && !view.host) view.paths = own(view.paths);
  if (path === "settings/general" && view.providers && typeof view.providers === "object") {
    const providers = { ...(view.providers as Record<string, Record<string, unknown>>) };
    for (const [id, p] of Object.entries(providers)) providers[id] = { ...p, binaries: own(p?.binaries) };
    view.providers = providers;
  }
  return view;
}

export function isTombstone(data: DocData): boolean {
  return data.deleted === true;
}

/** Stable JSON (keys sorted at every level), so equal content always hashes the same. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function hashDoc(data: DocData): string {
  return createHash("sha256").update(stable(data)).digest("hex").slice(0, 32);
}

/** Which keys `localDocs` writes, per document: `true` = the whole value, an object = only those keys of it. */
type Shape = { [key: string]: true | Shape };
const GITHUB_ISSUES: Shape = { mode: true, label: true, template: true, closeOnFinish: true };
const REPO: Shape = {
  id: true,
  name: true,
  host: true,
  defaultBranch: true,
  accountChain: true,
  committerId: true,
  labels: true,
  hidden: true,
  hiddenOn: true,
  githubIssues: GITHUB_ISSUES,
  createdAt: true,
};
const SHAPES: Record<Collection, Shape | null> = {
  settings: null, // per document, below
  labels: { colors: true },
  accounts: { id: true, label: true, provider: true, host: true, binary: true, hidden: true, order: true, createdAt: true },
  repos: REPO,
  prompts: { prompts: true },
  repoPrompts: { prompts: true },
  machines: null,
  presence: null,
};
const SETTINGS_SHAPES: Record<string, Shape> = {
  "settings/general": {
    basePrompt: true,
    maxParallelTasks: true,
    limitCooldownMinutes: true,
    commitAvatars: true,
    githubIssuePolling: true,
    githubIssuePollMinutes: true,
    providers: {
      "claude-code": { model: true, permissionMode: true, binaries: true },
      "cursor-agent": { model: true, permissionMode: true, limitPatterns: true, binaries: true },
      antigravity: { model: true, permissionMode: true, limitPatterns: true, binaries: true },
    },
  },
  "settings/committers": { committers: true, defaultCommitterId: true },
};

function shapeOf(path: string, data: DocData): Shape | null {
  if (collectionOf(path) === "settings") return SETTINGS_SHAPES[path] ?? null;
  // A repo document carries `path` (SSH) or `paths` (on a machine); the other one can linger in the
  // cloud (merge writes keep it), e.g. after a repo was removed and added again from an SSH host.
  if (collectionOf(path) === "repos") return { ...REPO, ...(data.host ? { path: true } : { paths: true }) };
  return SHAPES[collectionOf(path)] ?? null;
}

function project(value: unknown, shape: Shape): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const out: DocData = {};
  for (const [key, sub] of Object.entries(shape)) {
    if (!(key in (value as DocData))) continue;
    const v = (value as DocData)[key];
    out[key] = sub === true ? v : project(v, sub);
  }
  return out;
}

/**
 * A cloud document narrowed to the keys this build writes. Uploads merge, so a field this build
 * doesn't produce (written by a newer release, or a repo's old `paths` next to its SSH `path`) stays
 * in the cloud; counted in the hash, the document would never match this machine's copy and would be
 * uploaded again on every echo, forever.
 */
export function knownPart(path: string, data: DocData): DocData {
  const shape = shapeOf(path, data);
  return shape ? (project(data, shape) as DocData) : data;
}

/** The hash of a cloud document as this machine sees it (only the keys this build writes); null for a tombstone. */
export function remoteHash(path: string, data: DocData, machineId: string): string | null {
  return isTombstone(data) ? null : hashDoc(knownPart(path, viewFor(path, data, machineId)));
}

/**
 * Firestore's `set(…, { merge: true })`: plain objects merge key by key at every level, anything else
 * (arrays, strings, null) replaces. That is what keeps other machines' paths when this one writes its own.
 * An empty object has no keys to merge, so Firestore stores it as the field's value: it replaces too.
 */
export function mergeDeep(base: DocData, patch: DocData): DocData {
  const out: DocData = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const prev = out[key];
    const bothObjects =
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length > 0 &&
      prev &&
      typeof prev === "object" &&
      !Array.isArray(prev);
    out[key] = bothObjects ? mergeDeep(prev as DocData, value as DocData) : value;
  }
  return out;
}

/**
 * Whether an upload merges into the cloud's document (Firestore `set(…, { merge: true })`) or replaces it.
 * Merging keeps other machines' keys (repo `paths`, the providers' `binaries`). The label colours are one
 * map with no per-machine part: merged, a label set back to gray (its key removed here) would stay
 * coloured in the cloud and come back on every other machine, so that document is replaced.
 */
export function mergesOnWrite(path: string): boolean {
  return path !== "labels/colors";
}

/**
 * What is sent for a document. A repo this machine has no path for leaves `paths` out: an empty map in
 * a merge write would replace the field and erase every other machine's path. The hashes still count
 * it as `{}` (`localDocs`, `viewFor`), so leaving it out changes no hash.
 */
export function uploadData(path: string, data: DocData): DocData {
  if (collectionOf(path) !== "repos" || data.host || !data.paths || typeof data.paths !== "object") return data;
  if (Object.keys(data.paths).length > 0) return data;
  const { paths: _empty, ...rest } = data;
  return rest;
}

/** The cloud's document after this upload, as Firestore will store it. */
export function afterWrite(path: string, base: DocData | undefined, data: DocData): DocData {
  return mergesOnWrite(path) ? mergeDeep(base ?? {}, data) : { ...data };
}

/** The path of a repo on this machine in a cloud repo document (SSH repos: their one shared path). */
export function repoPathFor(data: DocData, machineId: string): string | null {
  if (data.host) return typeof data.path === "string" && data.path ? data.path : null;
  const paths = (data.paths ?? {}) as Record<string, unknown>;
  const mine = paths[machineId];
  return typeof mine === "string" && mine ? mine : null;
}

/** Another machine's path for the repo, shown as a hint while this machine has none. */
export function otherPathOf(data: DocData, machineId: string): string | null {
  const paths = (data.paths ?? {}) as Record<string, unknown>;
  for (const [id, p] of Object.entries(paths)) if (id !== machineId && typeof p === "string" && p) return p;
  return null;
}

/** This machine's CLI command in the cloud's settings, or null (then the default is used). */
export function binaryFor(data: DocData, provider: string, machineId: string): string | null {
  const providers = (data.providers ?? {}) as Record<string, { binaries?: Record<string, unknown> }>;
  const value = providers[provider]?.binaries?.[machineId];
  return typeof value === "string" && value ? value : null;
}

/** When this machine last changed the item, from its own data (for "newest wins" without a recorded edit). */
export function localStamp(path: string, local: LocalData): string | null {
  const collection = collectionOf(path);
  const id = idOf(path);
  if (collection === "settings") return local.settings.updatedAt;
  if (collection === "repos") return local.repos.find((r) => r.id === id)?.updatedAt ?? null;
  if (collection === "prompts") return local.prompts.map((p) => p.updatedAt).sort().at(-1) ?? null;
  if (collection === "repoPrompts") return (local.repoPrompts.get(id) ?? []).map((p) => p.updatedAt).sort().at(-1) ?? null;
  // Accounts' updatedAt moves with every login check, and label colours have none: no local time.
  return null;
}

/** Whether this machine has nothing of its own yet (a fresh install): then the cloud's copy is simply used. */
export function isBlankLocal(local: LocalData): boolean {
  const s = local.settings;
  return (
    local.accounts.length === 0 &&
    local.repos.length === 0 &&
    local.prompts.length === 0 &&
    s.committers.length === 0 &&
    !s.basePrompt.trim() &&
    Object.keys(local.labelColors).length === 0
  );
}
