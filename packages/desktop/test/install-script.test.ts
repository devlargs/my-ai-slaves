import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// scripts/install-mac.sh: the `curl … | bash` installer that keeps macOS from showing
// '"My AI Slaves" Not Opened' (curl adds no quarantine flag, a browser download does).
const script = path.join(__dirname, "..", "..", "..", "scripts", "install-mac.sh");
const text = fs.readFileSync(script, "utf8");

describe("install-mac.sh", () => {
  it.skipIf(process.platform === "win32")("is valid bash", () => {
    execFileSync("bash", ["-n", script]);
  });

  it("runs only from main, so `curl | bash` has read all of it before any command runs", () => {
    expect(text.trimEnd().endsWith('main "$@"')).toBe(true);
  });

  it("downloads the DMGs the release workflow publishes and checks their sha256", () => {
    expect(text).toContain('ASSET="My-AI-Slaves-$ARCH.dmg"');
    expect(text).toContain("shasum -a 256");
    expect(text).toContain("xattr -dr com.apple.quarantine");
  });

  it("is installed from the release's own asset, never from main (issue #96)", () => {
    const root = path.join(__dirname, "..", "..", "..");
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const release = fs.readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8");
    expect(readme).not.toContain("raw.githubusercontent.com");
    expect(readme).toContain("releases/latest/download/install-mac.sh | bash");
    expect(release).toContain("scripts/install-mac.sh; do");
  });

  it("braces a variable followed by a non-ASCII character (bash would read it as part of the name)", () => {
    expect(text).not.toMatch(/\$[A-Za-z_][A-Za-z0-9_]*[^\p{ASCII}]/u);
  });
});
