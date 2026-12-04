# Design

## Context

See proposal.md for why. Today `openspec/specs/` is empty and CLAUDE.md (about 400 lines) holds two kinds of content:
instructions for working in the repo, and feature rules (the "Rules that must hold" section, the Data section and most of
the Layout descriptions). The feature rules describe only the parts that were tricky to get right, so the code and the
tests (`packages/*/test`, about 40 server test files with fake CLIs and real temp git repos) are the fuller record of what
the app does.

## Goals / Non-Goals

**Goals:**
- Every user-visible behaviour and every deliberate invariant of the app is a requirement in exactly one capability.
- Each requirement has at least one scenario specific enough to be checked against the code or a test.
- Nothing CLAUDE.md says about behaviour is lost: it is in a spec before it leaves CLAUDE.md.

**Non-Goals:**
- Changing behaviour. A spec that disagrees with the code is a finding to report, not a change to make here.
- Describing implementation (file names, function names, data layouts) in requirements, except where the name is the
  behaviour (a CLI flag sent, an API status code, a file a user or another build reads).
- The marketing site (`packages/landing`).

## Decisions

**Specs describe today's behaviour, read from code first.** Each capability is written from its code and tests, using
CLAUDE.md as a checklist of what must be covered. CLAUDE.md alone is incomplete, and the code is what users get.
Alternative: transcribe CLAUDE.md rules only. Rejected: it would cover the tricky parts and miss whole pages (Stats, the
Prompts page, most of the queue UI).

**Flat capability names, one per durable area of behaviour** (the list in proposal.md). Flat kebab-case names match the
spec-driven schema's default and are easy to point at from CLAUDE.md. Alternative: nested paths by area
(`queue/task-run`). Rejected for now: about 30 capabilities don't need a hierarchy, and the proposal's grouping is enough
for reading.

**Where a rule lives when it touches several areas.** A rule lives in the capability that owns the behaviour and others
refer to it by name, never restate it. Examples: "hidden repos are left out" lives in `visibility` (other specs say
"subject to visibility"); "refused while a task runs there" lives in `commit-graph-actions`; "a repo is in at most one
running task" lives in `task-run`; the exact CLI text lives in `prompt-assembly`, and `task-modes` / `repo-skills` /
`cross-repo-tasks` only say what they add to it.

**Requirement style.** `### Requirement: <name>` with SHALL / SHALL NOT statements, then `#### Scenario:` with WHEN /
THEN (AND) bullets. Invariants ("never creates a branch", "no hidden text") are stated as SHALL NOT requirements with a
scenario that shows the forbidden outcome not happening. macOS / Windows differences are scenarios of the same
requirement, not separate requirements.

**Written in parallel by area, then made consistent in one pass.** The capabilities split into six areas (queue and
runs, repos, prompts and accounts, data and sync, platform, cross-cutting). Each area is drafted on its own from its code
and tests; a final pass checks names, cross-references, overlaps and the CLAUDE.md coverage list.

**What stays in CLAUDE.md.** Commands; the package layout (where code lives, kept short); coding conventions an agent
needs while writing code (macOS + Windows rules, security rules for spawning and env, performance rules, design.md for UI,
verify CLI flags against docs, `.data` and port 3005 safety); commits; working with the user; and the OpenSpec workflow:
read the relevant specs before changing behaviour, propose a change for any new or changed behaviour, archive it before the
commit, and a bug fix that changes no requirement commits code only. Feature descriptions are replaced by a pointer to
`openspec/specs/`.
Alternative: keep a one-line summary of each invariant in CLAUDE.md. Rejected by the user's choice that CLAUDE.md
covers only how to work in the repo.

**The OpenSpec workflow fits the existing commit rule.** One request = one change = one commit on main containing the
code, the archived change and the updated specs. The archive happens before the commit, so main never has an in-flight
change for finished work.

## Risks / Trade-offs

- [A spec states what the code ought to do, not what it does] → write from code and tests; when they disagree with
  CLAUDE.md, record what the code does and list the mismatch in the change for the user to decide.
- [A CLAUDE.md rule falls between capabilities and is lost] → a coverage task maps every rule in the current CLAUDE.md to
  a requirement before CLAUDE.md is rewritten.
