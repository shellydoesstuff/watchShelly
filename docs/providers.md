# Provider adapter contract

Adapters are independent ES modules registered in `server/index.mjs`. Required fields are `id` (lowercase letters, numbers, hyphens), `name`, a `capabilities` object, and async `testConnection()`. Implement only the operations the provider supports, and declare the rest false. Registry validation rejects a capability without its required method.

| Capability | Method | Normalized result |
| --- | --- | --- |
| `search: true` | `search(query)` | `RawContent[]` |
| `metadata: true` | `getDetails(providerContentId)` | `RawContent` or `null` |
| `seasonsEpisodes: true` | `getSeasons(providerContentId)` | season and episode records |
| `playbackModes: [...]` | `getPlaybackOptions(providerContentId)` | playback options declaring `mode`, `authorized: true`, and mode-specific URL/format/DRM/tracks |

Optional adapter fields include `description`, `logo`, `documentation`, `approvedDomains`, and `validateConfig()`. Capability metadata should report formats, DRM requirements, subtitles, multiple audio tracks, authentication, entitlements, disclosed geo limits, session expiration, and documented rate limits.

Normalized content includes stable watchShelly ID, title and alternative titles, year and release date, kind, description, genres, poster/backdrop, runtime, cast/crew, rating, collections, related titles, seasons/episodes, availability, and provider-specific IDs. TMDB-only detail fields are exposed through `providerData`. The current matcher only merges exact normalized titles (including declared alternative titles), and rejects conflicting content kinds or release years more than one year apart. Review higher-risk matches before adding fuzzy or identifier-free matching.

## Playback authorization

The resolver tries native, embedded, then external playback, and only accepts an option explicitly marked `authorized: true` when the mode is declared. Native options are checked against browser formats and DRM. HTTPS destinations must match `approvedDomains`; no arbitrary provider response becomes a stream URL. A provider URL is not proof of permission. Do not add an option unless the provider's official documentation and agreement allow watchShelly to use it. Never extract from protected embeds or bypass DRM, sign-in, subscriptions, or region controls.

## Credentials and operations

Read credentials only in the adapter on the server, e.g. `process.env.PROVIDER_CLIENT_ID`; validate required configuration in `validateConfig()`. Do not include secret values in errors or diagnostics. Implement provider-specific OAuth/session refresh only when its documentation permits it, and keep user progress separate from provider progress unless a documented API supports sync. Use timeouts, bounded retries, metadata caching within provider rules, and rate limits. For production, use a persistent secret store and authenticated administrative access.

The two `demo-*` adapters are fixture examples, not real integrations. Their connection test explicitly reports demonstration mode, their availability is unknown, and their playback option lists are empty. The `tmdb` adapter retrieves real movie metadata when `TMDB_READ_ACCESS_TOKEN` (preferred) or `TMDB_API_KEY` is configured. It has no playback modes, keeps availability unknown, caches responses, spaces API requests, and uses TMDB's configuration endpoint to select image sizes.
