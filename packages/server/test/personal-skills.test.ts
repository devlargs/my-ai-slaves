import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Repo } from "@my-ai-slaves/shared";
import { afterEach, describe, expect, it } from "vitest";
import { personalSkillFolders, personalSkillsBridge } from "../src/services/personal-skills";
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

/** ~/.claude/skills: one plain skill folder, one linked in from elsewhere (as `npx skills add` does), and clutter. */
async function personalSkills(): Promise<string> {
  const elsewhere = await filesIn({ "hallmark/SKILL.md": "---\nname: hallmark\ndescription: Design system\n---\nx\n" });
  const dir = await filesIn({
    "polish/SKILL.md": "---\ndescription: Polish the UI\n---\nx\n",
    "deploy/SKILL.md": "---\ndescription: My own deploy\n---\nx\n",
    "synced/notes.txt": "not a skill\n",
    "README.md": "not a skill folder\n",
  });
  await symlink(join(elsewhere, "hallmark"), join(dir, "hallmark"), "junction");
  return dir;
}

const saved = process.env.SLAVES_CLAUDE_SKILLS_DIR;
afterEach(() => {
  process.env.SLAVES_CLAUDE_SKILLS_DIR = saved;
});

describe("personal skills (~/.claude/skills)", () => {
  it("finds the skill folders, linked ones too", async () => {
    expect(await personalSkillFolders(await personalSkills())).toEqual(["deploy", "hallmark", "polish"]);
    expect(await personalSkillFolders(join(await tempDir(), "missing"))).toEqual([]);
  });

  it("lists them with a repo's own, marked personal; the repo's wins a name clash", async () => {
    process.env.SLAVES_CLAUDE_SKILLS_DIR = await personalSkills();
    const dir = await filesIn({ ".claude/skills/deploy/SKILL.md": "---\ndescription: The repo's deploy\n---\nx\n" });
    expect((await listRepoSkills(repo(dir))).skills).toEqual([
      { name: "deploy", kind: "skill", description: "The repo's deploy" },
      { name: "hallmark", kind: "skill", description: "Design system", personal: true },
      { name: "polish", kind: "skill", description: "Polish the UI", personal: true },
    ]);
  });

  it("lists a skill folder the repo links in", async () => {
    const elsewhere = await filesIn({ "x/SKILL.md": "---\ndescription: Linked\n---\nx\n" });
    const dir = await filesIn({ ".claude/skills/.keep": "" });
    await symlink(join(elsewhere, "x"), join(dir, ".claude", "skills", "linked"), "junction");
    expect((await listRepoSkills(repo(dir))).skills).toEqual([{ name: "linked", kind: "skill", description: "Linked" }]);
  });

  it("makes an --add-dir folder whose .claude/skills links to them, kept up to date", async () => {
    const dir = await personalSkills();
    const root = await personalSkillsBridge(dir);
    expect(root).not.toBeNull();
    const skills = join(root as string, ".claude", "skills");
    expect((await readdir(skills)).sort()).toEqual(["deploy", "hallmark", "polish"]);
    expect(await readFile(join(skills, "hallmark", "SKILL.md"), "utf8")).toContain("Design system");

    // A removed skill's link goes; the skill folders themselves are never touched.
    await rm(join(dir, "polish"), { recursive: true });
    expect(await personalSkillsBridge(dir)).toBe(root);
    expect((await readdir(skills)).sort()).toEqual(["deploy", "hallmark"]);
    expect(existsSync(join(dir, "deploy", "SKILL.md"))).toBe(true);
  });

  it("makes none when there are no personal skills", async () => {
    expect(await personalSkillsBridge(join(await tempDir(), "missing"))).toBeNull();
    expect(await personalSkillsBridge(await filesIn({ "synced/x.txt": "" }))).toBeNull();
  });
});