- [About 30 specs are too much to review at once] → keep each spec short (behaviour, not implementation) and review by area.
- [Agents stop reading the rules once they leave CLAUDE.md] → the new CLAUDE.md tells the agent to read the specs for any
  area it changes, and the OpenSpec propose step reads them before writing a delta.
- [Specs drift from code over time] → every behaviour change goes through a change whose delta updates the specs on archive.

## Migration Plan

1. Draft all capability specs in this change (ADDED requirements).
2. Coverage check against the current CLAUDE.md; resolve any code / CLAUDE.md mismatches with the user.
3. `openspec validate baseline-specs`.
4. Rewrite CLAUDE.md; optionally add project context to `openspec/config.yaml`.
5. Archive the change (fills `openspec/specs/`), then one commit pushed to main.

Rollback: revert the commit; no code or data is touched.

## Findings while writing the specs

The specs record what the code does. Where that differs from CLAUDE.md, or looks like a bug, it is listed here for the user
to decide: keep the spec as written (CLAUDE.md was out of date), or open a follow-up change to fix the code. Nothing here is
fixed in this change.

Likely bugs (follow-up changes):
- Check for issues clicked again while a check runs throws "Already checking this repo's issues." outside the try, likely a
  500 instead of a 4xx (`github-issues`).
- The server accepts a remote `accountOverride` for a No-repository task; the task then waits forever (`task-modes`). Only
  the composer limits it to local accounts.
- The Settings avatars help text says Gravatar is asked first; the code asks GitHub first (`settings`, `security`).
- `packages/web/src/pages/settings-page.tsx` contains NUL bytes: grep treats it as binary and the editing tools refuse it.
- The Repos page's graph button tooltip says "read-only", but the graph has the actions that change the repo (`commit-graph`).
- The "Can't reach the server" screen appears only on a 401 from `/api/session`, which the token-less server never sends.
- Cursor's `limitPatterns` setting exists but has no field on the page.

CLAUDE.md out of date (specs follow the code):
- Queue search does not cover the branch; it does cover queued reply text and other repos (`task-queue`).
- The queue hides the Diff tab for Ask and Plan tasks; History shows it for every task with a repo (`task-modes`, `task-history`).
- Model and effort picks are remembered for the next task; only Mode is not (`task-modes`).
- With no model picked, the Settings model is still sent as `--model` when set (`task-modes`).
- A task's picked account is tried first, then the repo's chain; only No-repository tasks are limited to it (`subscriptions`).
- Fallbacks stop after 2 runs per account ("Stopped after N runs…") (`subscriptions`, `task-run`).
- The saved prompt library is sent in the order prompts were added; the page sorts by name and has no reorder control
  (`prompt-library`).
- The global base prompt is edited on Settings → General (`settings`).
- For SSH repos the `/` menu lists the server's personal skills and top-level commands, never its plugins (`repo-skills`).
- Close on finish comments "Done in <short hash>." when HEAD moved, else "Done.", only if the issue is still open (`github-issues`).
- Stage / unstage errors show in the WIP panel, not a corner alert; a failed double-click checkout shows a dialog
  (`commit-graph-actions`).
- The "A local 'x' already exists" bar shows whenever the local branch is elsewhere and isn't a tracking branch with nothing
  ahead, not only when ahead or diverged (`commit-graph-actions`).
- A conflicting or failed toolbar Pull is aborted too (`commit-graph-actions`).
- The Running Scripts dot pulses while a repo script runs, and the Repos page polls `/api/repos` every 30 s while visible:
  exceptions to "no animation unless a task runs" and "costs nothing while idle" (`ui-shell`).
- Sidebar order is Queue, Repos, Prompts, Settings, Account, History, Statistics, Running Scripts (`ui-shell`).
- A pulled subscription is created logged out, then its login is checked here at once (`cloud-sync`).
- `.data/<platform>/cli-config/` is created whenever the folder opens; only each account's own folder waits for first use
  (`shared-data-folder`).
- Data files carry `schemaVersion`; a newer one stops the server without touching the file (`data-storage`).
- Release skips `packages/landing/**`, `.vscode/**` and `LICENSE` too, skips runs with only bump commits, restarts when main
  moves mid-build, builds DMGs on `macos-15-intel`, Windows x64 only, macOS 13.0 minimum; `ci-failure-issues.yml` and
  `autoassign.yml` exist (`release`).
