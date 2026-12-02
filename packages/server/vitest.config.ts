import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Fixed zone so timestamp assertions are deterministic (+08:00, like the spec examples).
    // core.autocrlf off for every git the tests start: Windows runners default it on, which would
    // check committed text out with CRLF and break the byte-for-byte assertions.
    // Windows runners, and the Intel macOS runner, start processes and run git several times slower
    // (a git-heavy test that takes under a second on Apple Silicon passed 5 s there).
    testTimeout: process.platform === "win32" ? 20_000 : 15_000,
    // SLAVES_CLAUDE_HOME: no personal skills, commands or plugins unless a test brings its own (not the ~/.claude of whoever runs them).
    env: { SLAVES_CLAUDE_HOME: join(tmpdir(), "slaves-test-no-personal-claude"), TZ: "Asia/Manila", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.autocrlf", GIT_CONFIG_VALUE_0: "false" },
  },
});
