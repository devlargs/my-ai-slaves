import { open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { type Repo, type RepoSkill, type RepoSkills, SkillName } from "@my-ai-slaves/shared";
import { scriptOn, shq } from "../remote/machine";
import { personalCommandFiles, personalCommandsDir, personalPlugins, personalSkillFolders, personalSkillsDir } from "./personal-skills";

/**
 * A repo's own Claude Code skills and custom commands, read from its checkout (read-only): what the
 * CLI finds there when it runs in the repo, so the composer can offer them as `/<name>`.
 *   .claude/skills/<dir>/SKILL.md    → /<frontmatter name, else dir>
 *   .claude/commands/a/b.md          → /a:b
 * A skill wins over a command of the same name (as in Claude Code); `user-invocable: false` ones are
 * left out (Claude doesn't run those when you type their name).
 * What you installed for yourself in `~/.claude` of the computer the task runs on (this one, or the SSH host) is
 * listed too, marked `personal`: your skills, your commands (`commands/<name>.md`) and, on this computer, your
 * plugins' skills and commands (`/<plugin>:<name>`); a run loads them (personal-skills.ts). The repo's own wins
 * a name clash here.
 */

/** Only the top of each file is read: the frontmatter and the first line are all that's shown. */
const HEAD_BYTES = 8 * 1024;
/** Enough for any real repo; stops a huge commands folder from being walked. */
const MAX_FILES = 300;
const MAX_DEPTH = 4;

/** One file found: its path under `.claude/` ("skills/x/SKILL.md", "commands/a/b.md") and its first bytes. */
export interface SkillFile {
  path: string;
  head: string;
  /** From `~/.claude`, not the repo. */
  personal?: boolean;
  /** From this plugin of yours: its names are `<plugin>:<name>`. */
  plugin?: string;
}

/** The `key: value` lines of a leading `---` block (one level, quotes stripped), and the text after it. */
export function parseFrontmatter(text: string): { fields: Record<string, string>; body: string } {
  const normalized = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized);
  if (!match) return { fields: {}, body: normalized };
  const fields: Record<string, string> = {};
  for (const line of (match[1] as string).split("\n")) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let value = (kv[2] as string).trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    fields[(kv[1] as string).toLowerCase()] = value;
  }
  return { fields, body: normalized.slice(match[0].length) };
}

const firstLine = (body: string) =>
  body
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find((l) => l !== "") ?? "";

function toSkill(file: SkillFile): RepoSkill | null {
  const parts = file.path.split("/");
  const { fields, body } = parseFrontmatter(file.head);
  if (fields["user-invocable"] === "false") return null;
  let kind: RepoSkill["kind"];
  let name: string;
  if (parts[0] === "skills" && parts.length === 3 && parts[2] === "SKILL.md") {
    kind = "skill";
    name = fields.name || (parts[1] as string);
  } else if (parts[0] === "commands" && parts.length >= 2 && file.path.endsWith(".md")) {
    kind = "command";
    name = parts.slice(1).join(":").slice(0, -".md".length);
  } else return null;
  if (file.plugin) name = `${file.plugin}:${name}`;
  if (!SkillName.safeParse(name).success) return null;
  const description = (fields.description || firstLine(body)).slice(0, 300);
  return {
    name,
    kind,
    description,
    ...(fields["argument-hint"] ? { argumentHint: fields["argument-hint"].slice(0, 120) } : {}),
    ...(file.personal ? { personal: true as const } : {}),
    ...(file.plugin ? { plugin: file.plugin } : {}),
  };
}

