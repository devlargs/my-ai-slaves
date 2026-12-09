import type { AccountView, RepoView } from "@my-ai-slaves/shared";
import { describe, expect, it, vi } from "vitest";
import {
  accountOptions,
  capitalize,
  effortOptions,
  emptyComposer,
  extraPromptIds,
  listedAccounts,
  modelOptions,
  modelTitle,
  notClaude,
  parseEffort,
  previewLayers,
  reconcileRepos,
  usableRepos,
} from "@/pages/queue/composer/composer.utils";
import { CHAIN, DEFAULT_PICK } from "@/pages/queue/drafts";

const repo = (id: string, fields: Partial<RepoView> = {}): RepoView =>
  ({ id, host: null, needsPath: false, availability: { state: "ok" }, ...fields }) as unknown as RepoView;

describe("composer utils", () => {
  it("capitalizes and reads a saved effort", () => {
    expect(capitalize("opus")).toBe("Opus");
    expect(parseEffort("high")).toBe("high");
    expect(parseEffort("bogus")).toBe(DEFAULT_PICK);
    expect(parseEffort(null)).toBe(DEFAULT_PICK);
  });

  it("empties the composer: message, files, prompts and mode", () => {
    const parts = {
      setMessage: vi.fn(),
      files: { clear: vi.fn() },
      bound: { setIds: vi.fn() },
      repoSets: { resetToDefaults: vi.fn() },
      setMode: vi.fn(),
    };
    emptyComposer(parts);
    expect(parts.setMessage).toHaveBeenCalledWith("");
    expect(parts.files.clear).toHaveBeenCalled();
    expect(parts.bound.setIds).toHaveBeenCalledWith([]);
    expect(parts.repoSets.resetToDefaults).toHaveBeenCalled();
    expect(parts.setMode).toHaveBeenCalledWith("auto");
  });

  it("drops repos without a folder on this machine", () => {
    const repos = [repo("a"), repo("b", { needsPath: true }), repo("c", { availability: { state: "path-missing" } } as Partial<RepoView>)];
    expect(usableRepos(repos)?.map((r) => r.id)).toEqual(["a"]);
    expect(usableRepos(undefined)).toBeUndefined();
  });

  it("falls back to the first repo and keeps only extras on the same machine", () => {
    const repos = [repo("a"), repo("b"), repo("remote", { host: "box" } as Partial<RepoView>)];
    expect(reconcileRepos(repos, "gone", ["b", "remote", "gone"])).toEqual({ main: "a", extras: ["b"] });
    expect(reconcileRepos(repos, "b", ["b"])).toEqual({ main: "b", extras: [] });
  });

  it("lists models (and an unknown one), efforts and accounts", () => {
    const models = modelOptions(DEFAULT_PICK);
    expect(models[0]).toEqual({ value: DEFAULT_PICK, label: "Default model" });
    expect(models.some((m) => m.label === "Opus")).toBe(true);
    expect(modelOptions("claude-x").at(-1)).toEqual({ value: "claude-x", label: "claude-x" });
    expect(effortOptions().map((e) => e.label)).toContain("Extra high");
    const accounts = [{ id: "w", label: "Work", status: "ok" }] as unknown as AccountView[];
    expect(accountOptions(accounts, false)).toEqual([
      { value: CHAIN, label: "Repo's account chain" },
      { value: "w", label: "Work · ok" },
    ]);
    expect(accountOptions(accounts, true)).toEqual([{ value: "w", label: "Work · ok" }]);
  });

  it("lists only the subscriptions a usable repo uses, plus the picked one", () => {
    const acc = (id: string) => ({ id, label: id, status: "available" }) as unknown as AccountView;
    const all = ["personal", "dev", "gemini"].map(acc);
    const repos = [
      repo("app", { accountChain: ["personal"] }),
      repo("remote", { host: "dev", accountChain: ["dev"], availability: { state: "unreachable" } } as Partial<RepoView>),
    ];
    const ids = (list: AccountView[]) => list.map((a) => a.id);
    expect(ids(listedAccounts(all, repos, CHAIN))).toEqual(["personal"]);
    // A loaded draft's unused override stays listed.
    expect(ids(listedAccounts(all, repos, "gemini"))).toEqual(["personal", "gemini"]);
    // No repos known: every account.
    expect(ids(listedAccounts(all, undefined, CHAIN))).toEqual(["personal", "dev", "gemini"]);
    // None used among those that can take the task (a no-repo task's local accounts): all of them.
    expect(ids(listedAccounts([acc("gemini")], repos, CHAIN))).toEqual(["gemini"]);
  });

  it("knows when model and effort don't apply", () => {
    expect(notClaude("cursor-agent")).toBe(true);
    expect(notClaude("claude-code")).toBe(false);
    expect(modelTitle(true, "antigravity")).toContain("Gemini uses");
    expect(modelTitle(true, "cursor-agent")).toContain("Cursor uses");
  });

  it("collects the other repos' ticked prompts that have loaded", () => {
    expect(extraPromptIds(["a", "b"], (r) => (r === "a" ? ["p"] : undefined))).toEqual({ a: ["p"] });
  });

  it("shows optional preview layers only when included", () => {
    const layers = [
      { name: "global", included: false },
      { name: "repo", included: false },
      { name: "prompts", included: true },
    ] as const;
    expect(previewLayers([...layers]).map((l) => l.name)).toEqual(["global", "prompts"]);
  });
});
