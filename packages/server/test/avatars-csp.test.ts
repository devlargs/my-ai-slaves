import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { appCsp, registerCsp } from "../src/security/csp";
import { AvatarProxy, avatarId, noreplyAvatarUrl } from "../src/services/avatar-proxy";
import { parseCoAuthors } from "../src/services/repo-git";

const HASH = "a".repeat(64);
const png = () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });

const noGithub = async () => null;
const notFound = () => new Response("", { status: 404, headers: { "content-type": "text/plain" } });

describe("AvatarProxy", () => {
  it("fetches from Gravatar once and serves the cached copy after", async () => {
    const urls: string[] = [];
    const proxy = new AvatarProxy(async (url) => {
      urls.push(url);
      return png();
    }, Date.now, noGithub);
    const first = await proxy.get(HASH, 48);
    const second = await proxy.get(HASH, 48);
    expect(first?.type).toBe("image/png");
    expect(second).toBe(first);
    expect(urls).toEqual([`https://gravatar.com/avatar/${HASH}?s=48&d=404`]);
  });

  it("refuses bad hashes and sizes without fetching", async () => {
    let calls = 0;
    const proxy = new AvatarProxy(async () => {
      calls++;
      return png();
    }, Date.now, noGithub);
    expect(await proxy.get("../etc", 48)).toBeNull();
    expect(await proxy.get(HASH.toUpperCase(), 48)).toBeNull();
    expect(await proxy.get(HASH, 4096)).toBeNull();
    expect(calls).toBe(0);
  });

  it("drops non-raster answers and failures, and retries a failure later", async () => {
    let now = 0;
    let calls = 0;
    const proxy = new AvatarProxy(async () => {
      calls++;
      if (calls <= 2) return new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
      if (calls <= 4) throw new Error("offline");
      return png();
    }, () => now, noGithub);
    expect(await proxy.get(HASH, 48)).toBeNull();
    expect(await proxy.get(HASH, 48)).toBeNull(); // cached miss
    expect(calls).toBe(2);
    now += 6 * 60 * 1000;
    expect(await proxy.get(HASH, 48)).toBeNull(); // offline
    now += 6 * 60 * 1000;
    expect((await proxy.get(HASH, 48))?.type).toBe("image/png");
    expect(calls).toBe(5);
  });

  it("uses the author's GitHub picture when Gravatar has none, looking each email up once", async () => {
    const email = "Someone@Example.com";
    const id = avatarId(email);
    const urls: string[] = [];
    const lookups: string[] = [];
    const proxy = new AvatarProxy(
      async (url) => {
        urls.push(url);
        return url.includes("gravatar.com") ? notFound() : png();
      },
      Date.now,
      async (e) => {
        lookups.push(e);
        return "https://avatars.githubusercontent.com/u/42?v=4";
      },
    );
    expect((await proxy.get(id, 48))?.type).toBe("image/png");
    expect((await proxy.get(id, 64))?.type).toBe("image/png");
    expect(lookups).toEqual(["someone@example.com"]);
    expect(urls).toEqual([
      `https://gravatar.com/avatar/${id}?s=48&d=404`,
      "https://avatars.githubusercontent.com/u/42?v=4&s=48",
      `https://gravatar.com/avatar/${id}?s=64&d=404`,
      "https://avatars.githubusercontent.com/u/42?v=4&s=64",
    ]);
  });

  it("asks GitHub directly for a noreply address, and falls back to the identicon", async () => {
    const urls: string[] = [];
    const proxy = new AvatarProxy(async (url) => {
      urls.push(url);
      return url.includes("d=identicon") ? png() : notFound();
    }, Date.now, noGithub);
    const id = avatarId("7+octo@users.noreply.github.com");
    expect((await proxy.get(id, 48))?.type).toBe("image/png");
    expect(urls).toEqual([
      "https://avatars.githubusercontent.com/u/7?s=48&v=4",
      `https://gravatar.com/avatar/${id}?s=48&d=404`,
      `https://gravatar.com/avatar/${id}?s=48&d=identicon`,
    ]);
    expect(noreplyAvatarUrl("octo@users.noreply.github.com", 32)).toBe("https://github.com/octo.png?size=32");
    expect(noreplyAvatarUrl("me@example.com", 32)).toBeNull();
  });

  it("retries a failed GitHub lookup after a few minutes", async () => {
    let now = 0;
    let lookups = 0;
    const id = avatarId("flaky@example.com");
    const proxy = new AvatarProxy(
      async (url) => (url.includes("gravatar.com/avatar") && url.includes("d=404") ? notFound() : png()),
      () => now,
      async () => {
        lookups++;
        if (lookups === 1) throw new Error("rate limited");
        return "https://avatars.githubusercontent.com/u/9?v=4";
      },
    );
    expect(await proxy.get(id, 48)).not.toBeNull(); // the identicon for now
    expect(await proxy.get(id, 48)).not.toBeNull();
    expect(lookups).toBe(1);
    now += 6 * 60 * 1000;
    await proxy.get(id, 48);
    expect(lookups).toBe(2);
  });
});

describe("parseCoAuthors", () => {
  it("reads Co-authored-by trailers, each email once", () => {
    const body = "Some text\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nco-authored-by: Jo <jo@x.io>\nCo-authored-by: Again <NOREPLY@anthropic.com>\nNot-a-trailer <a@b.c>";
    const list = parseCoAuthors(body);
    expect(list.map((a) => [a.name, a.email])).toEqual([
      ["Claude Opus 5.5", "noreply@anthropic.com"],
      ["Jo", "jo@x.io"],
    ]);
    expect(list[0]?.avatar).toBe(avatarId("noreply@anthropic.com"));
    expect(parseCoAuthors("")).toEqual([]);
  });
});

describe("app Content-Security-Policy", () => {
  it("allows only this server: no inline scripts, no third-party images", () => {
    const csp = appCsp(3005);
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).not.toContain("gravatar");
    expect(csp).toContain("connect-src 'self' ws://localhost:3005 ws://127.0.0.1:3005");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it("is sent on pages but leaves a route's own policy alone", async () => {
    const app = Fastify();
    registerCsp(app, 3005);
    app.get("/", async (_req, reply) => reply.type("text/html").send("<!doctype html>"));
    app.get("/own", async (_req, reply) => reply.header("Content-Security-Policy", "default-src 'none'; sandbox").send("x"));
    const page = await app.inject({ method: "GET", url: "/" });
    expect(page.headers["content-security-policy"]).toBe(appCsp(3005));
    const own = await app.inject({ method: "GET", url: "/own" });
    expect(own.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
    await app.close();
  });
});
