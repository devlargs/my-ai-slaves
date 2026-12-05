# Proposal

## Why

With author avatars on, the commit graph's pictures flicker: the graph draws only the rows in view, so every scroll,
refresh or return to the page mounts the marks again, and each mount asks the server for the picture again and
paints the initials until the picture has loaded and decoded. Authors without a picture are asked for again on
every mount too.

## What Changes

- The page keeps every avatar picture it has fetched (decoded, ready to draw) and every "no picture" answer for as
  long as the page is open, shared by the graph's marks and the details panel.
- A mark drawn again shows the cached picture in its first frame, with no new request; a picture still loading is
  requested once however many marks ask for it.
- A "no picture" answer or a failed request is asked for again only after a few minutes (the server's own retry
  window), so a missing picture can still appear later.

## Capabilities

### New Capabilities

### Modified Capabilities
- `commit-graph`: new requirement "Loaded avatars are kept by the page": a loaded picture is shown at once when a mark
  is drawn again, without asking the server again.

## Impact

- `packages/web`: new `lib/avatar-cache.ts` (cache + `useAvatar` hook), used by `git-graph/rows.tsx` (`CommitAvatar`)
  and `git-graph/details.tsx` (author and co-author pictures); unit test in `packages/web/test`.
- No server, API or data-file change; the CSP already allows `blob:` images.
