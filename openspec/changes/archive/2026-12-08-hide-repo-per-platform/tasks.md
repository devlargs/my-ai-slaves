## 1. Shared
- [x] 1.1 `Repo.hiddenOn` (optional platform list, no default), `SetVisibilityRequest.platform`, Visibility repo `hiddenOn`

## 2. Server
- [x] 2.1 `hiddenHere(repo)` in visibility.ts; readHidden and every `r.hidden` check on repos use it
- [x] 2.2 `RepoService.setHidden(id, hidden, platform?)`; PUT /api/visibility refuses a platform for an account
- [x] 2.3 Cloud sync: push `hiddenOn`, pull it when present
- [x] 2.4 Tests: hidden on this platform vs the other, endpoint, cloud sync

## 3. Web
- [x] 3.1 Security rows: Hide on Mac / Hide on Windows toggles
- [x] 3.2 Path notice: "Hide on this PC/Mac"
