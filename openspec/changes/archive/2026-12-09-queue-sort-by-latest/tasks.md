# Tasks

## 1. Logic

- [x] 1.1 Add `byLatest` (and `lastSentAt`) to `lib/queue-order.ts`; test ordering, reply times and ties in `test/queue-order.test.ts`
- [x] 1.2 Let `shownQueue` take a `sort` ("grouped" | "latest") that ignores the status filter and sorts by latest; test in `test/queue-page-utils.test.ts`

## 2. UI

- [x] 2.1 `use-queue-page`: sort state, chip/Latest mutual exclusion, `clearFilters`, `filtering` true while Latest is on (drag off)
- [x] 2.2 Chip row: Latest toggle and Clear button; check the Queue page in the running app (scratch data) at desktop and 320px widths

## 3. Verify

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` pass
