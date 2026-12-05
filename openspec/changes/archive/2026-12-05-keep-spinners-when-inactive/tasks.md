# Tasks

## 1. Spinners

- [x] 1.1 Remove `pause-when-inactive` from the running spinners in live-output.tsx, repo-scripts.tsx and scripts-page.tsx (keep it on the live dot); verify with `grep` that only non-spinner elements still carry it
- [x] 1.2 Update the comment in index.css and CLAUDE.md's performance note to say spinners keep spinning
- [x] 1.3 Verify in the running app (scratch data): with the window marked inactive, a running spinner's animation is still applied and the live dot's is not

## 2. Checks

- [x] 2.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` and `openspec validate --all --strict` pass

## Workflow follow-up

- Archive the change, commit and push to main
