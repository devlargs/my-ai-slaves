import type { Committer, GithubIssueStatus, RemoteHost, Repo, RepoView, TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { NO_LABEL } from "../src/pages/repos/repos.types";
import {
  backlogContents,
  backlogOf,
  collectLabels,
  committerText,
  errorText,
  examplePath,
  filterReposByLabel,
  folderNameOf,
  hasLabel,
  hostOptionLabel,
  issueCheckText,
  issueStatusText,
  minutesAgo,
  missingProviders,
  normalizeLabel,
  pickedCommitter,
  remoteAccountLabel,
  repoIdFromHash,
  repoLock,
  resolveLabelFilter,
  sortRepos,
} from "../src/pages/repos/repos.utils";

const repo = (name: string, labels: string[] = []): Repo => ({ id: name, name, labels }) as unknown as Repo;
const view = (fields: Partial<RepoView> & { state?: RepoView["availability"]["state"] }): RepoView =>
  ({
    id: "r",
    path: "/x/r",
    host: null,
    needsPath: false,
    ...fields,
    availability: { state: fields.state ?? "ok", message: null },
  }) as unknown as RepoView;

describe("sortRepos", () => {
  it("sorts by name, case-insensitive, numbers in order, without changing the input", () => {
    const input = [repo("b"), repo("repo-10"), repo("A"), repo("repo-2")];
    expect(sortRepos(input).map((r) => r.name)).toEqual(["A", "b", "repo-2", "repo-10"]);
    expect(input[0]?.name).toBe("b");
  });
});

describe("collectLabels", () => {
  it("counts each label case-insensitively, keeping the first spelling, sorted", () => {
    expect(collectLabels([repo("a", ["Work", "personal"]), repo("b", ["work"]), repo("c")])).toEqual([
      { label: "personal", count: 1 },
      { label: "Work", count: 2 },
    ]);
  });

  it("is empty without labels", () => {
    expect(collectLabels([repo("a")])).toEqual([]);
  });
});

describe("resolveLabelFilter / filterReposByLabel", () => {
  const labels = [{ label: "Work", count: 1 }];
  const repos = [repo("a", ["Work"]), repo("b", ["home"]), repo("c")];

  it("resolves the saved filter to the label's spelling, NO_LABEL, or null", () => {
    expect(resolveLabelFilter("work", labels)).toBe("Work");
    expect(resolveLabelFilter(NO_LABEL, labels)).toBe(NO_LABEL);
    expect(resolveLabelFilter("gone", labels)).toBeNull();
    expect(resolveLabelFilter(null, labels)).toBeNull();
    expect(resolveLabelFilter("", labels)).toBeNull();
  });

  it("filters by label, by no label, or not at all", () => {
    expect(filterReposByLabel(repos, null).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(filterReposByLabel(repos, "WORK").map((r) => r.id)).toEqual(["a"]);
    expect(filterReposByLabel(repos, NO_LABEL).map((r) => r.id)).toEqual(["c"]);
  });
});

describe("repoIdFromHash", () => {
  it("reads ?repo= from the hash", () => {
    expect(repoIdFromHash("#/repos?repo=abc")).toBe("abc");
    expect(repoIdFromHash("#/repos")).toBeNull();
    expect(repoIdFromHash("#/repos?other=1")).toBeNull();
  });
});

describe("repoLock", () => {
  it("locks an unreachable repo", () => {
    expect(repoLock(view({ state: "unreachable" }))).toEqual({ unreachable: true, pathMissing: false, locked: true });
  });

  it("locks a local repo whose path is missing or not set", () => {
    expect(repoLock(view({ state: "path-missing" })).pathMissing).toBe(true);
    expect(repoLock(view({ needsPath: true })).locked).toBe(true);
  });

  it("never marks a remote repo's path as missing", () => {
    expect(repoLock(view({ host: "box", needsPath: true, state: "path-missing" })).pathMissing).toBe(false);
  });

  it("leaves a reachable repo unlocked", () => {
    expect(repoLock(view({}))).toEqual({ unreachable: false, pathMissing: false, locked: false });
  });
});

describe("folderNameOf", () => {
  it("takes the last part of either kind of path, or the id", () => {
    expect(folderNameOf({ id: "x", path: "/Users/me/code/app/" })).toBe("app");
    expect(folderNameOf({ id: "x", path: "C:\\code\\win-app" })).toBe("win-app");
    expect(folderNameOf({ id: "x", path: "" })).toBe("x");
  });
});

describe("labels", () => {
  it("normalizes whitespace", () => {
    expect(normalizeLabel("  my   big\tlabel ")).toBe("my big label");
    expect(normalizeLabel("   ")).toBe("");
  });

  it("finds a label case-insensitively", () => {
    expect(hasLabel(["Work"], "work")).toBe(true);
    expect(hasLabel(["Work"], "home")).toBe(false);
  });
});

describe("hostOptionLabel", () => {
  const host = (h: string, hostname: string | null): RemoteHost => ({ host: h, hostname, recentFolders: [] });
  it("adds the hostname only when it differs", () => {
    expect(hostOptionLabel(host("box", "box.example.com"))).toBe("box (box.example.com)");
    expect(hostOptionLabel(host("box", "box"))).toBe("box");
    expect(hostOptionLabel(host("box", null))).toBe("box");
  });
});

describe("committers", () => {
  const c = (id: string, label?: string): Committer => ({ id, name: "Ann", email: "ann@x.io", label }) as Committer;

  it("formats with and without a label", () => {
    expect(committerText(c("1", "Work"))).toBe("Work · Ann <ann@x.io>");
    expect(committerText(c("1"))).toBe("Ann <ann@x.io>");
  });

  it("falls back for a missing or deleted committer", () => {
    expect(pickedCommitter([c("1")], "1", "__default__")).toBe("1");
    expect(pickedCommitter([c("1")], "gone", "__default__")).toBe("__default__");
    expect(pickedCommitter([c("1")], null, "__default__")).toBe("__default__");
  });
});

describe("minutesAgo", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  it("says just now under half a minute, then minutes", () => {
    expect(minutesAgo("2026-01-01T12:00:00Z", now)).toBe("just now");
    expect(minutesAgo("2026-01-01T12:00:20Z", now)).toBe("just now");
    expect(minutesAgo("2026-01-01T11:55:00Z", now)).toBe("5 min ago");
  });
});

describe("GitHub issue texts", () => {
  const status = (fields: Partial<GithubIssueStatus>): GithubIssueStatus => ({
    polling: true,
    slug: "me/app",
    lastPollAt: null,
    error: null,
    ...fields,
  });
  const now = Date.parse("2026-01-01T12:00:00Z");

  it("describes a check", () => {
    expect(issueCheckText({ ...status({}), queued: 0 })).toBe("No issues to queue");
    expect(issueCheckText({ ...status({}), queued: 1 })).toBe("Queued 1 issue");
    expect(issueCheckText({ ...status({}), queued: 3 })).toBe("Queued 3 issues");
    expect(issueCheckText({ ...status({ error: "boom" }), queued: 0 })).toBeNull();
  });

  it("picks the status line", () => {
    expect(issueStatusText(undefined, null, now)).toBeNull();
    expect(issueStatusText(status({ error: "no remote" }), "Queued 1 issue", now)).toBe("no remote");
    expect(issueStatusText(status({ polling: false }), "Queued 1 issue", now)).toBe("me/app · Queued 1 issue");
    expect(issueStatusText(status({ polling: false }), null, now)).toBe("Issue polling is off in Settings");
    expect(issueStatusText(status({ lastPollAt: "2026-01-01T11:58:00Z" }), null, now)).toBe("me/app · checked 2 min ago");
    expect(issueStatusText(status({}), null, now)).toBeNull();
  });
});

describe("remote accounts", () => {
  it("lists the providers without an account on the host", () => {
    expect(missingProviders([])).toEqual(["claude-code", "cursor-agent", "antigravity"]);
    expect(missingProviders([{ provider: "cursor-agent" }])).toEqual(["claude-code", "antigravity"]);
  });

  it("names a new account after the host and CLI, avoiding taken ids", () => {
    expect(remoteAccountLabel("Box.example.com", "claude-code", [])).toBe("box-claude");
    expect(remoteAccountLabel("my box", "antigravity", [])).toBe("my-box-gemini");
    expect(remoteAccountLabel("box", "cursor-agent", [{ id: "box-cursor" }, { id: "box-cursor-2" }])).toBe("box-cursor-3");
    expect(remoteAccountLabel(".x", "claude-code", [])).toBe("remote-claude");
  });
});

describe("errorText / examplePath", () => {
  it("shows an error's message or the value", () => {
    expect(errorText(new Error("nope"))).toBe("nope");
    expect(errorText("plain")).toBe("plain");
  });

  it("gives a path in this computer's style", () => {
    expect(examplePath("PC")).toBe("C:\\Users\\you\\code\\my-repo");
    expect(examplePath("Mac")).toBe("/Users/you/code/my-repo");
  });
});

describe("backlog", () => {
  const item = (id: string, fields: Partial<TaskView> = {}): TaskView =>
    ({ id, repo: "app", backlog: true, promptIds: [], repoPromptIds: null, extraRepos: [], attachments: [], ...fields }) as unknown as TaskView;

  it("lists the items whose main repo it is, not its other drafts", () => {
    const tasks = [
      item("a"),
      item("draft", { backlog: undefined }),
      item("web", { repo: "web", extraRepos: [{ repo: "app", promptIds: [] }] }),
      item("b"),
    ];
    expect(backlogOf(tasks, "app").map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("says what an item carries", () => {
    expect(backlogContents(item("a"))).toEqual([]);
    expect(backlogContents(item("a", { promptIds: ["p"], repoPromptIds: ["q"], attachments: [{}] as TaskView["attachments"] }))).toEqual(["2 prompts", "1 file"]);
  });
});
