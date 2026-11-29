import { createHash } from "node:crypto";
import { runOn } from "../remote/machine";

/**
 * Commit-graph avatars, fetched by the server (only when Settings → "Show author avatars" is on), so the
 * browser never contacts a third party and the page's CSP can keep `img-src 'self'`.
 *
 * Like GitKraken, an author's picture is looked up in this order: their GitHub picture when the email is a
 * GitHub noreply address, their Gravatar, their GitHub account's picture (found through the `gh` CLI's own
 * login by searching commits for the email), and Gravatar's generated identicon when none of those has one.
 * Kept in memory: a day for a picture, a few minutes after a failure, at most MAX_ENTRIES.
 */
export interface Avatar {
  type: string;
  body: Buffer;
}

type Fetch = (url: string, init: { signal: AbortSignal; redirect: "follow" }) => Promise<Response>;
/**
 * The GitHub picture URL of the account an email belongs to: null = none (or no `gh`); throws when the
 * lookup failed for now (offline, rate-limited), so it is tried again later.
 */
export type GithubAvatarLookup = (email: string) => Promise<string | null>;

const HASH = /^[0-9a-f]{64}$/;
/** Raster types only: never SVG or anything else the browser could run. */
const TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const MAX_BYTES = 512 * 1024;
const MAX_ENTRIES = 2000;
const HIT_MS = 24 * 60 * 60 * 1000;
const MISS_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 10_000;
/** `<id>+<login>@users.noreply.github.com` (or the older `<login>@users.noreply.github.com`). */
const NOREPLY = /^(?:(\d+)\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/i;
/** Only GitHub's own avatar host is ever fetched from a lookup's answer. */
const GITHUB_AVATAR = /^https:\/\/avatars\.githubusercontent\.com\/[A-Za-z0-9/_-]+(?:\?[A-Za-z0-9=&_.-]*)?$/;

/** Emails seen in git output, by avatar id: the server needs the email itself for the GitHub lookups. */
const emails = new Map<string, string>();
const MAX_EMAILS = 10_000;

/** Avatar id of an email (SHA-256 of it trimmed and lowercased, the Gravatar id), remembering the email. */
export function avatarId(email: string): string {
  const clean = email.trim().toLowerCase();
  const id = createHash("sha256").update(clean).digest("hex");
  if (clean && !emails.has(id)) {
    if (emails.size >= MAX_EMAILS) {
      const oldest = emails.keys().next().value;
      if (oldest !== undefined) emails.delete(oldest);
    }
    emails.set(id, clean);
  }
  return id;
}

/** The GitHub picture URL for a noreply address, without asking GitHub; null for any other email. */
export function noreplyAvatarUrl(email: string, size: number): string | null {
  const m = NOREPLY.exec(email.trim());
  if (!m) return null;
  return m[1] ? `https://avatars.githubusercontent.com/u/${m[1]}?s=${size}&v=4` : `https://github.com/${m[2]}.png?size=${size}`;
}

/** `?s=<size>` on a GitHub avatar URL (keeping its own query, e.g. `?v=4`). */
function sized(url: string, size: number): string {
  const u = new URL(url);
  u.searchParams.set("s", String(size));
  return u.toString();
}

function defaultGh(): { command: string; args: string[] } {
  const bin = process.env.SLAVES_GH_BIN;
  if (!bin) return { command: "gh", args: [] };
  if (/\.(mjs|js)$/i.test(bin)) return { command: process.execPath, args: [bin] };
  return { command: bin, args: [] };
}

/**
 * Finds the GitHub account behind an email the way GitKraken's GitHub integration does: the newest commit
 * GitHub has linked to that author email (`search/commits?q=author-email:`), through the gh CLI's own login.
 * No `gh` or no login = null (initials / Gravatar only); anything else that fails throws (retried later).
 */
export function ghAvatarLookup(gh = defaultGh()): GithubAvatarLookup {
  return async (email) => {
    if (!/^[^\s"<>@]+@[^\s"<>@]+$/.test(email)) return null;
    try {
      const { stdout } = await runOn(
        null,
        gh.command,
        [...gh.args, "api", "-X", "GET", "search/commits", "-f", `q=author-email:${email}`, "-f", "per_page=1", "--jq", '.items[0].author.avatar_url // ""'],
        null,
        { timeoutMs: 20_000 },
      );
      const url = stdout.trim();
      return GITHUB_AVATAR.test(url) ? url : null;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (/ENOENT|gh auth login|not logged|HTTP 401|HTTP 422/i.test(reason)) return null;
      throw error;
    }
  };
}

export class AvatarProxy {
  private readonly cache = new Map<string, { expires: number; avatar: Promise<Avatar | null> }>();
  /** GitHub picture URL per avatar id (shared by every size), so each email is looked up once. */
  private readonly github = new Map<string, Promise<string | null>>();
  /** gh lookups run one at a time: GitHub's search allows 30 a minute. */
  private ghQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly fetchImpl: Fetch = (url, init) => fetch(url, init),
    private readonly now: () => number = Date.now,
    private readonly lookupGithub: GithubAvatarLookup = ghAvatarLookup(),
  ) {}

  /** A SHA-256 email hash (as GraphCommit.avatar) and a pixel size. */
  static valid(hash: string, size: number): boolean {
    return HASH.test(hash) && Number.isInteger(size) && size >= 16 && size <= 256;
  }

  get(hash: string, size: number): Promise<Avatar | null> {
    if (!AvatarProxy.valid(hash, size)) return Promise.resolve(null);
    const key = `${hash}:${size}`;
    const hit = this.cache.get(key);
    if (hit && hit.expires > this.now()) return hit.avatar;
    if (hit) this.cache.delete(key);
    if (this.cache.size >= MAX_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    const found = this.download(hash, size);
    const entry = { expires: this.now() + HIT_MS, avatar: found.then((f) => f.avatar) };
    this.cache.set(key, entry);
    void found.then((f) => {
      if (!f.avatar || f.temporary) entry.expires = this.now() + MISS_MS;
    });
    return entry.avatar;
  }

  /** `temporary`: a fallback served because a lookup failed for now; tried again after MISS_MS. */
  private async download(hash: string, size: number): Promise<{ avatar: Avatar | null; temporary: boolean }> {
    const email = emails.get(hash);
    const noreply = email ? noreplyAvatarUrl(email, size) : null;
    if (noreply) {
      const avatar = await this.image(noreply);
      if (avatar) return { avatar, temporary: false };
    }
    const gravatar = await this.image(`https://gravatar.com/avatar/${hash}?s=${size}&d=404`);
    if (gravatar) return { avatar: gravatar, temporary: false };
    let temporary = false;
    if (email && !noreply) {
      const url = await this.githubUrl(hash, email).catch(() => {
        temporary = true;
        return null;
      });
      const avatar = url ? await this.image(sized(url, size)) : null;
      if (avatar) return { avatar, temporary: false };
    }
    return { avatar: await this.image(`https://gravatar.com/avatar/${hash}?s=${size}&d=identicon`), temporary };
  }

  private githubUrl(hash: string, email: string): Promise<string | null> {
    const known = this.github.get(hash);
    if (known) return known;
    if (this.github.size >= MAX_ENTRIES) {
      const oldest = this.github.keys().next().value;
      if (oldest !== undefined) this.github.delete(oldest);
    }
    const lookup = this.ghQueue.then(() => this.lookupGithub(email));
    this.ghQueue = lookup.catch(() => undefined);
    this.github.set(hash, lookup);
    // A failed lookup (offline, rate limit) is forgotten so the next request asks again.
    lookup.catch(() => this.github.get(hash) === lookup && this.github.delete(hash));
    return lookup;
  }

  private async image(url: string): Promise<Avatar | null> {
    try {
      const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "follow" });
      const type = (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (!res.ok || !TYPES.has(type)) return null;
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length === 0 || body.length > MAX_BYTES) return null;
      return { type, body };
    } catch {
      return null; // offline, timed out: the graph shows the author's initial instead
    }
  }
}