/** The skills and commands in these files, by name; a skill hides a command of the same name. */
export function skillsFromFiles(files: SkillFile[]): RepoSkill[] {
  const byName = new Map<string, RepoSkill>();
  for (const file of files) {
    const skill = toSkill(file);
    if (!skill) continue;
    const had = byName.get(skill.name);
    const better =
      !had || (had.personal && !skill.personal) || (!!had.personal === !!skill.personal && had.kind === "command" && skill.kind === "skill");
    if (better) byName.set(skill.name, skill);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function readHead(path: string): Promise<string> {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

/** This computer: the skills and commands under a `.claude`-like folder, with "/" in their paths on every OS. */
async function localFiles(root: string, mark: Partial<SkillFile> = {}): Promise<SkillFile[]> {
  const found: SkillFile[] = [];
  const list = async (rel: string[]) => (await readdir(join(root, ...rel), { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name));
  for (const dir of await list(["skills"])) {
    // A linked skill folder counts too (`npx skills add` links them in).
    if (found.length >= MAX_FILES || (!dir.isDirectory() && !dir.isSymbolicLink())) continue;
    const head = await readHead(join(root, "skills", dir.name, "SKILL.md")).catch(() => null);
    if (head !== null) found.push({ path: `skills/${dir.name}/SKILL.md`, head, ...mark });
  }
  const walk = async (rel: string[]) => {
    for (const entry of await list(rel)) {
      if (found.length >= MAX_FILES) return;
      const next = [...rel, entry.name];
      if (entry.isDirectory() && next.length <= MAX_DEPTH) await walk(next);
      else if (entry.isFile() && entry.name.endsWith(".md")) {
        const head = await readHead(join(root, ...next)).catch(() => null);
        if (head !== null) found.push({ path: next.join("/"), head, ...mark });
      }
    }
  };
  await walk(["commands"]);
  return found;
}

/** This computer's `~/.claude`: your skills, your top-level commands, and your plugins' skills and commands. */
async function personalFiles(): Promise<SkillFile[]> {
  const found: SkillFile[] = [];
  const skills = personalSkillsDir();
  for (const name of await personalSkillFolders(skills)) {
    const head = await readHead(join(skills, name, "SKILL.md")).catch(() => null);
    if (head !== null) found.push({ path: `skills/${name}/SKILL.md`, head, personal: true });
  }
  const commands = personalCommandsDir();
  for (const name of await personalCommandFiles(commands)) {
    const head = await readHead(join(commands, `${name}.md`)).catch(() => null);
    if (head !== null) found.push({ path: `commands/${name}.md`, head, personal: true });
  }
  for (const plugin of await personalPlugins()) found.push(...(await localFiles(plugin.dir, { personal: true, plugin: plugin.name })));
  return found;
}

/** Marks each file in the remote listing: a byte that never appears in a skill file. */
const SEP = "\u001e";

/**
 * An SSH repo: one `sh` script lists the files and prints the top of each, on the server: the repo's, then the
 * server's own `~/.claude` skills and commands (its remote accounts run with that login), marked with a leading "~/".
 */
async function remoteFiles(host: string, repoPath: string): Promise<SkillFile[]> {
  const print = (mark: string) =>
    `while IFS= read -r f; do printf '\\036${mark}%s\\n' "$f"; head -c ${HEAD_BYTES} "$f"; printf '\\n'; done`;
  const script = [
    `if cd ${shq(repoPath)}/.claude 2>/dev/null; then`,
    `{ find -L skills -mindepth 2 -maxdepth 2 -name SKILL.md; find commands -maxdepth ${MAX_DEPTH} -name '*.md'; } 2>/dev/null | head -n ${MAX_FILES} |`,
    print(""),
    "fi",
    'if cd "$HOME/.claude" 2>/dev/null; then',
    `{ find -L skills -mindepth 2 -maxdepth 2 -name SKILL.md; find -L commands -maxdepth 1 -name '*.md'; } 2>/dev/null | head -n ${MAX_FILES} |`,
    print("~/"),
    "fi",
    "exit 0",
  ].join("\n");
  const { stdout } = await scriptOn(host, script, 30_000);
  return stdout
    .split(SEP)
    .filter((chunk) => chunk.includes("\n"))
    .map((chunk) => {
      const at = chunk.indexOf("\n");
      const path = chunk.slice(0, at).trim();
      const head = chunk.slice(at + 1);
      return path.startsWith("~/") ? { path: path.slice(2), head, personal: true } : { path, head };
    });
}

export async function listRepoSkills(repo: Repo): Promise<RepoSkills> {
  const files = repo.host ? await remoteFiles(repo.host, repo.path) : [...(await localFiles(join(repo.path, ".claude"))), ...(await personalFiles())];
  return { skills: skillsFromFiles(files) };
}
