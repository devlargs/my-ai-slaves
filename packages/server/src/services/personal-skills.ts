import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, readlink, rm, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

/**
 * What you installed for yourself in Claude Code on this computer (`~/.claude`):
 *   skills/<dir>/SKILL.md     your personal skills            → /<name>
 *   commands/<name>.md        your personal commands          → /<name>
 *   plugins (installed_plugins.json, user scope, enabled in settings.json) → /<plugin>:<name>
 *
 * A local account runs Claude with its own `CLAUDE_CONFIG_DIR` (to keep its login apart), and Claude then reads
 * all of these from that folder instead of `~/.claude`, so a skill you installed for yourself (`/hallmark`)
 * wouldn't load in a task. So each local run gets them back:
 *   - one more `--add-dir`: a folder outside the data folder whose `.claude/skills/<dir>` are links to your skill
 *     folders (read where they are, never copied or changed), plus one skill folder per personal command (a copy
 *     of the command file as its SKILL.md: Claude treats a command and a skill of the same name alike). Claude
 *     loads `.claude/skills/` from every `--add-dir` folder, but not `.claude/commands/`.
 *   - one `--plugin-dir` per plugin you installed (user scope, not turned off) that brings skills or commands and
 *     isn't installed in the account's own config folder already.
 * Nothing is added to the prompt.
 */

/** Your `~/.claude`. `SLAVES_CLAUDE_HOME` points tests (and a scratch copy) somewhere else. */
export const personalClaudeHome = (): string => process.env.SLAVES_CLAUDE_HOME || join(homedir(), ".claude");
export const personalSkillsDir = (home = personalClaudeHome()): string => join(home, "skills");
export const personalCommandsDir = (home = personalClaudeHome()): string => join(home, "commands");

/** Enough for anyone; stops a huge folder from being walked. */
const MAX_SKILLS = 200;
/** Marks a bridge skill folder made from a command: the only real folders the bridge ever deletes. */
const COMMAND_MARK = ".my-ai-slaves-command";

const isFile = (path: string) => stat(path).then((s) => s.isFile(), () => false);
const isDir = (path: string) => stat(path).then((s) => s.isDirectory(), () => false);

/** The folders in `~/.claude/skills` holding a SKILL.md (linked folders too, as `npx skills` installs them), by name. */
export async function personalSkillFolders(dir = personalSkillsDir()): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const names: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (names.length >= MAX_SKILLS) break;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    if (await isFile(join(dir, entry.name, "SKILL.md"))) names.push(entry.name);
  }
  return names;
}

/** The commands in `~/.claude/commands` (`<name>.md`, top level), by name. */
export async function personalCommandFiles(dir = personalCommandsDir()): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const names: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (names.length >= MAX_SKILLS) break;
    if (!entry.name.endsWith(".md") || entry.name.length <= 3) continue;
    if ((entry.isFile() || entry.isSymbolicLink()) && (await isFile(join(dir, entry.name)))) names.push(entry.name.slice(0, -3));
  }
  return names;
}

/** One plugin you installed: its name (what comes before ":" in `/<plugin>:<skill>`) and its folder. */
export interface PersonalPlugin {
  /** `name@marketplace`, as installed_plugins.json and settings.json key it. */
  key: string;
  name: string;
  dir: string;
}

const readJson = (path: string): Promise<unknown> => readFile(path, "utf8").then((t) => JSON.parse(t) as unknown, () => null);
const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** The plugin keys installed in a Claude config folder (`<dir>/plugins/installed_plugins.json`). */
async function installedKeys(configDir: string): Promise<Set<string>> {
  return new Set(Object.keys(asRecord(asRecord(await readJson(join(configDir, "plugins", "installed_plugins.json"))).plugins)));
}

/**
 * Your plugins that bring skills or commands: installed for you (user scope), not turned off in your
 * `settings.json`, folder still there. A plugin of only hooks or MCP servers is left out (nothing to type).
 */
