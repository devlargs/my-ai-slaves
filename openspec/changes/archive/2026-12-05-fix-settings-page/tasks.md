# Tasks

## 1. Fix

- [x] 1.1 Reword the avatars help text in `settings-page.tsx` to the real order
- [x] 1.2 Replace the raw NUL with `\u0000`; verify `grep -c same packages/web/src/pages/settings-page.tsx` reads it as text

## 2. Check

- [x] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass
