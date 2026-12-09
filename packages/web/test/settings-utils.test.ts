import type { AccountView, Committer, DataFileRecovery, DesktopUpdateState, Settings, SshHosts } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { SAME_HOST } from "../src/pages/settings/settings.types";
import {
  addCommitter,
  committerDirty,
  committerFromFields,
  committerValid,
  isValidEmail,
  removeCommitter,
  replaceCommitter,
} from "../src/pages/settings/committers.utils";
import { topDataItems, updateInProgress, updateLine, usageBarWidth } from "../src/pages/settings/desktop-app.utils";
import {
  clampPollMinutes,
  defaultLabelForHost,
  errorMessage,
  fileName,
  generalDirty,
  hasAccountOn,
  isValidLabel,
  modelOrNull,
  needsLogin,
  nextDraft,
  numberOrOne,
  onlyBackups,
  recoveryDetail,
  showsUsageBars,
  sshAliasFromValue,
  sshHostMissing,
  sshHostOptions,
} from "../src/pages/settings/settings.utils";

const settings = (patch: Partial<Settings> = {}): Settings =>
  ({
    basePrompt: "",
    maxParallelTasks: 2,
    limitCooldownMinutes: 60,
    commitAvatars: false,
    githubIssuePolling: false,
    githubIssuePollMinutes: 5,
    committers: [],
    defaultCommitterId: null,
    providers: {},
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  }) as unknown as Settings;

const draftOf = (s: Settings) => {
  const { updatedAt: _u, ...rest } = s;
  return rest;
};

const ann: Committer = { id: "a", name: "Ann", email: "ann@example.com", label: null };
const bob: Committer = { id: "b", name: "Bob", email: "bob@example.com", label: "Work" };

describe("errorMessage", () => {
  it("takes an Error's message, else the value as text", () => {
    expect(errorMessage(new Error("nope"))).toBe("nope");
    expect(errorMessage("plain")).toBe("plain");
  });
});

describe("SSH hosts", () => {
  const host = (patch: Partial<SshHosts["hosts"][number]> = {}): SshHosts["hosts"][number] =>
    ({ host: "box", alias: null, inConfig: true, usedBy: [], ...patch }) as SshHosts["hosts"][number];
  const local = [
    { host: "box", hostname: "10.0.0.1" },
    { host: "other", hostname: "other.lan" },
    { host: "bare", hostname: null },
  ] as unknown as SshHosts["local"];

  it("offers the saved name first, then every other local host", () => {
    expect(sshHostOptions(host(), local)).toEqual([
      { value: SAME_HOST, label: "box (same name)" },
      { value: "other", label: "other (other.lan)" },
      { value: "bare", label: "bare" },
    ]);
    expect(sshHostOptions(host({ inConfig: false }), [])[0]?.label).toBe("box (not in ~/.ssh/config)");
  });

  it("is missing only when neither mapped nor in ~/.ssh/config", () => {
    expect(sshHostMissing(host({ inConfig: false }))).toBe(true);
    expect(sshHostMissing(host({ inConfig: false, alias: "other" }))).toBe(false);
    expect(sshHostMissing(host())).toBe(false);
  });

  it("maps the same-name option back to no alias", () => {
    expect(sshAliasFromValue(SAME_HOST)).toBeNull();
    expect(sshAliasFromValue("other")).toBe("other");
  });
});

describe("data file recoveries", () => {
  const rec = (patch: Partial<DataFileRecovery>): DataFileRecovery =>
    ({ file: "/x/queue.json", backup: "/x/queue.json.bak", reason: "", outcome: "backup", dropped: [], ...patch }) as DataFileRecovery;

  it("takes the file name from either path separator", () => {
    expect(fileName("/a/b/settings.json")).toBe("settings.json");
    expect(fileName("C:\\data\\queue.json")).toBe("queue.json");
  });

  it("knows when every entry is a pre-sync backup", () => {
    expect(onlyBackups([rec({}), rec({})])).toBe(true);
    expect(onlyBackups([rec({}), rec({ outcome: "recovered" })])).toBe(false);
  });

  it("describes each outcome", () => {
    expect(recoveryDetail(rec({}))).toBe(": copied before the first cloud sync");
    expect(recoveryDetail(rec({ outcome: "salvaged", dropped: ["t1"] }))).toBe(": dropped 1 invalid entry (t1), kept the rest");
    expect(recoveryDetail(rec({ outcome: "salvaged", dropped: ["t1", "t2"] }))).toBe(
      ": dropped 2 invalid entries (t1, t2), kept the rest",
    );
    expect(recoveryDetail(rec({ outcome: "recovered" }))).toBe(": couldn't be read, so it was reset to blank");
  });
});

