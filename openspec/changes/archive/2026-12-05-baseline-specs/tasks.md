# Tasks

## 1. Review the specs

- [x] 1.1 Review each area's specs with the user (queue and runs, repos, prompts and accounts, data and sync, platform,
  cross-cutting) and apply their corrections; verify with `openspec validate baseline-specs --strict`
  (done as an audit against the code on 2026-12-05, fixed at the user's request; see design.md "Decisions on the findings")
- [x] 1.2 Go through design.md "Findings while writing the specs" with the user: for each, confirm the spec as written or
  record it as a follow-up change to fix the code; verify every finding has a decision noted in design.md
  (two are left open for the user: the "Can't reach the server" screen and a `limitPatterns` field)

## 2. Coverage of CLAUDE.md

- [x] 2.1 Map every feature rule in the current CLAUDE.md (Layout descriptions, Data, Rules that must hold) to the
  requirement that covers it, adding a requirement where none does; verify by a checklist in design.md with no unmapped rule
- [x] 2.2 Check no requirement is stated in two capabilities (others refer by name); verify by reviewing requirement names
  across specs with `grep '^### Requirement:'` and `openspec validate baseline-specs --strict`

## 3. Rewrite CLAUDE.md

- [x] 3.1 Rewrite CLAUDE.md to cover only how to work in the repo: commands, a short layout, coding conventions (macOS +
  Windows, security rules for spawning and env, performance rules, design.md for UI, verify CLI flags, `.data` and port 3005
  safety), commits, working with the user; verify no feature description remains that isn't in a spec (2.1 checklist)
- [x] 3.2 Add the OpenSpec workflow to CLAUDE.md: read `openspec/specs/<capability>` before changing an area; every new or
  changed behaviour is an OpenSpec change (propose, implement, archive) committed as one commit with the code; a bug fix
  that changes no requirement commits code only; verify the section names the commands to run
- [x] 3.3 Add project context to `openspec/config.yaml` (macOS + Windows, 320px windows, no hidden prompt text, specs
  describe behaviour not implementation); verify `openspec instructions proposal --change baseline-specs --json` shows it

## 4. Final check

- [x] 4.1 Run `openspec validate baseline-specs --strict`, `npm run lint` and `npm run typecheck` (no code changed, both
  must still pass) and verify all three succeed

## Workflow follow-up

- Archive the change (`openspec archive baseline-specs`) so the specs land in `openspec/specs/`, and verify
  `openspec list --specs` shows all 33 capabilities.
- Commit everything as one commit (`docs(openspec): record every feature as baseline specs`) and push to main.
