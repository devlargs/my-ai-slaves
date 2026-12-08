## Why

A commit body was shown as raw text, so a markdown body (Dependabot's update tables, links, lists) read as a wall of
pipes, brackets and URLs in the narrow details panel.

## What Changes

- The details panel renders a commit's body as markdown (GitHub-flavoured: tables, lists, links, code), with the same
  safe renderer the task view uses (no raw HTML, no remote images; too complex or broken text falls back to plain).

## Capabilities

### Modified Capabilities
- `commit-graph`: the details panel renders the commit body as markdown (new requirement).

## Impact

- `packages/web`: components/git-graph/details.tsx.
