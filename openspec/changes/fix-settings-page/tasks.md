# Tasks

## 1. Fix

- [ ] 1.1 Reword the avatars help text in `settings-page.tsx` to the real order
- [ ] 1.2 Replace the raw NUL with `\u0000`; verify `grep -c same packages/web/src/pages/settings-page.tsx` reads it as text

## 2. Check

- [ ] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass
