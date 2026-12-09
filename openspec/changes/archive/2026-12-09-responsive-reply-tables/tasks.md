# Tasks

## 1. Logic

- [x] 1.1 Add `markdown-table.utils.ts`: map each body cell of a table node to its column heading (empty for ragged rows); test in `packages/web/test/markdown-table-utils.test.ts`

## 2. UI

- [x] 2.1 `markdown.tsx`: table, row and cell classes that stack below `md` and keep the grid from `md` up; the table passes headings to its cells through a context
- [x] 2.2 Check a reply table at 375 px and at 1024 px: the real `Markdown` component in a scratch page (Vite + Chrome), before and after. The running app's dialog and queue were not opened

## 3. Verify

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` pass
