# watchShelly Changelog

This file explains the product's major iterations in plain language. Versions before v0.4.0 are reconstructed from the project files and the development conversation; they were not tagged releases. The original project had no Git repository or saved release dates. Historical dates and test records are marked as unknown where they cannot be verified.

## Unreleased

- Renamed the app and package to `watchShelly`, renamed the browser entry file to `outputs/watchShelly.html`, and updated API labels, demo provider names, and documentation.
- Continue Watching moves saved progress to the new storage key on first load so existing progress is preserved.

## v0.4.0 — Stabilisation and documentation

**Date:** 2026-12-12

**Summary:** Tightened player visibility, search ordering, and the meaning of Watch availability; documented the provider architecture and established local Git history.

### Added and improved

- Player controls now reset a four-second hide timer on pointer movement, pointer interaction, touch, and keyboard activity. Leaving the player no longer triggers an early hide. Rewind, play/pause, and fast-forward controls have more room between them on desktop and mobile.
- Search results sort by popularity, highest first, then release date, newest first. Missing popularity or date metadata sorts safely after known values and ties remain stable.
- A title's Watch button remains disabled until a usable source resolves. A completed check with no usable source displays **Not Available**; a failed check displays **Couldn't check availability**. TMDB remains a metadata source only.
- Added a practical provider architecture and setup guide, this changelog, a current package version, and broader ignore rules for secrets and generated files.
- Initial local Git baseline: `21c326c`. Stabilisation changes are committed separately.

### Important files

- Updated `outputs/watchShelly.html`, `server/core/content.mjs`, `server/index.mjs`, `test/provider-system.test.mjs`, `.gitignore`, `README.md`, and `package.json`.
- Added `PROVIDER_GUIDE.md` and `CHANGELOG.md`.

### Tests performed

- Pre-change baseline on 2026-12-11: `node --test` — 10 passed, 0 failed.
- Final verification on 2026-12-11: `npm test` — 11 passed, 0 failed. The suite includes search-sort edge cases and checks player script syntax, the 4,000 ms timer, pointer/touch wiring, and availability states.
- TMDB behavior remains covered by mocked HTTP tests; no live TMDB request was made.
- The API smoke request was blocked by sandbox loopback socket restrictions. Chrome also timed out reaching the local server while it was running, so desktop/mobile browser interaction testing could not be completed.

### Known limits

- TMDB credentials were not used for a live request. Its behavior is checked using mocked HTTP responses.
- There is still no real playback provider, no catalogue-backed downloads, and no AI search service; typo matching is local edit-distance matching.
- No interactive desktop or mobile browser run was completed; local loopback access was blocked by the sandbox.

## v0.3.0 — Provider foundation and real metadata

**Date:** Not recorded; reconstructed from the conversation and current source files.

**Summary:** Split title information from playback sources and added the first provider adapter system.

### Implemented

- Added a Node.js API, a provider registry, a common content format, title matching/merging, and an authorization-aware playback resolver.
- Added the TMDB adapter for movie metadata, artwork, search, movie details, credits, genres, and recommendations. TMDB is explicitly not a video provider.
- Added two fictional adapters and 80 synthetic titles for testing search, sections, matching, and season/episode layouts.
- Added provider status, connection-test, enable/disable, session-only removal, and playback-resolution API routes.
- Added mocked TMDB and provider-system tests.

### Important files

- Added/expanded `server/index.mjs`, `server/core/`, `server/providers/`, and `test/provider-system.test.mjs`; the browser page remained `outputs/watchShelly.html`.

### Tests performed

- No version-specific historical test report or Git commit was preserved. The current baseline suite contained 10 tests and passed 10/10 on 2026-12-11 before v0.4.0 work began.

### Known limits

- Playback adapters in the registry are fixtures only; both return no video options. TMDB reports availability as unknown.
- Provider enablement/removal is stored only in server memory. There is no browser form for creating adapters or editing credentials.

## v0.2.0 — Player and discovery experience

**Date:** Not recorded; order reconstructed from the development conversation.

**Summary:** Developed the discovery interface into a title browser with an in-page video player and viewing-progress features.

### Implemented

- Added the large featured carousel, genre navigation, search suggestions, title detail view, and recommendation shelves.
- Added a video player with standard video playback, stream/file loading, seeking, volume, speed, fullscreen, keyboard shortcuts, and local VTT/SRT caption loading.
- Added locally stored resume progress and a basic episode/next-episode interface.
- Added settings placeholders and visual-feedback controls.

### Important files

- The user interface and player are together in `outputs/watchShelly.html`.

### Tests performed

- No dated historical test report or Git commits are available for this iteration. Do not infer that browser or device testing occurred.

### Known limits

- The player accepts user-provided media; it did not discover a playable source from a catalogue. Episode details and playback depend on a suitable provider and remain incomplete.
- Browser-level compatibility and mobile interaction results were not preserved.

## v0.1.0 — Initial discovery prototype

**Date:** Not recorded; earliest milestone reconstructed from the conversation.

**Summary:** Started watchShelly as a visual way to search and browse movie and series titles.

### Implemented

- Established the watchShelly name and dark catalogue layout, with featured cards, genre browsing, search, and title selection.
- Shaped the interface around discovery first, with detail pages and recommendation sections.

### Important files

- Current prototype page: `outputs/watchShelly.html`. The original first version is not preserved separately.

### Tests performed

- No historical test record is available.

### Known limits

- Early interface and feature requests evolved during development; exact initial behavior and release date cannot be reconstructed from the current files alone.
- Search and catalogue display did not themselves establish streaming rights or supply playable media.
