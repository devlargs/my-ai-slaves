import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Repo } from "@my-ai-slaves/shared";
import { afterEach, describe, expect, it } from "vitest";
import { personalClaudeArgs, personalSkillFolders, personalSkillsBridge } from "../src/services/personal-skills";
import { listRepoSkills } from "../src/services/repo-skills";
import { tempDir } from "./helpers";

const repo = (path: string) => ({ id: "demo", name: "demo", path, host: null }) as unknown as Repo;

async function filesIn(files: Record<string, string>): Promise<string> {
  const dir = await tempDir();
  for (const [rel, text] of Object.entries(files)) {
    const path = join(dir, ...rel.split("/"));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  return dir;
}

/** ~/.claude: skills (one plain folder, one linked in from elsewhere as `npx skills add` does, and clutter) and a command. */
async function personalClaude(extra: Record<string, string> = {}): Promise<string> {
  const elsewhere = await filesIn({ "hallmark/SKILL.md": "---\nname: hallmark\ndescription: Design system\n---\nx\n" });
  const home = await filesIn({
    "skills/polish/SKILL.md": "---\ndescription: Polish the UI\n---\nx\n",
    "skills/deploy/SKILL.md": "---\ndescription: My own deploy\n---\nx\n",
    "skills/synced/notes.txt": "not a skill\n",
    "skills/README.md": "not a skill folder\n",
    ...extra,
  });
  await symlink(join(elsewhere, "hallmark"), join(home, "skills", "hallmark"), "junction");
  return home;
}

/** A plugin installed for you, as Claude Code records it: installed_plugins.json + settings.json's enabledPlugins. */
async function withPlugins(home: string, plugins: { key: string; files: Record<string, string>; enabled?: boolean; scope?: string }[]) {
  const installed: Record<string, unknown[]> = {};
  const enabledPlugins: Record<string, boolean> = {};
  for (const plugin of plugins) {
    const dir = await filesIn(plugin.files);
    installed[plugin.key] = [{ scope: plugin.scope ?? "user", installPath: dir, version: "1.0.0" }];
    if (plugin.enabled !== undefined) enabledPlugins[plugin.key] = plugin.enabled;
  }
  await mkdir(join(home, "plugins"), { recursive: true });
  await writeFile(join(home, "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: installed }));
  await writeFile(join(home, "settings.json"), JSON.stringify({ enabledPlugins }));
}

const saved = process.env.SLAVES_CLAUDE_HOME;
afterEach(() => {
  process.env.SLAVES_CLAUDE_HOME = saved;
});

describe("personal skills (~/.claude)", () => {
  it("finds the skill folders, linked ones too", async () => {
    expect(await personalSkillFolders(join(await personalClaude(), "skills"))).toEqual(["deploy", "hallmark", "polish"]);
    expect(await personalSkillFolders(join(await tempDir(), "missing"))).toEqual([]);
  });

  it("lists them with a repo's own, marked personal; the repo's wins a name clash", async () => {
    process.env.SLAVES_CLAUDE_HOME = await personalClaude();
    const dir = await filesIn({ ".claude/skills/deploy/SKILL.md": "---\ndescription: The repo's deploy\n---\nx\n" });
    expect((await listRepoSkills(repo(dir))).skills).toEqual([
      { name: "deploy", kind: "skill", description: "The repo's deploy" },
      { name: "hallmark", kind: "skill", description: "Design system", personal: true },
      { name: "polish", kind: "skill", description: "Polish the UI", personal: true },
    ]);
  });

  it("lists your commands and your plugins' skills and commands; a turned-off or hooks-only plugin is left out", async () => {
    const home = await personalClaude({
      "commands/standup.md": "---\ndescription: Write my standup\n---\nx\n",
      "commands/polish.md": "the polish skill wins\n",
    });
    await withPlugins(home, [
      {
        key: "speckit@market",
        files: {
          ".claude-plugin/plugin.json": JSON.stringify({ name: "speckit" }),
          "skills/specify/SKILL.md": "---\nname: \"specify\"\ndescription: \"Write the spec\"\n---\nx\n",
          "commands/plan.md": "---\ndescription: Plan it\n---\nx\n",
        },
        enabled: true,
      },
      { key: "off@market", files: { "skills/x/SKILL.md": "---\ndescription: Off\n---\n" }, enabled: false },
      { key: "hooks@market", files: { "hooks/hooks.json": "{}" } },
      { key: "elsewhere@market", files: { "skills/y/SKILL.md": "---\ndescription: Project\n---\n" }, scope: "project" },
    ]);
    process.env.SLAVES_CLAUDE_HOME = home;
    const dir = await filesIn({ ".claude/.keep": "" });
    expect((await listRepoSkills(repo(dir))).skills).toEqual([
      { name: "deploy", kind: "skill", description: "My own deploy", personal: true },
      { name: "hallmark", kind: "skill", description: "Design system", personal: true },
      { name: "polish", kind: "skill", description: "Polish the UI", personal: true },
      { name: "speckit:plan", kind: "command", description: "Plan it", personal: true, plugin: "speckit" },
      { name: "speckit:specify", kind: "skill", description: "Write the spec", personal: true, plugin: "speckit" },
      { name: "standup", kind: "command", description: "Write my standup", personal: true },
    ]);
  });

  it("lists a skill folder the repo links in", async () => {
    const elsewhere = await filesIn({ "x/SKILL.md": "---\ndescription: Linked\n---\nx\n" });
    const dir = await filesIn({ ".claude/skills/.keep": "" });
    await symlink(join(elsewhere, "x"), join(dir, ".claude", "skills", "linked"), "junction");
    expect((await listRepoSkills(repo(dir))).skills).toEqual([{ name: "linked", kind: "skill", description: "Linked" }]);
  });

  it("makes an --add-dir folder whose .claude/skills links to them, kept up to date", async () => {
    const home = await personalClaude();
    const root = await personalSkillsBridge(home);
    expect(root).not.toBeNull();
    const skills = join(root as string, ".claude", "skills");
    expect((await readdir(skills)).sort()).toEqual(["deploy", "hallmark", "polish"]);
    expect(await readFile(join(skills, "hallmark", "SKILL.md"), "utf8")).toContain("Design system");

    // A removed skill's link goes; the skill folders themselves are never touched.
    await rm(join(home, "skills", "polish"), { recursive: true });
    expect(await personalSkillsBridge(home)).toBe(root);
    expect((await readdir(skills)).sort()).toEqual(["deploy", "hallmark"]);
    expect(existsSync(join(home, "skills", "deploy", "SKILL.md"))).toBe(true);
  });

  it("turns your commands into skill folders there (a skill of the same name wins), removed when the command is", async () => {
    const home = await personalClaude({ "commands/standup.md": "---\ndescription: Write my standup\n---\nDo it\n", "commands/deploy.md": "loses\n" });
    const root = await personalSkillsBridge(home);
    const skills = join(root as string, ".claude", "skills");
    expect((await readdir(skills)).sort()).toEqual(["deploy", "hallmark", "polish", "standup"]);
    expect(await readFile(join(skills, "standup", "SKILL.md"), "utf8")).toContain("Do it");
    expect(await readFile(join(skills, "deploy", "SKILL.md"), "utf8")).toContain("My own deploy");

    await writeFile(join(home, "commands", "standup.md"), "---\ndescription: Write my standup\n---\nDo it better\n");
    await personalSkillsBridge(home);
    expect(await readFile(join(skills, "standup", "SKILL.md"), "utf8")).toContain("Do it better");

    await rm(join(home, "commands", "standup.md"));
    await personalSkillsBridge(home);
    expect((await readdir(skills)).sort()).toEqual(["deploy", "hallmark", "polish"]);
  });

  it("makes none when there is nothing of yours", async () => {
    expect(await personalSkillsBridge(join(await tempDir(), "missing"))).toBeNull();
    expect(await personalSkillsBridge(await filesIn({ "skills/synced/x.txt": "" }))).toBeNull();
  });

  it("adds a --plugin-dir per plugin of yours the account doesn't have installed itself", async () => {
    const home = await tempDir();
    await withPlugins(home, [
      { key: "speckit@market", files: { "skills/specify/SKILL.md": "x" } },
      { key: "mine@market", files: { "commands/go.md": "x" }, enabled: true },
      { key: "hooks@market", files: { "hooks/hooks.json": "{}" }, enabled: true },
    ]);
    const installed = JSON.parse(await readFile(join(home, "plugins", "installed_plugins.json"), "utf8")).plugins;
    const dirOf = (key: string) => installed[key][0].installPath as string;
    const configDir = await filesIn({ "plugins/installed_plugins.json": JSON.stringify({ plugins: { "mine@market": [] } }) });
    expect(await personalClaudeArgs(configDir, home)).toEqual(["--plugin-dir", dirOf("speckit@market")]);
    expect(await personalClaudeArgs(await tempDir(), home)).toEqual(["--plugin-dir", dirOf("mine@market"), "--plugin-dir", dirOf("speckit@market")]);
    expect(await personalClaudeArgs(await tempDir(), join(await tempDir(), "missing"))).toEqual([]);
  });
});
