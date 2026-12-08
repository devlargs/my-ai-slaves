# Tasks

## 1. Shared
- [x] 1.1 `antigravity` in `ProviderId`; `AntigravitySettings` (optional, no default) + `antigravitySettings()`; platform `binaries.antigravity` optional; provider labels

## 2. Server
- [x] 2.1 `providers/antigravity/` adapter, stream parser, limit detection, usage reader; register it
- [x] 2.2 `runProcess` stops a CLI that lingers after its result
- [x] 2.3 Login profile (auto answer, status polling, code paste) in LoginService; nullable logout
- [x] 2.4 AccountService: one local Gemini account, labels, remote binary, usage limits from status checks, synced blocking
- [x] 2.5 Platform layout, cloud sync docs + pull, child-env scrubbed keys

## 3. Web
- [x] 3.1 Provider labels, Settings add form + Gemini group + delete note, composer, repos page, Statistics, skill picker

## 4. Tests
- [x] 4.1 `fake-agy.mjs` + `.cmd`; adapter args, parser, usage reader, queue run + fallback, login, settings/cloud round trip
- [x] 4.2 test, typecheck, lint, build, UI check
