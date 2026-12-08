#!/usr/bin/env node
// Fake `claude` CLI for tests. Behaviour is driven by the prompt (stdin):
//   LIMIT:<label>  → that account hits a usage limit
//   FAIL           → run fails
//   SLOW           → waits 30s (for cancel tests)
//   TOOL-HANG      → starts a Bash tool call, then waits 30s without finishing it
//   BACKGROUND     → a subagent sent to the background: progress (twice, from two tasks in turn), a
//                    tool call of its own, its summary; and a background command still running at exit
//   HOLD           → runs until the file FAKE_HOLD_FILE exists (checked before anything else)
//   AUTH401        → refused with HTTP 401 while `.oauth_refresh.lock` is in its config dir (a stuck
//                    token-refresh lock: issue #99); AUTH401-STUCK first leaves an hour-old one there,
//                    AUTH401-ALWAYS is always refused
//   otherwise      → writes out-<label>.txt in cwd and succeeds
import { appendFileSync, existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";

const args = process.argv.slice(2);
const label = basename(process.env.CLAUDE_CONFIG_DIR ?? "none");
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);

const marker = join(process.env.CLAUDE_CONFIG_DIR ?? ".", "fake-login");
if (args[0] === "auth" && args[1] === "status") {
  const loggedIn = existsSync(marker) || !label.startsWith("new-");
  out(loggedIn ? { loggedIn, authMethod: "claude.ai", email: `${label}@example.com`, subscriptionType: "max" } : { loggedIn, authMethod: "none" });
  process.exit(0);
}
if (args[0] === "auth" && args[1] === "logout") process.exit(0);
if (args[0] === "auth" && args[1] === "login") {
  // Mimics the real output: OSC-8 hyperlink + coloured URL, then a code prompt. Code "good" works.
  const url = "https://claude.com/cai/oauth/authorize?code=true&state=abc";
  process.stdout.write(`Opening browser to sign in…\r\nIf the browser didn't open, visit: \u001b]8;;${url}\u0007\u001b[94m${url}\u001b[39m\u001b]8;;\u0007\r\nPaste code here if prompted > `);
  // "auto-*" accounts: simulate the browser redirect hitting the CLI's local callback.
  if (label.startsWith("new-auto")) {
    setTimeout(() => {
      writeFileSync(marker, "1");
      process.stdout.write("\r\nLogin successful.\r\n");
      process.exit(0);
    }, 300);
  }
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    if (line.trim() === "good") {
      writeFileSync(marker, "1");
      process.stdout.write("\r\nLogin successful.\r\n");
      process.exit(0);
    }
    process.stdout.write("\r\nInvalid code.\r\nPaste code here if prompted > ");
  });
} else {

let prompt = "";
process.stdin.on("data", (d) => (prompt += d));
process.stdin.on("end", async () => {
  // Tests: record exactly what this CLI received (stdin), and where it ran.
  if (process.env.FAKE_PROMPT_LOG) {
    appendFileSync(process.env.FAKE_PROMPT_LOG, `${JSON.stringify({ cli: "claude", label, cwd: process.cwd(), args, prompt })}\n`);
  }
  const mode = args[args.indexOf("--permission-mode") + 1];
  const resumeIdx = args.indexOf("--resume");
  const session = resumeIdx >= 0 ? args[resumeIdx + 1] : `sess-${label}-${Date.now()}`;
  out({ type: "system", subtype: "init", session_id: session, model: "fake-model", permissionMode: mode });
  if (prompt.includes("HOLD") && process.env.FAKE_HOLD_FILE) {
    while (!existsSync(process.env.FAKE_HOLD_FILE)) await new Promise((r) => setTimeout(r, 30));
  }

  if (prompt.includes("AUTH401")) {
    const lock = join(process.env.CLAUDE_CONFIG_DIR ?? ".", ".oauth_refresh.lock");
    const once = join(process.env.CLAUDE_CONFIG_DIR ?? ".", "fake-stuck-once");
    if (prompt.includes("AUTH401-STUCK") && !existsSync(once)) {
      writeFileSync(once, "1");
      mkdirSync(lock, { recursive: true });
      const hourAgo = new Date(Date.now() - 3600_000);
      utimesSync(lock, hourAgo, hourAgo);
    }
    if (existsSync(lock) || prompt.includes("AUTH401-ALWAYS")) {
      out({ type: "assistant", message: { content: [{ type: "text", text: "Failed to authenticate. API Error: 401" }] }, error: "authentication_failed", parent_tool_use_id: null });
      out({ type: "result", subtype: "success", is_error: true, api_error_status: 401, result: "Failed to authenticate. API Error: 401", session_id: session });
      process.exit(1);
    }
  }
  if (prompt.includes("USAGE")) {
    // What every real run streams: the subscription's 5-hour and weekly windows.
    const windows = { five_hour: { utilization: 0.06, resetsAt: 4102444800, status: "allowed" }, seven_day: { utilization: 0.41, resetsAt: 4102963200, status: "allowed" } };
    out({ type: "rate_limit_event", rate_limit_info: { status: "allowed", resetsAt: 4102444800, rateLimitType: "five_hour", unifiedWindows: windows }, session_id: session });
  }
  if (prompt.includes(`LIMIT:${label}`)) {
    out({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 4102444800 }, session_id: session });
    out({ type: "assistant", message: { content: [{ type: "text", text: "You've hit your session limit · resets 3:45pm" }] }, error: "rate_limit", parent_tool_use_id: null });
    out({ type: "result", subtype: "success", is_error: true, api_error_status: 429, result: "You've hit your session limit · resets 3:45pm", session_id: session });
    process.exit(1);
  }
  if (prompt.includes("FAIL")) {
    out({ type: "result", subtype: "error_during_execution", is_error: true, errors: ["boom"], session_id: session });
    process.exit(1);
  }
  if (prompt.includes("SLOW")) await new Promise((r) => setTimeout(r, 30000));
  if (prompt.includes("TOOL-HANG")) {
    out({ type: "assistant", message: { content: [{ type: "tool_use", id: "hang1", name: "Bash", input: { command: "sleep 60" } }] }, parent_tool_use_id: null });
    await new Promise((r) => setTimeout(r, 30000));
  }

  out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Work" } }, parent_tool_use_id: null });
  out({ type: "assistant", message: { content: [{ type: "text", text: "Working on it" }] }, parent_tool_use_id: null });
  if (prompt.includes("MARKDOWN")) {
    // A report like real agents write: headings, a table, lists, inline code.
    const md = "I looked at it without changing anything.\n\n## Repos that need fixing\n\n| Repo | Needs a fix? | Why |\n|---|---|---|\n| **api** | **Yes** | Sends the wrong `regionId`. |\n| **web** | Probably not | Already shows it. |\n\n## Root cause\n- `utils/map.ts:57` fills both ids.\n- On submit only `regionId` is sent.\n\n```ts\nconst payload = { regionId: data.regionId };\n```";
    out({ type: "assistant", message: { content: [{ type: "text", text: md }] }, parent_tool_use_id: null });
  }
  if (prompt.includes("BACKGROUND")) {
    const sys = (fields) => out({ type: "system", session_id: session, uuid: "u", ...fields });
    out({ type: "assistant", message: { content: [{ type: "tool_use", id: "ag1", name: "Agent", input: { description: "Find bugs", prompt: "look", run_in_background: true } }] }, parent_tool_use_id: null });
    sys({ subtype: "task_started", task_id: "a1", tool_use_id: "ag1", description: "Find bugs", task_type: "local_agent", is_backgrounded: true });
    sys({ subtype: "task_started", task_id: "b1", description: "npm run dev", task_type: "local_bash", is_backgrounded: true });
    out({ type: "assistant", message: { content: [{ type: "tool_use", id: "g1", name: "Grep", input: { pattern: "TODO" } }] }, parent_tool_use_id: "ag1", agent_id: "a1" });
    sys({ subtype: "task_progress", task_id: "a1", description: "Find bugs", last_tool_name: "Grep", usage: { total_tokens: 100, tool_uses: 1, duration_ms: 1000 } });
    sys({ subtype: "task_progress", task_id: "b1", description: "npm run dev", usage: { total_tokens: 0, tool_uses: 0, duration_ms: 1000 } });
    sys({ subtype: "task_progress", task_id: "a1", description: "Find bugs", last_tool_name: "Grep", usage: { total_tokens: 12400, tool_uses: 7, duration_ms: 2000 } });
    out({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "g1", content: "a.ts:1" }] }, parent_tool_use_id: "ag1", agent_id: "a1" });
    sys({ subtype: "task_notification", task_id: "a1", status: "completed", output_file: "", summary: "Found 2 bugs" });
  }
  const file = join(process.cwd(), `out-${label}.txt`);
  out({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Write", input: { file_path: file, content: prompt } }] }, parent_tool_use_id: null });
  writeFileSync(file, prompt);
  if (prompt.includes("TOUCH-OTHERS")) {
    // A cross-repo task that also changes the other repos it was given.
    args.forEach((a, i) => {
      if (a === "--add-dir") writeFileSync(join(args[i + 1], `other-${label}.txt`), "changed\n");
    });
  }
  if (prompt.includes("COMMIT")) {
    // Like an agent that commits with an AI co-author trailer (identity comes from GIT_* env).
    execFileSync("git", ["add", "-A"], { cwd: process.cwd() });
    execFileSync("git", ["commit", "-q", "-m", "feat: agent work\n\nCo-Authored-By: Claude <noreply@anthropic.com>"], { cwd: process.cwd() });
    writeFileSync(join(process.cwd(), "leftover.txt"), "uncommitted");
  }
  out({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] }, parent_tool_use_id: null });
  out({
    type: "result", subtype: "success", is_error: false, result: "Done", total_cost_usd: 0.01, session_id: session,
    usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 },
  });
  process.exit(0);
});
}
