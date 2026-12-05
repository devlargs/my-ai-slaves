import { useEffect, useSyncExternalStore } from "react";

/**
 * Commit-graph avatars kept by the page (commit-graph › "Loaded avatars are kept by the page").
 *
 * The graph only mounts the rows in view, so its marks mount again on every scroll, refresh and reopen. Each
 * picture is fetched from the app's server once, decoded, and kept as a `blob:` URL (the decoded image is held
 * too so the browser keeps its bitmap), so a mark drawn again paints it in its first frame with no request. A
 * "no picture" answer (or a failed request) is kept for MISS_MS, the server's own retry window, and then asked again.
 */
export interface AvatarDeps {
  fetch: (url: string) => Promise<{ ok: boolean; blob(): Promise<Blob> }>;
  createUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
  /** Decodes the picture; resolves with something to hold on to (the decoded image), rejects when it isn't one. */
  decode: (src: string) => Promise<unknown>;
  now: () => number;
}

type Entry =
  | { state: "loading" }
  | { state: "ready"; src: string; image: unknown }
  | { state: "missing"; until: number };

export const MISS_MS = 5 * 60 * 1000;
export const MAX_ENTRIES = 1000;

export class AvatarCache {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor(private readonly deps: AvatarDeps) {}

  /** The picture's ready-to-draw URL, or null (loading, none, or not asked for yet). Never starts a request. */
  peek(url: string): string | null {
    const e = this.entries.get(url);
    return e?.state === "ready" ? e.src : null;
  }

  /** Starts loading the picture unless it is loaded, loading, or a recent miss. */
  load(url: string): void {
    const e = this.entries.get(url);
    if (e && (e.state !== "missing" || e.until > this.deps.now())) return;
    this.set(url, { state: "loading" });
    void this.fetch(url).then((entry) => {
      // Dropped while it loaded (the cache was full): don't bring it back.
      if (this.entries.get(url)?.state === "loading") this.set(url, entry);
      else if (entry.state === "ready") this.deps.revokeUrl(entry.src);
    });
  }

  subscribe(url: string, listener: () => void): () => void {
    const set = this.listeners.get(url) ?? new Set<() => void>();
    this.listeners.set(url, set);
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(url);
    };
  }

  get size(): number {
    return this.entries.size;
  }

  private async fetch(url: string): Promise<Entry> {
    let src: string | null = null;
    try {
      const res = await this.deps.fetch(url);
      if (!res.ok) return this.miss();
      src = this.deps.createUrl(await res.blob());
      const image = await this.deps.decode(src);
      return { state: "ready", src, image };
    } catch {
      if (src) this.deps.revokeUrl(src);
      return this.miss();
    }
  }

  private miss(): Entry {
    return { state: "missing", until: this.deps.now() + MISS_MS };
  }

  private set(url: string, entry: Entry): void {
    const old = this.entries.get(url);
    this.entries.delete(url); // re-inserted last: the oldest entry is the first in the map
    if (old?.state === "ready" && old !== entry) this.deps.revokeUrl(old.src);
    while (this.entries.size >= MAX_ENTRIES) {
      const [oldest, gone] = this.entries.entries().next().value as [string, Entry];
      this.entries.delete(oldest);
      if (gone.state === "ready") this.deps.revokeUrl(gone.src);
    }
    this.entries.set(url, entry);
    for (const listener of this.listeners.get(url) ?? []) listener();
  }
}

let shared: AvatarCache | null = null;
function cache(): AvatarCache {
  shared ??= new AvatarCache({
    fetch: (url) => fetch(url),
    createUrl: (blob) => URL.createObjectURL(blob),
    revokeUrl: (url) => URL.revokeObjectURL(url),
    decode: async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image;
    },
    now: Date.now,
  });
  return shared;
}

/**
 * The cached picture for `url` (a `/api/avatars/...` URL), or null while it loads or when there is none.
 * A picture loaded before is returned on the first render. `url` null = avatars off: nothing is requested.
 */
export function useAvatar(url: string | null): string | null {
  const src = useSyncExternalStore(
    (onChange) => (url ? cache().subscribe(url, onChange) : () => {}),
    () => (url ? cache().peek(url) : null),
  );
  useEffect(() => {
    if (url) cache().load(url);
  }, [url]);
  return src;
}
