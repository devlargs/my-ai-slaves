# Tasks

## 1. Reproduce

- [x] 1.1 Test (real temp repo): Branch → commit → Undo → Undo; expect the second Undo refused with HEAD unchanged
- [x] 1.2 Test: soft, mixed and hard Reset, then Undo; expect the commits back each time

## 2. Fix

- [x] 2.1 Keep the branch step across `sync()`; test the tip before any checkout (`packages/server/src/services/repo-actions.ts`)
- [x] 2.2 Fix Reset's Undo for the cases 1.2 shows failing
- [x] 2.3 `packages/web/src/pages/repos-page.tsx`: tooltip "Commit graph (all branches)"

## 3. Check

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint` pass
