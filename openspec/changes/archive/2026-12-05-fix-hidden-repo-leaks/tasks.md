# Tasks

## 1. Fix

- [x] 1.1 `setPath`: a folder taken by a hidden repo is refused without naming it; test in `test/visibility-routes.test.ts`
- [x] 1.2 `shownHistory` / `shownUsage`: check every repo of the task (main + other repos); test a cross-repo task whose
  other repo is hidden is absent from `GET /api/history` and `GET /api/stats/usage`

## 2. Check

- [x] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass
