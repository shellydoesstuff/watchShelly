# watchShelly

watchShelly is a vanilla HTML discovery page backed by a dependency-free Node.js API. It keeps movie metadata separate from authorised playback providers. TMDB supplies movie information and artwork only; it does not provide playable video.

Repository: [watchShelly](https://github.com/shellydoesstuff/watchShelly)

Current version: **v0.4.0**. See [CHANGELOG.md](CHANGELOG.md) for the reconstructed development history and [PROVIDER_GUIDE.md](PROVIDER_GUIDE.md) for the provider architecture and instructions for adding a source.

## Run locally

Use Node.js 20 or newer. From this folder, run:

```powershell
node server/index.mjs
```

Then open <http://127.0.0.1:4173>. If PowerShell says `node` is not recognized, install the current Node.js LTS release and reopen PowerShell. To use TMDB, copy `.env.example` to `.env`, add a TMDB API Read Access Token, and restart the service. The v3 API key is supported as a fallback. `.env` is ignored by Git and secrets never go to the browser.

## Catalogue behavior

- With valid TMDB credentials, watchShelly uses TMDB for trending and popular featured movies, popular/top-rated/upcoming movie shelves, search, movie genres, movie details, credits, recommendations, posters and backdrops.
- Without credentials, the page uses 80 clearly labeled fictional sample titles so the UI remains testable. If the service is unavailable, it uses local fictional samples and labels them as offline samples.
- Movie data and image paths are normalized by `server/core/content.mjs`. The TMDB adapter is in `server/providers/tmdb.mjs`; credentials, HTTP calls, caching, and image URL construction stay on the server.
- TMDB results keep playback availability `unknown`. The existing resolver and demo video-source adapters remain separate; no Internet Archive, Wikimedia Commons, or other open-media provider was added in this stage.
- TMDB attribution and its non-endorsement notice appear under **Settings → About & credits**. The developer API is intended for non-commercial projects; contact TMDB for commercial licensing.

## API

- `GET /api/health`
- `GET /api/metadata/status`
- `GET /api/providers`
- `GET /api/genres`
- `GET /api/catalog?collection=trending|popular|top-rated|upcoming&page=1`
- `GET /api/catalog?genre=<tmdb-genre-id>`
- `GET /api/search?q=...`
- `GET /api/providers/:id/content/:providerContentId`
- `GET /api/movies/:id/recommendations`
- `GET /api/providers/:id/content/:providerContentId/seasons`
- `POST /api/providers/:id/test`
- `PATCH /api/providers/:id` with `{ "enabled": true|false }`
- `DELETE /api/providers/:id` removes it for the current server session
- `POST /api/playback/resolve` with `{ "providerId", "contentId", "browser" }`

Provider enablement and diagnostic state remain in memory for the current service session. The development server binds to `127.0.0.1`; add authentication, persistent provider settings, and a secret store before exposing any admin routes to a network.

## Tests

Run `npm test` (or `node --test`) for the unit, provider, playback-resolver, search sorting, TMDB mocked HTTP, and frontend-script syntax checks. The TMDB test uses a stubbed HTTP response; it does not need real credentials or make a live request. The player-control checks verify the four-second timer and pointer/touch event wiring; they do not replace testing in desktop and mobile browsers.
