import type { RepoAvailability } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { mergeShownOrder, repoUsable, usedAccountIds } from "../src/lib/account-usage";

const avail = (state: RepoAvailability["state"]): RepoAvailability => ({ state, message: null, checkedAt: null });
const repo = (chain: string[], state: RepoAvailability["state"] = "ok", needsPath = false) => ({
  accountChain: chain,
  availability: avail(state),
  needsPath,
});

describe("repoUsable", () => {
  it("is false for an unreachable repo, a missing folder or a path not set here", () => {
    expect(repoUsable(repo([]))).toBe(true);
    expect(repoUsable(repo([], "checking"))).toBe(true);
    expect(repoUsable(repo([], "unreachable"))).toBe(false);
    expect(repoUsable(repo([], "path-missing"))).toBe(false);
    expect(repoUsable(repo([], "ok", true))).toBe(false);
  });
});

describe("usedAccountIds", () => {
  const ids = ["personal", "wiser", "dev", "tinsel"];

  it("keeps only accounts chained by a usable repo", () => {
    const repos = [repo(["personal", "wiser"]), repo(["dev"], "unreachable"), repo(["tinsel"], "ok", true)];
    expect([...usedAccountIds(ids, repos)]).toEqual(["personal", "wiser"]);
  });

  it("keeps an account just added on the page", () => {
    expect([...usedAccountIds(ids, [repo(["personal"])], new Set(["tinsel"]))]).toEqual(["personal", "tinsel"]);
  });

  it("lists every account with no repos, or before they load", () => {
    expect([...usedAccountIds(ids, [])]).toEqual(ids);
    expect([...usedAccountIds(ids, undefined)]).toEqual(ids);
  });

  it("ignores a chain entry that is no account", () => {
    expect([...usedAccountIds(["a"], [repo(["a", "gone"])])]).toEqual(["a"]);
  });
});

describe("mergeShownOrder", () => {
  it("keeps folded accounts in their places", () => {
    expect(mergeShownOrder(["a", "x", "b"], ["b", "a"])).toEqual(["b", "x", "a"]);
    expect(mergeShownOrder(["x", "a", "y", "b", "c"], ["c", "a", "b"])).toEqual(["x", "c", "y", "a", "b"]);
  });
});
