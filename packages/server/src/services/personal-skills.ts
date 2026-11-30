import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readlink, stat, symlink, unlink } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

/**
 * Your personal Claude Code skills (`~/.claude/skills/<dir>/SKILL.md`) on this computer.
 *
 * A local account runs Claude with its own `CLAUDE_CONFIG_DIR` (to keep its login apart), and Claude then reads
 * personal skills from that folder instead of `~/.claude`, so a skill you installed for yourself (`/hallmark`)
 * wouldn't load in a task. Claude does load `.claude/skills/` from every `--add-dir` folder, so each local run
 * gets one: a folder outside the data folder whose `.claude/skills/<dir>` are links to your skill folders (read
 * where they are, never copied or changed). Nothing is added to the prompt.
 */

/** `SLAVES_CLAUDE_SKILLS_DIR` points tests (and a scratch copy) somewhere else. */
export const personalSkillsDir = (): string => process.env.SLAVES_CLAUDE_SKILLS_DIR || join(homedir(), ".claude", "skills");

/** Enough for anyone; stops a huge folder from being walked. */
const MAX_SKILLS = 200;

/** The folders in `~/.claude/skills` holding a SKILL.md (linked folders too, as `npx skills` installs them), by name. */
export async function personalSkillFolders(dir = personalSkillsDir()): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const names: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (names.length >= MAX_SKILLS) break;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    if (await stat(join(dir, entry.name, "SKILL.md")).then((s) => s.isFile(), () => false)) names.push(entry.name);
  }
  return names;
}

/** Where a link points, as an absolute path (a Windows junction can read back as `\\?\C:\…`). */
const linkTarget = (path: string) =>
  readlink(path).then(
    (to) => resolve(to.replace(/^\\\\\?\\/, "")),
    () => null,
  );

/**
 * The `--add-dir` folder for a local run: `<tmp>/my-ai-slaves-personal-skills/<id>/.claude/skills/<dir>` → your skill
 * folders, brought up to date on every run (links to skills you removed go; only links are ever deleted). A
 * directory junction on Windows (no admin rights needed), a symlink elsewhere. `<id>` comes from the skills
 * folder's path, so a test copy pointed at another one never touches the app's. Null when you have none or the
 * links can't be made: the run then goes ahead without them.
 */
export async function personalSkillsBridge(dir = personalSkillsDir()): Promise<string | null> {
  const names = await personalSkillFolders(dir);
  if (names.length === 0) return null;
  const id = createHash("sha256").update(resolve(dir)).digest("hex").slice(0, 12);
  const root = join(tmpdir(), "my-ai-slaves-personal-skills", id);
  const skills = join(root, ".claude", "skills");
  try {
    await mkdir(skills, { recursive: true });
    for (const name of await readdir(skills)) {
      if (names.includes(name)) continue;
      const path = join(skills, name);
      if ((await lstat(path)).isSymbolicLink()) await unlink(path).catch(() => {});
    }
    let linked = 0;
    for (const name of names) {
      const target = resolve(dir, name);
      const path = join(skills, name);
      if ((await linkTarget(path)) === target) {
        linked++;
        continue;
      }
      if (await lstat(path).then((s) => s.isSymbolicLink(), () => false)) await unlink(path).catch(() => {});
      // Another run may be making the same link at the same moment: that one is just as good.
      await symlink(target, path, "junction").then(
        () => linked++,
        async () => {
          if ((await linkTarget(path)) === target) linked++;
        },
      );
    }
    return linked > 0 ? root : null;
  } catch {
    return null;
  }
}
