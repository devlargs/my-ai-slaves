import { describe, expect, it } from "vitest";
import { AvatarCache, MAX_ENTRIES, MISS_MS } from "../src/lib/avatar-cache";

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(answer: (url: string) => "ok" | "404" | "error" | "bad-image" = () => "ok") {
  let now = 1_000;
  const requests: string[] = [];
  const revoked: string[] = [];
  let n = 0;
  const cache = new AvatarCache({
    fetch: async (url) => {
      requests.push(url);
      const a = answer(url);
      if (a === "error") throw new Error("offline");
      return { ok: a !== "404", blob: async () => new Blob([a]) };
    },
    createUrl: (blob) => `blob:${++n}:${blob.size}`,
    revokeUrl: (url) => void revoked.push(url),
    decode: async (src) => {
      if (src.endsWith(`:${"bad-image".length}`)) throw new Error("not an image");
      return { src };
    },
    now: () => now,
  });
  return { cache, requests, revoked, advance: (ms: number) => (now += ms) };
}

describe("AvatarCache", () => {
  it("fetches a picture once and then serves it synchronously", async () => {
    const { cache, requests } = setup();
    expect(cache.peek("/a")).toBeNull();
    cache.load("/a");
    cache.load("/a"); // a second mark while it loads
    await flush();
    expect(cache.peek("/a")).toMatch(/^blob:/);
    cache.load("/a"); // a mark drawn again
    expect(requests).toEqual(["/a"]);
  });

  it("tells subscribers when the picture is ready", async () => {
    const { cache } = setup();
    let calls = 0;
    const stop = cache.subscribe("/a", () => calls++);
    cache.load("/a");
    await flush();
    expect(calls).toBeGreaterThan(0);
    stop();
  });

  it("keeps a miss for a few minutes, then asks again", async () => {
    const { cache, requests, advance } = setup(() => "404");
    cache.load("/none");
    await flush();
    expect(cache.peek("/none")).toBeNull();
    advance(MISS_MS - 1);
    cache.load("/none");
    expect(requests).toHaveLength(1);
    advance(2);
    cache.load("/none");
    expect(requests).toHaveLength(2);
  });

  it("treats a failed request or an undecodable body as a miss and frees its URL", async () => {
    const { cache, requests, revoked, advance } = setup((u) => (u === "/off" ? "error" : "bad-image"));
    cache.load("/off");
    cache.load("/bad");
    await flush();
    expect(cache.peek("/off")).toBeNull();
    expect(cache.peek("/bad")).toBeNull();
    expect(revoked).toHaveLength(1);
    cache.load("/off");
    expect(requests).toHaveLength(2);
    advance(MISS_MS + 1);
    cache.load("/off");
    expect(requests).toHaveLength(3);
  });

  it("keeps at most MAX_ENTRIES, freeing the oldest picture", async () => {
    const { cache, revoked } = setup();
    for (let i = 0; i <= MAX_ENTRIES; i++) cache.load(`/p${i}`);
    await flush();
    expect(cache.size).toBe(MAX_ENTRIES);
    expect(cache.peek("/p0")).toBeNull();
    expect(cache.peek(`/p${MAX_ENTRIES}`)).toMatch(/^blob:/);
    expect(revoked.length).toBeGreaterThan(0);
  });
});