describe("accounts", () => {
  it("validates labels", () => {
    expect(isValidLabel("work_1-claude")).toBe(true);
    expect(isValidLabel("")).toBe(false);
    expect(isValidLabel("-lead")).toBe(false);
    expect(isValidLabel("Upper")).toBe(false);
    expect(isValidLabel("a".repeat(65))).toBe(false);
  });

  it("suggests a label from an SSH host", () => {
    expect(defaultLabelForHost("Build.Server.lan")).toBe("build-claude");
    expect(defaultLabelForHost("my box")).toBe("my-box-claude");
  });

  it("finds a provider's account on a host or this computer", () => {
    const accounts = [
      { provider: "cursor-agent", host: null },
      { provider: "antigravity", host: "box" },
    ] as unknown as AccountView[];
    expect(hasAccountOn(accounts, null, "cursor-agent")).toBe(true);
    expect(hasAccountOn(accounts, "box", "cursor-agent")).toBe(false);
    expect(hasAccountOn(accounts, "box", "antigravity")).toBe(true);
    expect(hasAccountOn(accounts, null, "antigravity")).toBe(false);
  });

  it("needs a login when logged out or unknown", () => {
    expect(needsLogin({ status: "logged-out" })).toBe(true);
    expect(needsLogin({ status: "unknown" })).toBe(true);
    expect(needsLogin({ status: "limited" })).toBe(false);
  });

  it("shows usage bars only with a session or weekly limit", () => {
    expect(showsUsageBars({ usageLimits: undefined })).toBe(false);
    expect(showsUsageBars({ usageLimits: {} } as Pick<AccountView, "usageLimits">)).toBe(false);
    expect(showsUsageBars({ usageLimits: { session: {} } } as unknown as Pick<AccountView, "usageLimits">)).toBe(true);
  });
});

describe("committers", () => {
  it("validates name and email", () => {
    expect(isValidEmail(" a@b.co ")).toBe(true);
    expect(isValidEmail("a@b")).toBe(false);
    expect(committerValid("Ann", "ann@example.com")).toBe(true);
    expect(committerValid("  ", "ann@example.com")).toBe(false);
    expect(committerValid("Ann", "nope")).toBe(false);
  });

  it("builds a committer from trimmed fields, a blank label being none", () => {
    expect(committerFromFields("id", { name: " Ann ", email: " ann@example.com ", label: "  " })).toEqual({
      id: "id",
      name: "Ann",
      email: "ann@example.com",
      label: null,
    });
  });

  it("is dirty only when a trimmed field differs", () => {
    expect(committerDirty(ann, { name: " Ann", email: "ann@example.com ", label: "" })).toBe(false);
    expect(committerDirty(ann, { name: "Ann", email: "ann@example.com", label: "Home" })).toBe(true);
    expect(committerDirty(bob, { name: "Bob", email: "bob@example.com", label: "Work" })).toBe(false);
  });

  it("makes the first committer the default", () => {
    expect(addCommitter({ committers: [], defaultCommitterId: null }, ann)).toEqual({
      committers: [ann],
      defaultCommitterId: "a",
    });
    expect(addCommitter({ committers: [ann], defaultCommitterId: "a" }, bob)).toEqual({
      committers: [ann, bob],
      defaultCommitterId: "a",
    });
  });

  it("replaces an edited committer in place", () => {
    const edited = { ...ann, name: "Annie" };
    expect(replaceCommitter({ committers: [ann, bob], defaultCommitterId: "b" }, edited)).toEqual({
      committers: [edited, bob],
      defaultCommitterId: "b",
    });
  });

  it("clears the default when it is removed", () => {
    expect(removeCommitter({ committers: [ann, bob], defaultCommitterId: "a" }, "a")).toEqual({
      committers: [bob],
      defaultCommitterId: null,
    });
    expect(removeCommitter({ committers: [ann, bob], defaultCommitterId: "a" }, "b")).toEqual({
      committers: [ann],
      defaultCommitterId: "a",
    });
  });
});

