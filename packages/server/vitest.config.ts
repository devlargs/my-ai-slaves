import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Fixed zone so timestamp assertions are deterministic (+08:00, like the spec examples).
    // core.autocrlf off for every git the tests start: Windows runners default it on, which would
    // check committed text out with CRLF and break the byte-for-byte assertions.
    // Windows runners start processes and run git several times slower.
    testTimeout: process.platform === "win32" ? 20_000 : 5_000,
    // SLAVES_CLAUDE_HOME: no personal skills, commands or plugins unless a test brings its own (not the ~/.claude of whoever runs them).
    env: { SLAVES_CLAUDE_HOME: join(tmpdir(), "slaves-test-no-personal-claude"), TZ: "Asia/Manila", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.autocrlf", GIT_CONFIG_VALUE_0: "false" },
  },
});
