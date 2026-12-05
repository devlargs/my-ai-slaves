# Tasks

## 1. Fix

- [x] 1.1 Page through `gh api` issue lists for manual checks (`--paginate` or Link header); test with `test/fixtures/fake-gh.mjs`
  serving more than 50 issues: all are queued, oldest first
- [x] 1.2 Throw the "Already checking" error as a 409 inside the handled path; test two overlapping checks
- [x] 1.3 Polling keeps reading only the first page (its ETag keeps an unchanged list free; the proposal says so); a manual check reads them all

## 2. Check

- [x] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass
