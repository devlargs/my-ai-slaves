## Why

The macOS release build failed (#102) because `hdiutil` couldn't eject the DMG volume dmgbuild had mounted
("Resource busy"): a transient runner problem, usually Spotlight indexing the fresh volume, that blocked the release.

## What Changes

- The macOS build job turns off Spotlight indexing before packaging.
- A failed packaging step is tried again (up to 3 attempts in all, detaching any DMG volume a failed attempt left
  mounted) before the build fails.

## Capabilities

### Modified Capabilities

- `release`: installers built per platform now retry a failed packaging step.

## Impact

`.github/workflows/release.yml` only.
