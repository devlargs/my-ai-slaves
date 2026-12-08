#!/usr/bin/env node
// Fake Antigravity `agy` CLI for tests, shaped after its documented stream-json (antigravity.google/docs/cli/headless).
// Runs read one stream-json user message on stdin (a prompt given with -p fails the run):
//   LIMIT:agy     → result ERROR "Quota exceeded…", exit 1
//   AUTH:agy      → result ERROR "authentication required", exit 1
//   LINGER        → succeeds but keeps running after its result
//   otherwise     → writes out-agy.txt in its working folder and succeeds, reporting token usage
// `agy usage --json` prints a quota (FAKE_AGY_USAGE replaces it). With FAKE_AGY_STATE set, it says
// "authentication required" until `agy` (the login) has run and Enter was pressed on its menu.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
if (process.env.FAKE_AGY_ARGS_LOG) appendFileSync(process.env.FAKE_AGY_ARGS_LOG, `${JSON.stringify(args)}\n`);
const state = process.env.FAKE_AGY_STATE;
const signedIn = () => !state || existsSync(join(state, "signed-in"));

if (args[0] === "usage") {
  if (!signedIn()) {
    process.stderr.write("Error: authentication required. Run `agy` to sign in.\n");
    process.exit(1);
  }
  const quota = process.env.FAKE_AGY_USAGE ?? JSON.stringify({
    quotas: [
      { modelGroup: "Gemini Pro", limit: "Five-hour limit", remainingFraction: 0.3, resetTime: "2099-01-01T15:00:00Z" },
      { modelGroup: "Gemini Pro", limit: "Weekly limit", remainingFraction: 0.9, resetTime: "2099-01-05T00:00:00Z" },
      { modelGroup: "Gemini Flash", limit: "Five-hour limit", remainingFraction: 0.8, resetTime: "2099-01-01T14:00:00Z" },
    ],
  });
  process.stdout.write(`${quota}\n`);
  process.exit(0);
}

if (args.length === 0) {
  // The login: a sign-in menu, then (after Enter) a link; it keeps running once signed in, like the real TUI.
  if (signedIn()) {
    process.stdout.write("Welcome back. Type a message.\r\n");
  } else {
    process.stdout.write("How would you like to sign in?\r\n> Google OAuth\r\n  Use a Google Cloud project\r\n");
    process.stdin.setRawMode?.(true);
    process.stdin.on("data", (d) => {
      if (!/[\r\n]/.test(String(d))) return;
      process.stdout.write("Opening your browser. If it doesn't open, visit:\r\nhttps://accounts.google.com/o/oauth2/auth?client_id=fake&state=x\r\n");
      setTimeout(() => state && writeFileSync(join(state, "signed-in"), "yes"), 200);
    });
  }
  setInterval(() => {}, 1000);
} else {
  if (args.includes("-p") || args.includes("--prompt") || args.includes("--print")) {
    process.stderr.write("fake-agy: prompt must come on stdin, not as an argument\n");
    process.exit(2);
  }
  const input = readFileSync(0, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const prompt = input.find((m) => m.event === "user")?.message?.content ?? "";
  const cwd = process.cwd();
  const conversation = args.includes("--conversation") ? args[args.indexOf("--conversation") + 1] : "agy-conv-1";
  if (process.env.FAKE_PROMPT_LOG) {
    appendFileSync(process.env.FAKE_PROMPT_LOG, `${JSON.stringify({ cli: "agy", label: "agy", cwd, args, prompt, messages: input.length })}\n`);
  }
  const step = (s) => out({ event: "step_update", step_update: { conversation_id: conversation, ...s } });
  const usage = { input_tokens: 100, output_tokens: 20, thinking_tokens: 5, cache_read_tokens: 50, total_tokens: 175 };
  out({ event: "init", conversation_id: conversation, init: { cwd, tools: ["run_command"], permission_mode: "auto" } });
  if (!signedIn() || prompt.includes("AUTH:agy")) {
    process.stderr.write("Error: authentication required\n");
    out({ event: "result", result: { conversation_id: conversation, status: "ERROR", error: { type: "auth", message: "authentication required" } } });
    process.exit(1);
  }
  if (prompt.includes("LIMIT:agy")) {
    process.stderr.write("Error: Quota exceeded for model gemini-pro\n");
    out({ event: "result", result: { conversation_id: conversation, status: "ERROR", error: { type: "quota", message: "Quota exceeded for model gemini-pro" } } });
    process.exit(1);
  }
  step({ step_index: 1, state: "ACTIVE", step_type: "agent_response", text_delta: "On " });
  step({ step_index: 1, state: "ACTIVE", step_type: "agent_response", text_delta: "it" });
  step({ step_index: 1, state: "DONE", step_type: "agent_response", text_delta: "" });
  const file = join(cwd, "out-agy.txt");
  step({ step_index: 2, state: "ACTIVE", step_type: "tool", tool_name: "write_to_file", tool_info: { name: "write_to_file", parameters: { TargetFile: file } } });
  writeFileSync(file, prompt);
  step({ step_index: 2, state: "DONE", step_type: "tool", tool_name: "write_to_file", tool_info: { name: "write_to_file", parameters: { TargetFile: file }, output: "Created file" } });
  step({ step_index: 3, state: "DONE", step_type: "agent_response", text_delta: "Done" });
  out({ event: "result", result: { conversation_id: conversation, status: "SUCCESS", response: "Done", duration_seconds: 1, num_turns: 1, usage } });
  if (prompt.includes("LINGER")) setInterval(() => {}, 1000);
}
