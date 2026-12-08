/**
 * Credentials that would silently override an account's own login
 * (e.g. ANTHROPIC_API_KEY makes `claude -p` bill the API key instead of the subscription).
 */
export const SCRUBBED_ENV = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CURSOR_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
];

/**
 * Variables of the app's own process that must not reach anything it starts (CLI runs, git and its
 * hooks, repo scripts): the desktop app runs its server with NODE_ENV=production (npm then leaves
 * devDependencies out, `next dev` and other dev servers break) and ELECTRON_RUN_AS_NODE, our SLAVES_*
 * settings (they point at the user's real data folder and port), and, under `npm run dev`, npm's own
 * npm_* / INIT_CWD.
 */
export const APP_ONLY_ENV = /^(NODE_ENV|ELECTRON_RUN_AS_NODE|INIT_CWD|SLAVES_\w+|npm_\w+|NPM_\w+|BERRY_BIN_FOLDER|PROJECT_CWD)$/i;

/** The env a child process starts with: like a fresh terminal's (no credentials, no app settings), plus `extra`. */
export function childEnv(extra: Record<string, string> = {}, source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && !SCRUBBED_ENV.includes(key) && !APP_ONLY_ENV.test(key)) env[key] = value;
  }
  return { ...env, ...extra };
}
