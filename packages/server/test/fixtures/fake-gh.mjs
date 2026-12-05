#!/usr/bin/env node
// Fake `gh` CLI for tests. Logs its argv (one JSON line each) to FAKE_GH_LOG and answers from
// FAKE_GH_SCRIPT, a JSON file: { login, issues, etag, state, status, pulls }.
//   pr list …                                  → pulls (JSON)
//   api -i [-H "If-None-Match: <etag>"] <path>  → HTTP/2.0 200 + Etag + one page of issues (+ Link rel=next), 304 when the etag matches
//   api user --jq .login                       → login
//   api <issue path> --jq .state               → state
//   api -X POST|PATCH …                        → {}
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
if (process.env.FAKE_GH_LOG) appendFileSync(process.env.FAKE_GH_LOG, `${JSON.stringify(args)}\n`);
const file = process.env.FAKE_GH_SCRIPT;
const script = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

if (args[0] === "pr" && args[1] === "list") {
  if (!script.login) {
    process.stderr.write("To get started with GitHub CLI, please run:  gh auth login\n");
    process.exit(4);
  }
  process.stdout.write(JSON.stringify(script.pulls ?? []));
  process.exit(0);
}
if (args[0] !== "api") {
  process.stderr.write(`unknown command "${args[0]}"\n`);
  process.exit(1);
}
const jq = args.indexOf("--jq");
if (args[1] === "user" && jq !== -1) {
  if (!script.login) {
    process.stderr.write("To get started with GitHub CLI, please run:  gh auth login\n");
    process.exit(4);
  }
  process.stdout.write(`${script.login}\n`);
  process.exit(0);
}
if (args[1] === "-X") {
  process.stdout.write("{}\n");
  process.exit(0);
}
if (jq !== -1 && args[jq + 1] === ".state") {
  process.stdout.write(`${script.state ?? "open"}\n`);
  process.exit(0);
}
if (args[1] === "-i") {
  const h = args.indexOf("-H");
  const sent = h === -1 ? null : args[h + 1].replace(/^If-None-Match:\s*/i, "");
  if (script.status === 401) {
    process.stdout.write('HTTP/2.0 401 Unauthorized\nContent-Type: application/json\r\n\r\n{"message":"Bad credentials"}');
    process.stderr.write("gh: Bad credentials (HTTP 401)\n");
    process.exit(1);
  }
  if (sent && script.etag && sent === script.etag) {
    process.stdout.write(`HTTP/2.0 304 Not Modified\nEtag: ${script.etag}\r\n\r\n`);
    process.stderr.write("gh: HTTP 304\n");
    process.exit(1);
  }
  // Pages like GitHub: per_page/page from the query, a Link rel="next" header while more remain.
  const query = new URLSearchParams(args[args.length - 1].split("?")[1] ?? "");
  const perPage = Number(query.get("per_page") ?? 30);
  const page = Number(query.get("page") ?? 1);
  const all = script.issues ?? [];
  const slice = all.slice((page - 1) * perPage, page * perPage);
  const link = all.length > page * perPage ? `Link: <https://api.github.com/x?page=${page + 1}>; rel="next"\r\n` : "";
  process.stdout.write(`HTTP/2.0 200 OK\nContent-Type: application/json\r\nEtag: ${script.etag ?? 'W/"none"'}\r\n${link}\r\n`);
  process.stdout.write(JSON.stringify(slice));
  process.exit(0);
}
process.stdout.write("{}\n");
