import { execFile } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// scripts/install-mac.sh's install step (issue #79): run through `install_or_sudo` with the script sourced
// (MY_AI_SLAVES_INSTALL_LIB=1), so no network, DMG or real sudo is involved. macOS only (ditto).
const SCRIPT = resolve(__dirname, "../../../scripts/install-mac.sh");

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) {
    try {
      chmodSync(join(d, "Applications"), 0o755);
    } catch {}
    rmSync(d, { recursive: true, force: true });
  }
  dirs = [];
});

function setup(sudo: "grant" | "deny") {
  const root = mkdtempSync(join(tmpdir(), "install-mac-"));
  dirs.push(root);
  const src = join(root, "dmg", "My AI Slaves.app");
  mkdirSync(join(src, "Contents"), { recursive: true });
  writeFileSync(join(src, "Contents", "version"), "new");
  const installDir = join(root, "Applications");
  const dest = join(installDir, "My AI Slaves.app");
  mkdirSync(join(dest, "Contents"), { recursive: true });
  writeFileSync(join(dest, "Contents", "version"), "old");
  // a stand-in for sudo: "grant" makes the folder writable (what root could do) and runs the command
  const bin = join(root, "bin");
  mkdirSync(bin);
  const sudoLog = join(root, "sudo.log");
  writeFileSync(
    join(bin, "sudo"),
    sudo === "grant"
      ? `#!/bin/bash\necho "$*" >> "${sudoLog}"\nchmod u+w "${installDir}"\nexec "$@"\n`
      : `#!/bin/bash\necho "$*" >> "${sudoLog}"\necho "sudo: a password is required" >&2\nexit 1\n`,
  );
  chmodSync(join(bin, "sudo"), 0o755);
  return { root, src, installDir, dest, bin, sudoLog };
}

function run(s: ReturnType<typeof setup>) {
  return new Promise<{ code: number; out: string }>((done) => {
    execFile(
      "/bin/bash",
      ["-c", `set -euo pipefail; source "$0"; install_or_sudo; echo Installed`, SCRIPT],
      {
        env: { ...process.env, PATH: `${s.bin}:${process.env.PATH}`, MY_AI_SLAVES_INSTALL_LIB: "1", INSTALL_DIR: s.installDir, DEST: s.dest, SRC: s.src },
      },
      (err, stdout, stderr) => done({ code: err ? Number(err.code ?? 1) : 0, out: stdout + stderr }),
    );
  });
}

const version = (dest: string) => readFileSync(join(dest, "Contents", "version"), "utf8");

describe.runIf(process.platform === "darwin" && process.getuid?.() !== 0)("install-mac.sh", () => {
  it("replaces the old app when the folder is writable, without sudo", async () => {
    const s = setup("deny");
    const r = await run(s);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Installed");
    expect(version(s.dest)).toBe("new");
    expect(existsSync(`${s.dest}.new`) || existsSync(`${s.dest}.old`)).toBe(false);
    expect(existsSync(s.sudoLog)).toBe(false);
  });

  it("asks for sudo when the folder isn't writable, and installs with it", async () => {
    const s = setup("grant");
    chmodSync(s.installDir, 0o555);
    const r = await run(s);
    expect(r.code).toBe(0);
    expect(r.out).toContain("needs an administrator password");
    expect(readFileSync(s.sudoLog, "utf8")).toContain("ditto");
    expect(version(s.dest)).toBe("new");
  });

  it("fails clearly and keeps the old app when sudo is refused", async () => {
    const s = setup("deny");
    chmodSync(s.installDir, 0o555);
    const r = await run(s);
    expect(r.code).not.toBe(0);
    expect(r.out).not.toContain("Installed");
    expect(r.out).toContain("could not install");
    expect(version(s.dest)).toBe("old");
  });

  it("keeps the old app when the copy fails", async () => {
    const s = setup("deny");
    rmSync(s.src, { recursive: true });
    const r = await run(s);
    expect(r.code).not.toBe(0);
    expect(r.out).not.toContain("Installed");
    expect(version(s.dest)).toBe("old");
    expect(existsSync(`${s.dest}.new`)).toBe(false);
  });
});