describe("general settings", () => {
  it("ignores the saved time and committers when telling unsaved edits", () => {
    const saved = settings();
    expect(generalDirty(saved, draftOf(saved))).toBe(false);
    expect(generalDirty(saved, { ...draftOf(saved), committers: [ann], defaultCommitterId: "a" })).toBe(false);
    expect(generalDirty(saved, { ...draftOf(saved), basePrompt: "hi" })).toBe(true);
  });

  it("shows new settings unless there are unsaved edits", () => {
    const before = settings();
    const incoming = settings({ basePrompt: "from the other machine", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(nextDraft(null, null, incoming)).toEqual(draftOf(incoming));
    expect(nextDraft(draftOf(before), before, incoming)).toEqual(draftOf(incoming));
    const edited = { ...draftOf(before), maxParallelTasks: 4 };
    expect(nextDraft(edited, before, incoming)).toBe(edited);
  });

  it("parses the number fields", () => {
    expect(modelOrNull("  ")).toBeNull();
    expect(modelOrNull(" opus ")).toBe(" opus ");
    expect(numberOrOne("")).toBe(1);
    expect(numberOrOne("0")).toBe(1);
    expect(numberOrOne("7")).toBe(7);
    expect(clampPollMinutes("")).toBe(1);
    expect(clampPollMinutes("2.6")).toBe(3);
    expect(clampPollMinutes("-5")).toBe(1);
    expect(clampPollMinutes("5000")).toBe(1440);
  });
});

describe("desktop app", () => {
  it("lists the five biggest non-empty items", () => {
    const items = [10, 0, 9, 8, 7, 6, 5].map((bytes, i) => ({ name: `i${i}`, dir: false, bytes, files: 1 }));
    const usage = { bytes: 45, files: 7, items, cloudDrive: null, measuredAt: "" };
    expect(topDataItems(usage).map((i) => i.name)).toEqual(["i0", "i2", "i3", "i4", "i5"]);
    expect(topDataItems(undefined)).toEqual([]);
  });

  it("draws a bar at least 2% wide", () => {
    expect(usageBarWidth(50, 100)).toBe("50%");
    expect(usageBarWidth(1, 1000)).toBe("2%");
    expect(usageBarWidth(0, undefined)).toBe("2%");
  });

  it("knows when an update is in progress", () => {
    expect(updateInProgress("downloading")).toBe(true);
    expect(updateInProgress("installing")).toBe(true);
    expect(updateInProgress("available")).toBe(false);
  });

  it("says what the updater is doing", () => {
    const update = (patch: Partial<DesktopUpdateState>): DesktopUpdateState => ({
      status: "idle",
      currentVersion: "1.0.0",
      newVersion: "1.1.0",
      percent: 40,
      releaseUrl: null,
      error: null,
      checkedAt: null,
      rosetta: false,
      ...patch,
    });
    expect(updateLine(true, "latest", null, "")).toBe("Checking for updates…");
    expect(updateLine(false, "latest", update({}), "just now")).toBe("This is the latest version (just now).");
    expect(updateLine(false, "latest", update({}), "")).toBe("This is the latest version.");
    expect(updateLine(false, "available", update({}), "")).toBe("Version 1.1.0 is available.");
    expect(updateLine(false, "available", update({ rosetta: true }), "")).toBe(
      "The Apple Silicon build of version 1.1.0 is ready to install.",
    );
    expect(updateLine(false, "downloading", update({}), "")).toBe("Downloading 1.1.0… 40%");
    expect(updateLine(false, "error", update({}), "")).toBe("The last check failed.");
    expect(updateLine(false, "error", update({ error: "offline" }), "")).toBe("offline");
    expect(updateLine(false, "idle", null, "")).toBe("Checks on launch and every 6 hours.");
  });
});
