# Tasks

## 1. Fix

- [ ] 1.1 Treat a remote Cursor login's successful exit as logged in in `LoginService`; never run `status` over ssh
- [ ] 1.2 Test with `test/fixtures/fake-ssh.mjs` + `fake-cursor.mjs`: login succeeds, a failed login stays logged out,
  and no `status` argument reaches the fake CLI
- [ ] 1.3 Check the Windows path of the login pty (CLAUDE.md: Remote/SSH and node-pty logins are the macOS-tested paths)

## 2. Check

- [ ] 2.1 `npm test`, `npm run typecheck`, `npm run lint` pass
