# release Specification

## Purpose

What the project's CI does: checks every contribution, and turns every code push to main into a signed, versioned
GitHub Release with macOS DMGs and a Windows installer that the in-app updater and the macOS installer pick up.

## Requirements

### Requirement: Checks on pull requests and branches
The CI SHALL run the Checks workflow on every pull request, every push to a branch other than main, on demand, and from the Release workflow: a production dependency audit failing only on high or critical advisories (`npm audit --omit=dev --audit-level=high`), typecheck and lint on Linux, and the tests on macOS (Intel runner) and Windows, each platform finishing even when the other fails.

#### Scenario: Pull request
- **WHEN** a pull request is opened
- **THEN** audit, typecheck and lint run on Linux and `npm test` runs on macOS and Windows

#### Scenario: Push to main
- **WHEN** a commit is pushed to main
- **THEN** Checks does not run on its own; the Release workflow runs it

### Requirement: Platform test results
The CI SHALL require the macOS tests to pass, SHALL report the Windows tests without failing the workflow (not yet blocking), and SHALL NOT run the tests on Linux, which isn't a supported platform yet.

#### Scenario: Windows tests fail
- **WHEN** the Windows test job fails and everything else passes
- **THEN** the Checks workflow, and a release depending on it, still succeeds

#### Scenario: macOS tests fail
- **WHEN** the macOS test job fails
- **THEN** Checks fails and no release is built

### Requirement: A release for every code push to main
The CI SHALL start the Release workflow on every push to main except one that only changes `*.md` files, `.github/**`, `packages/landing/**`, `.vscode/**`, `openspec/**` or `LICENSE`, and on demand; one release runs at a time, a started one is never cancelled, and every run releases the current tip of main.

#### Scenario: Code change pushed
- **WHEN** a commit changing `packages/server/src` is pushed to main
- **THEN** a Release run starts

#### Scenario: Docs-only push
- **WHEN** a push changes only `README.md`
- **THEN** no release run starts

#### Scenario: Specs-only push
- **WHEN** a push changes only files under `openspec/`
- **THEN** no release run starts

#### Scenario: Nothing new since the last release
- **GIVEN** only `chore: bump version` commits landed since the last `v*.*.*` tag
- **WHEN** a Release run starts
- **THEN** it stops without minting a version

### Requirement: Next patch version
The CI SHALL compute the next version once per run as the patch after the higher of the root package.json version and the last release tag, and SHALL stamp that same version into both platforms' builds.

#### Scenario: Version bump
- **GIVEN** the last release is v0.1.94
- **WHEN** a new release runs
- **THEN** both the macOS and Windows builds report version 0.1.95

### Requirement: Release only after checks pass
The CI SHALL run the full Checks workflow on the exact commit being released before building, and SHALL build and publish nothing for a commit that fails them.

#### Scenario: Lint fails on main
- **WHEN** lint fails on the commit to release
- **THEN** no installer is built and no version is published

### Requirement: Installers built per platform
The CI SHALL build, on a macOS Intel runner, one DMG per CPU named `My-AI-Slaves-arm64.dmg` and `My-AI-Slaves-x64.dmg`, and on Windows an x64 NSIS installer named `My-AI-Slaves-Setup.exe`, with build jobs holding only a read-only token and no stored credentials. A failed packaging step SHALL be tried again, up to 3 attempts in all, before the build fails; on macOS, Spotlight indexing is turned off first and any DMG volume a failed attempt left mounted is detached before the next one.

#### Scenario: Build artifacts
- **WHEN** the build jobs finish
- **THEN** exactly those three installers are produced, and a missing one fails the run

#### Scenario: DMG volume busy
- **WHEN** packaging fails because `hdiutil` can't eject the DMG volume ("Resource busy")
- **THEN** the packaging runs again, and the build fails only after the third failed attempt

### Requirement: Unsigned packaging, macOS ad-hoc signed
The packaging SHALL use no Apple Developer ID or Windows certificate, SHALL ad-hoc sign the macOS app so that macOS remembers its privacy permissions across updates, SHALL ship only native binaries for the packaged CPU, and SHALL require macOS 13.0 or later.

