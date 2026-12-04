# Tasks

## 1. Fix

- [ ] 1.1 Page through `gh api` issue lists for manual checks (`--paginate` or Link header); test with `test/fixtures/fake-gh.mjs`
  serving more than 50 issues: all are queued, oldest first
- [ ] 1.2 Throw the "Already checking" error as a 409 inside the handled path; test two overlapping checks
- [ ] 1.3 Decide with the user whether polling should page too (today it only sees the newest 50 since `since`)

## 2. Check

- [ ] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass
