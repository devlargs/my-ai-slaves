import { chmod, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Repo, matchSkills, skillRefs, skillSegments, slashQuery } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { ClaudeStreamParser } from "../src/providers/claude-code/parse-stream";
import { listRepoSkills, parseFrontmatter } from "../src/services/repo-skills";
import { tempDir } from "./helpers";

const FAKE_SSH = join(resolve(fileURLToPath(new URL("./fixtures", import.meta.url))), "fake-ssh.mjs");

const repo = (path: string, host: string | null = null) => ({ id: "demo", name: "demo", path, host }) as unknown as Repo;

async function repoWith(files: Record<string, string>): Promise<string> {
  const dir = await tempDir();
  for (const [rel, text] of Object.entries(files)) {
    const path = join(dir, ...rel.split("/"));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  return dir;
}

const FILES = {
  ".claude/skills/review/SKILL.md": "---\nname: review-pr\ndescription: \"Review the open PR\"\nargument-hint: [pr-number]\n---\nReview $ARGUMENTS\n",
  ".claude/skills/deploy/SKILL.md": "---\ndescription: Deploy it\n---\nDeploy\n",
  ".claude/skills/internal/SKILL.md": "---\ndescription: Only Claude uses this\nuser-invocable: false\n---\nx\n",
  ".claude/skills/no-skill-file/notes.md": "not a skill\n",
  ".claude/commands/deploy.md": "A command with the same name as a skill\n",
  ".claude/commands/frontend/component.md": "# Make a component\n\nBuild $ARGUMENTS\n",
  ".claude/commands/fix.md": "\r\n\r\nFix the failing tests\r\n",
  ".claude/commands/readme.txt": "not markdown\n",
};

const EXPECTED = [
  { name: "deploy", kind: "skill", description: "Deploy it" },
  { name: "fix", kind: "command", description: "Fix the failing tests" },
  { name: "frontend:component", kind: "command", description: "Make a component" },
  { name: "review-pr", kind: "skill", description: "Review the open PR", argumentHint: "[pr-number]" },
];

describe("repo skills and commands", () => {
  it("lists a repo's .claude skills and commands like Claude Code names them", async () => {
    const dir = await repoWith(FILES);
    expect((await listRepoSkills(repo(dir))).skills).toEqual(EXPECTED);
  });

  it("a repo without .claude has none", async () => {
    expect((await listRepoSkills(repo(await tempDir()))).skills).toEqual([]);
  });

  it.skipIf(process.platform === "win32")("lists them on an SSH host too", async () => {
    await chmod(FAKE_SSH, 0o755);
    process.env.SLAVES_SSH_BIN = FAKE_SSH;
    const dir = await repoWith(FILES);
    const savedHome = process.env.FAKE_REMOTE_HOME;
    try {
      // The server's own ~/.claude/skills are its personal skills (its remote accounts run with that login).
      process.env.FAKE_REMOTE_HOME = await tempDir();
      expect((await listRepoSkills(repo(dir, "devbox"))).skills).toEqual(EXPECTED);
      expect((await listRepoSkills(repo(join(dir, "missing"), "devbox"))).skills).toEqual([]);
      process.env.FAKE_REMOTE_HOME = await repoWith({
        ".claude/skills/hallmark/SKILL.md": "---\ndescription: Design system\n---\nx\n",
        ".claude/skills/deploy/SKILL.md": "---\ndescription: The server's deploy\n---\nx\n",
      });
      const personal = { name: "hallmark", kind: "skill", description: "Design system", personal: true };
      expect((await listRepoSkills(repo(dir, "devbox"))).skills).toEqual([...EXPECTED.slice(0, 3), personal, EXPECTED[3]]);
      expect((await listRepoSkills(repo(join(dir, "missing"), "devbox"))).skills).toEqual([
        { name: "deploy", kind: "skill", description: "The server's deploy", personal: true },
        personal,
      ]);
    } finally {
      process.env.FAKE_REMOTE_HOME = savedHome;
    }
  });

  it("reads a frontmatter block", () => {
    expect(parseFrontmatter("---\nname: 'x'\nDescription: hi there\n---\nbody")).toEqual({
      fields: { name: "x", description: "hi there" },
      body: "body",
    });
    expect(parseFrontmatter("no block").fields).toEqual({});
  });

  it("finds the skills a message invokes, as /name words only", () => {
    const names = ["review", "frontend:component", "a.b"];
    expect(skillRefs("/review 12 then /frontend:component Button", names)).toEqual(["review", "frontend:component"]);
    expect(skillRefs("Please\n/review\nnow /review again", names)).toEqual(["review"]);
    expect(skillRefs("see src/review and /reviewer and /review.", names)).toEqual([]);
    expect(skillRefs("/a.b", names)).toEqual(["a.b"]);
    expect(skillRefs("/axb", names)).toEqual([]);
    expect(skillRefs("/unknown", names)).toEqual([]);
  });

  it("finds the /word being typed at the caret", () => {
    expect(slashQuery("/", 1)).toEqual({ start: 0, query: "" });
    expect(slashQuery("fix it /rev", 11)).toEqual({ start: 7, query: "rev" });
    expect(slashQuery("a\n/front:co x", 11)).toEqual({ start: 2, query: "front:co" });
    expect(slashQuery("/review x", 3)).toBeNull();
    expect(slashQuery("src/rev", 7)).toBeNull();
    expect(slashQuery("/review ", 8)).toBeNull();
  });

  it("matches skills by name first, then description", () => {
    const list = [
      { name: "update-config", description: "Change settings" },
      { name: "review", description: "Review a pull request" },
      { name: "frontend:component", description: "New React component" },
      { name: "preview", description: "Open it" },
    ];
    const names = (q: string) => matchSkills(list, q).map((s) => s.name);
    expect(names("")).toEqual(["update-config", "review", "frontend:component", "preview"]);
    expect(names("rev")).toEqual(["review", "preview"]);
    expect(names("CON")).toEqual(["update-config"]);
    expect(names("comp")).toEqual(["frontend:component"]);
    expect(names("react")).toEqual(["frontend:component"]);
    expect(names("zzz")).toEqual([]);
  });

  it("cuts the text into plain runs and highlighted /name words", () => {
    const names = ["review", "a.b"];
    expect(skillSegments("/review 12 and /reviewer\n/a.b", names)).toEqual([
      { text: "/review", skill: "review" },
      { text: " 12 and /reviewer\n" },
      { text: "/a.b", skill: "a.b" },
    ]);
    expect(skillSegments("no skills here", names)).toEqual([{ text: "no skills here" }]);
    expect(skillSegments("", names)).toEqual([]);
  });

  it("shows Claude's Skill tool call as the /name it ran", () => {
    const parser = new ClaudeStreamParser("default");
    const events = parser.onLine(
      JSON.stringify({
        type: "assistant",
        parent_tool_use_id: null,
        message: { id: "m1", content: [{ type: "tool_use", id: "t1", name: "Skill", input: { skill: "review-pr", args: "12" } }] },
      }),
    );
    expect(events).toContainEqual({ kind: "tool-start", callId: "t1", tool: "Skill", summary: "/review-pr 12" });
  });
});
