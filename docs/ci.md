# CI failure issues

`.github/workflows/ci-failure-issues.yml` turns a failing workflow into a GitHub issue and closes it
when the workflow passes again. It uses only `actions/github-script` and the workflow's own token.

## How it works

- It runs on `workflow_run` (`completed`) for the watched workflows. `workflow_run` only fires when
  the file is on the default branch (`main`), so edits to it take effect once they're on main.
- There is at most one open issue per workflow + branch. The issue is found by a hidden marker in
  its body (`<!-- ci-failure-tracker: workflow_id=<id>; branch=<branch> -->`), never by its title,
  and only among open issues labelled `ci-failure` (the label is created the first time it's needed).
- **failure / timed_out**: opens `CI failing: <workflow> on <branch>` with the run, commit, actor,
  event, attempt, the failed jobs and steps, and the last 80 log lines of each failed job (ANSI codes
  and timestamps removed, the body kept under GitHub's 65,536-character limit). If the issue is
  already open, the new run is added as a comment instead.
- **success**: comments "✅ Resolved by run …" on the open issue and closes it as completed.
- **cancelled, skipped, neutral, action_required, stale**: logged, nothing else.
- A concurrency group per workflow + branch (never cancelled) stops two runs from opening duplicates.

On `main`, Checks runs inside Release (`workflow_call`), so a failing check there is reported as a
Release failure.

## Runs GitHub sends no event for

GitHub sends no `workflow_run` event for a run started with `GITHUB_TOKEN`. Release starts one
itself when `main` moved during a build ("Drop release and start a new run"), so without help such a
run would never open an issue when it fails or close one when it passes. Release's last job,
`report`, runs only in those bot-started runs (`github.triggering_actor == 'github-actions[bot]'`)
and starts `ci-failure-issues.yml` by `workflow_dispatch` with its own run ID, workflow and branch
(dispatch events are the exception: they do start workflows from `GITHUB_TOKEN`). The tracker waits for the
run to finish (up to 15 minutes) and then reports it exactly like a `workflow_run` one, in the same
concurrency group. Runs started by a person skip `report`, so nothing is reported twice.

To report any other missed run by hand (for example one that finished before the tracker reached
`main`): `gh workflow run ci-failure-issues.yml -f run_id=<run ID>`.

## Watching another workflow

Add its `name:` to `on.workflow_run.workflows` in `ci-failure-issues.yml`. Never add
"CI failure issues" itself.

## Tracking more branches

Add them to `on.workflow_run.branches` (globs work, e.g. `[main, release/*]`). Each branch gets its
own issue.