export async function personalPlugins(home = personalClaudeHome()): Promise<PersonalPlugin[]> {
  const installed = asRecord(asRecord(await readJson(join(home, "plugins", "installed_plugins.json"))).plugins);
  const enabled = asRecord(asRecord(await readJson(join(home, "settings.json"))).enabledPlugins);
  const found: PersonalPlugin[] = [];
  for (const key of Object.keys(installed).sort()) {
    if (enabled[key] === false) continue;
    const entries = Array.isArray(installed[key]) ? (installed[key] as unknown[]) : [];
    const user = entries.map(asRecord).find((e) => e.scope === "user" && typeof e.installPath === "string");
    if (!user) continue;
    const dir = resolve(user.installPath as string);
    if (!(await isDir(join(dir, "skills"))) && !(await isDir(join(dir, "commands")))) continue;
    const manifest = asRecord(await readJson(join(dir, ".claude-plugin", "plugin.json")));
    const name = typeof manifest.name === "string" && manifest.name ? manifest.name : (key.split("@")[0] as string);
    found.push({ key, name, dir });
  }
  return found;
}

/** Where a link points, as an absolute path (a Windows junction can read back as `\\?\C:\…`). */
const linkTarget = (path: string) =>
  readlink(path).then(
    (to) => resolve(to.replace(/^\\\\\?\\/, "")),
    () => null,
  );

/**
 * The `--add-dir` folder for a local run: `<tmp>/my-ai-slaves-personal-skills/<id>/.claude/skills/<dir>` → your skill
 * folders (links), plus a folder per personal command (its SKILL.md a copy of the command; a skill of the same name
 * wins), brought up to date on every run (what you removed goes; only links and the command folders it made are ever
 * deleted). A directory junction on Windows (no admin rights needed), a symlink elsewhere. `<id>` comes from the
 * `~/.claude` path, so a test copy pointed at another one never touches the app's. Null when you have none or nothing
 * could be made: the run then goes ahead without them.
 */
export async function personalSkillsBridge(home = personalClaudeHome()): Promise<string | null> {
  const dir = personalSkillsDir(home);
  const names = await personalSkillFolders(dir);
  const commands = (await personalCommandFiles(personalCommandsDir(home))).filter((c) => !names.includes(c));
  if (names.length === 0 && commands.length === 0) return null;
  const id = createHash("sha256").update(resolve(dir)).digest("hex").slice(0, 12);
  const root = join(tmpdir(), "my-ai-slaves-personal-skills", id);
  const skills = join(root, ".claude", "skills");
  try {
    await mkdir(skills, { recursive: true });
    for (const name of await readdir(skills)) {
      const path = join(skills, name);
      const info = await lstat(path);
      if (info.isSymbolicLink() && !names.includes(name)) await unlink(path).catch(() => {});
      else if (!info.isSymbolicLink() && info.isDirectory() && !commands.includes(name) && (await isFile(join(path, COMMAND_MARK))))
        await rm(path, { recursive: true, force: true }).catch(() => {});
    }
    let made = 0;
    for (const name of names) {
      const target = resolve(dir, name);
      const path = join(skills, name);
      if ((await linkTarget(path)) === target) {
        made++;
        continue;
      }
      if (await lstat(path).then((s) => s.isSymbolicLink(), () => false)) await unlink(path).catch(() => {});
      // Another run may be making the same link at the same moment: that one is just as good.
      await symlink(target, path, "junction").then(
        () => made++,
        async () => {
          if ((await linkTarget(path)) === target) made++;
        },
      );
    }
    for (const name of commands) {
      const path = join(skills, name);
      // A link left from when this was a skill goes first; a real folder the bridge didn't make is left alone.
      if (await lstat(path).then((s) => s.isSymbolicLink(), () => false)) await unlink(path).catch(() => {});
      else if ((await isDir(path)) && !(await isFile(join(path, COMMAND_MARK)))) continue;
      const ok = await (async () => {
        const text = await readFile(join(personalCommandsDir(home), `${name}.md`));
        await mkdir(path, { recursive: true });
        await writeFile(join(path, COMMAND_MARK), "");
        await writeFile(join(path, "SKILL.md"), text);
      })().then(
        () => true,
        () => false,
      );
      if (ok) made++;
    }
    return made > 0 ? root : null;
  } catch {
    return null;
  }
}

/**
 * The extra Claude arguments for a local run with its own config folder: the bridge's `--add-dir` and a
 * `--plugin-dir` per plugin of yours the account doesn't have installed itself.
 */
export async function personalClaudeArgs(configDir: string, home = personalClaudeHome()): Promise<string[]> {
  const [bridge, plugins, own] = await Promise.all([personalSkillsBridge(home), personalPlugins(home), installedKeys(configDir)]);
  const args = bridge ? ["--add-dir", bridge] : [];
  for (const plugin of plugins) if (!own.has(plugin.key)) args.push("--plugin-dir", plugin.dir);
  return args;
}
