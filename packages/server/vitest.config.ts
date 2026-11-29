import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Fixed zone so timestamp assertions are deterministic (+08:00, like the spec examples).
    // core.autocrlf off for every git the tests start: Windows runners default it on, which would
    // check committed text out with CRLF and break the byte-for-byte assertions.
    // Windows runners start processes and run git several times slower.
    testTimeout: process.platform === "win32" ? 20_000 : 5_000,
    env: { TZ: "Asia/Manila", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.autocrlf", GIT_CONFIG_VALUE_0: "false" },
  },
});
