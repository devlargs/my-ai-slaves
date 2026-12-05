# Design

## Context

The graph is virtualised (only rows in view are mounted), so `CommitAvatar` mounts and unmounts constantly. It
renders an SVG `<image href="/api/avatars/<hash>?s=48">` and remembers a 404 only in component state. Each mount
starts a fresh image load: the browser's HTTP cache may serve the bytes, but the SVG image is decoded and painted
asynchronously, so the initials show for a frame or more (the flicker), and 404s are requested again on every mount.

## Goals / Non-Goals

**Goals:** a redrawn mark paints its picture in the first frame; one request per picture per page session; misses
not re-asked on every mount.

**Non-Goals:** persisting pictures across app restarts (the server keeps them a day in memory and the HTTP response is
cacheable a day); any server or API change.

## Decisions

- **Page-side cache keyed by avatar URL** (`lib/avatar-cache.ts`): each entry is loading (one shared promise),
  ready (a `blob:` object URL plus the decoded `HTMLImageElement`, held so the decoded bitmap stays in memory), or
  missing (with an expiry five minutes out, the server's own miss window). A failed fetch is treated as missing with
  the same expiry. Alternative considered: preloading the same `/api/avatars` URL with `new Image()` and relying on the
  memory cache; rejected because the browser may still re-validate or evict, and misses would still re-request.
- **Render only when ready.** `useAvatar(hash, size, enabled)` (via `useSyncExternalStore`) returns the object URL
  synchronously on the first render when cached, else `null` and starts the load; the `<image>`/`<img>` is rendered
  only with a ready URL, so the initials show while loading and the picture appears once, decoded.
- **Bounded:** at most 1000 entries; the oldest is dropped and its object URL revoked.
- The loading logic is a class with injectable fetch / object-URL / decode / clock so it is tested without a DOM.
- CSP already has `img-src 'self' data: blob:`, so blob URLs need no change; the browser still only talks to the app.

## Risks / Trade-offs

- Memory: ~1000 small rasters (48–64 px) at most; negligible.
- Turning avatars off and on keeps the cache; the server still enforces the setting on new requests.
