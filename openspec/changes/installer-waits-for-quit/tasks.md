## 1. Installer

- [ ] 1.1 `scripts/install-mac.sh`: wait up to 40 s (80 × 0.5 s) for the app to quit, printing a waiting line after 2 s
- [ ] 1.2 Skip `open` and print "open it once the old one has quit" when the old app is still running
- [ ] 1.3 Comments linking the wait to `SERVER_STOP_MS` (`packages/desktop/src/main/services/updater/restart.ts`), and back

## 2. Verify

- [ ] 2.1 `install-mac.test.ts`: the wait limit and the skipped open (make the wait seam testable if needed)
- [ ] 2.2 `npm test`, `npm run typecheck`, `npm run lint`, `openspec validate --all --strict`
