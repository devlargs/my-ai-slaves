# Tasks

## 1. Cache

- [x] 1.1 Add `packages/web/src/lib/avatar-cache.ts`: `AvatarCache` (dedupe, ready/missing entries, miss expiry, size cap with revoke) and the `useAvatar` hook
- [x] 1.2 Unit test it in `packages/web/test/avatar-cache.test.ts` (one request per URL, synchronous hit, miss not re-asked until expiry, failure retried later, cap revokes)

## 2. Use it

- [x] 2.1 `CommitAvatar` (git-graph/rows.tsx) renders the `<image>` only with the cached URL
- [x] 2.2 Details panel author and co-author pictures use the same cache

## 3. Verify

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`
- [x] 3.2 In a scratch app with avatars on, scrolling the graph away and back makes no new avatar requests and the pictures show at once