#### Scenario: Apple Silicon DMG
- **WHEN** the arm64 app is packaged
- **THEN** it holds no Intel-only native binaries, can start CLI runs, and launches without "is damaged and can't be opened"

#### Scenario: Local build
- **WHEN** `npm run desktop:dist` runs on a Mac outside CI
- **THEN** only a DMG for that Mac's real CPU is built (Apple Silicon even when Node runs under Rosetta)

### Requirement: Installers signed for the updater
The CI SHALL sign every installer in a separate job that alone gets the `UPDATE_SIGNING_KEY` secret, holds no write token and runs no npm install, writing `<installer>.sig` (the Ed25519 signature checked by desktop-updater), and SHALL fail the release when the key is missing, isn't Ed25519, or isn't one of the public keys pinned in the app, printing only its public half.

#### Scenario: Wrong signing key
- **WHEN** `UPDATE_SIGNING_KEY` holds a key whose public half isn't pinned in the app
- **THEN** the sign job fails and nothing is published

#### Scenario: Signatures produced
- **WHEN** signing succeeds
- **THEN** each of the three installers has a `.sig` that the app's own check accepts

### Requirement: Publishing the release
The CI SHALL upload the installers, their `.sig` files and the released commit's own `scripts/install-mac.sh` to a draft release (first deleting a draft of the same version left by an earlier run, and retrying uploads; a draft created earlier in the same run's create retries is reused), SHALL then push a `chore: bump version to vX.Y.Z` commit of package.json and package-lock.json by Ralph Largo together with tag `vX.Y.Z` atomically, and only then SHALL publish the release as latest.

#### Scenario: Successful release
- **WHEN** every job succeeds and main hasn't moved
- **THEN** main gets `chore: bump version to v0.1.95` tagged `v0.1.95`, and the published latest release holds both DMGs, the Setup.exe, three `.sig` files and `install-mac.sh`

#### Scenario: Draft left by an earlier run
- **GIVEN** an earlier failed run left a draft release for v0.1.95
- **WHEN** a new run releases v0.1.95
- **THEN** that draft is deleted before a new draft is created

#### Scenario: Main moved during the build
- **WHEN** another commit landed on main while the release was building
- **THEN** the draft is dropped, no bump or tag is pushed, and a new Release run is started for the new tip

### Requirement: The bump commit starts no release
The CI SHALL push the version bump with the workflow's own token so that commit does not start another Release run.

#### Scenario: After a release
- **WHEN** the bump commit lands on main
- **THEN** no new Release run is triggered by it

### Requirement: Actions pinned by commit
The CI SHALL reference every third-party GitHub Action by a full commit SHA (with its tag in a comment), never by a moving tag, and SHALL default every workflow to read-only permissions, granting `contents: write` only to the release job.

#### Scenario: Workflow review
- **WHEN** any `uses:` line in the workflows is read
- **THEN** it names a 40-character commit SHA

### Requirement: Failing workflows tracked as issues
The CI SHALL open one GitHub issue per failing watched workflow (Checks, Release) and branch (main), comment on it while it keeps failing, and close it when the workflow passes again; a Release run whose failed jobs only got no runner SHALL be re-run instead of reported, a limited number of times, and new issues SHALL be assigned to the maintainer.

#### Scenario: Release fails on main
- **WHEN** a Release run on main fails on a test
- **THEN** an issue is opened (or the open one commented on) with the failure report

#### Scenario: Release passes again
- **WHEN** the next Release run on main succeeds
- **THEN** the open failure issue is closed

#### Scenario: No runner available
- **WHEN** a Release job failed with "not acquired by Runner"
- **THEN** its failed jobs are re-run instead of an issue being opened

### Requirement: New issues assigned to the maintainer
The CI SHALL assign every newly opened or reopened GitHub issue to the maintainer, and on demand SHALL assign every open issue that has no assignee; issues opened by a workflow's own token (which start no workflow) SHALL be assigned by the workflow that opens them.

#### Scenario: Someone opens an issue
- **WHEN** an issue is opened or reopened
- **THEN** it is assigned to the maintainer

#### Scenario: Assign the backlog
- **WHEN** the Auto-assign workflow is run by hand
- **THEN** every open issue with nobody assigned gets the maintainer
