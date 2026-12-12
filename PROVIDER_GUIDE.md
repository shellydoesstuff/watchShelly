# watchShelly Provider Guide

**Version:** v0.4.0

**Scope:** How the current metadata and playback-source adapters work, and how to add another adapter safely.

## 1. What is a provider?

A provider is an outside service that watchShelly can ask for information or a permitted way to watch something. watchShelly connects to each service through a small adapter module. The rest of the app talks to the adapter in a shared format, so provider-specific HTTP requests and response fields stay in one place.

There are two different jobs:

- A **metadata provider** returns information such as a title, release date, artwork, cast, or synopsis. TMDB currently does this job. A TMDB listing is not a video source.
- A **playback provider** confirms that a specific title can be played and returns a source watchShelly is allowed to use. There is no real playback provider connected yet. The two `demo-*` adapters are fictional test fixtures and return no video sources.

One service could support both jobs, but the adapter must declare and implement each capability separately. Do not infer permission to play a video from its presence in a metadata catalogue or from a URL being public.

## 2. How a title reaches watchShelly

```text
Search box
   │ GET /api/search?q=...
   ▼
Node API (server/index.mjs)
   │ asks enabled adapters that support search
   ▼
ProviderRegistry ──► TMDB adapter / demo adapters
   │ normalize fields, match duplicate titles, sort search results
   ▼
Browser results and title page

Title page
   │ POST /api/playback/resolve for each non-TMDB provider reference
   ▼
Playback resolver
   │ requires confirmed availability, an allowed mode, an authorized option,
   │ browser support, and an approved HTTPS destination
   ▼
Watch button or Not Available
```

### Search, matching, and merging

The browser calls `GET /api/search`. `ProviderRegistry.search()` asks each enabled adapter whose `capabilities.search` is true. The registry runs those searches concurrently, converts the returned records to watchShelly's common content shape with `normalizeContent()`, and ignores an adapter that fails so other sources can still answer.

`mergeContent()` combines likely duplicate records. The current matcher compares normalized titles and declared alternative titles. It rejects different content kinds and release years more than one year apart. It does not yet match by an external ID or use an AI matching service. The search box has local typo-tolerant edit-distance matching; that is not an AI service.

Search results are sorted by popularity, highest first, then release date, newest first. Missing popularity and dates are placed after known values, and ties preserve the original order. Catalogue shelves retain the ordering returned by their source.

### Playback checks

The title page ignores TMDB as a playback source. For each other provider reference it calls `POST /api/playback/resolve`. The resolver refuses to return a source unless availability is explicitly `available`, the provider is enabled, required sign-in or entitlement checks pass, and an option is both declared and marked `authorized: true`.

For native playback it also checks the browser's listed formats and DRM support. Provider URLs must use HTTPS and match that provider's approved domains. Embedded and external destinations receive the same approved-domain check. A failed request is shown as **Couldn't check availability**; a completed check with no usable source is shown as **Not Available**. Multiple resolved sources appear as separate Watch choices.

watchShelly currently has no working playback adapters. TMDB has no playback capability. Both demo adapters return empty source lists and unknown availability, so their titles correctly show **Not Available**. The player itself can accept a local file or a user-entered stream URL, but that does not make the catalogue item watchable through a provider.

## 3. Files and adapter contract

| File | Purpose |
| --- | --- |
| `server/index.mjs` | Loads `.env`, creates the registry, registers the adapters, and serves the API. |
| `server/core/provider-registry.mjs` | Checks adapter shape, calls adapter methods, normalizes results, and keeps session state. |
| `server/core/content.mjs` | Defines the shared content fields, safe image/link handling, title matching, merging, and search sorting. |
| `server/core/playback-resolver.mjs` | Applies the playback and approved-domain rules. |
| `server/providers/tmdb.mjs` | TMDB metadata adapter; credentials and network requests stay on the server. |
| `server/providers/demo-catalogue.mjs`, `server/providers/demo-archive.mjs` | Fictional examples used for UI and integration tests. |
| `outputs/watchShelly.html` | Browser interface, title page, provider panel, and video player. |
| `test/provider-system.test.mjs` | Automated adapter, resolver, TMDB mock, sorting, and frontend-script checks. |

Every adapter needs:

- `id`: unique lowercase letters, numbers, or hyphens.
- `name`: the user-facing provider name.
- `capabilities`: a description of what it really supports.
- `testConnection()`: an async check used by the Providers panel.

Capabilities enable optional methods:

| Capability | Required method | Return value |
| --- | --- | --- |
| `search: true` | `search(query)` | An array of raw title records. |
| `metadata: true` | `getDetails(providerContentId)` | One raw title record or `null`. |
| `seasonsEpisodes: true` | `getSeasons(providerContentId)` | Seasons and their episode records. |
| `playbackModes: ['native', 'embedded', 'external']` | `getPlaybackOptions(providerContentId)` | Options that state their mode, authorization, and any required URL, format, DRM, or tracks. |

Declare only capabilities the provider actually implements. The registry rejects a declared capability when its required method is missing.

## 4. Add a provider: practical steps

### Step 1: Check the service rules first

Read the provider's official API and playback documentation. Confirm that watchShelly may request the data, display its artwork and attribution, and use the offered playback method. Check licensing, attribution, allowed regions, sign-in or subscription rules, rate limits, and whether embedding or saving is permitted. Publicly reachable content is not automatically free to stream or download.

### Step 2: Decide which job it does

Start with the smallest useful capability. A metadata-only service needs search/details; a playback service needs playback options and a trustworthy way to confirm each title's availability. Do not add a playback mode until the provider's terms authorize it.

### Step 3: Create an adapter module

For example, create `server/providers/example-catalogue.mjs`. Use `server/providers/tmdb.mjs` for a real metadata adapter pattern, or `server/providers/demo-catalogue.mjs` for a local fixture. A metadata-only adapter has this general shape:

```js
export const exampleCatalogue = {
  id: 'example-catalogue',
  name: 'Example Catalogue',
  capabilities: { search: true, metadata: true, playbackModes: [] },
  validateConfig() {
    const valid = Boolean(process.env.EXAMPLE_API_TOKEN);
    return { valid, missing: valid ? [] : ['EXAMPLE_API_TOKEN'] };
  },
  async testConnection() {
    // Make a small, documented request and return a safe message.
    return { message: 'Example Catalogue responded.' };
  },
  async search(query) {
    // Call the service, then map each record to the raw fields below.
    return [];
  },
  async getDetails(providerContentId) {
    return null;
  }
};
```

The example methods above are a template; replace their bodies with the provider's documented API calls. Return raw records with familiar fields such as `id`, `providerContentId`, `title`, `alternativeTitles`, `year`, `releaseDate`, `kind`, `description`, `genres`, `poster`, `backdrop`, `rating`, `popularity`, and `availability`. `normalizeContent()` handles the shared shape after the adapter returns it.

### Step 4: Put credentials on the server

Add a blank variable to `.env.example`, with a short comment, then set the real value only in the local `.env` file:

```text
# Example provider API token; keep the real value in .env only.
EXAMPLE_API_TOKEN=
```

The server reads simple `KEY=value` entries from `.env` using `server/core/env.mjs`. Existing process environment values take priority. Read credentials from `process.env` inside the adapter, never in `outputs/watchShelly.html`, public API results, error messages, or Git commits. `.env` is ignored by Git; `.env.example` is the safe template.

### Step 5: Register the adapter

In `server/index.mjs`, import the new module and call `registry.register(exampleCatalogue)` next to the existing registrations. Restart the server. The provider then appears automatically in the Providers panel because the page reads `GET /api/providers`; no provider-specific frontend branch is needed for the normal adapter controls.

### Step 6: Check the connection and data

Open **Settings → Providers**, then choose **Test connection**. This calls `POST /api/providers/:id/test`. Check search and details with `GET /api/search?q=...` and `GET /api/providers/:id/content/:providerContentId`. Add automated tests using mocked responses, following the TMDB tests in `test/provider-system.test.mjs`; do not make routine tests depend on a real token or live network.

To verify matching, search for the same title through two adapters and confirm the records merge only when their titles, kinds, and years fit the matcher rules. For playback, test unknown availability, unauthorized options, unapproved URLs, unsupported formats or DRM, and one approved source. A provider URL by itself is never evidence of rights.

### Step 7: Add playback only when authorized

Declare `playbackModes` and implement `getPlaybackOptions(providerContentId)` only if the provider officially permits the proposed use. Return options with `authorized: true` only after the adapter has confirmed the relevant rights and availability. Include the provider's documented approved domain in `approvedDomains`. The resolver performs a second check before the browser sees a source.

## 5. Manage providers in the current app

The provider panel is populated from `GET /api/providers` and displays each adapter's capabilities, configuration status, and last connection result. It can:

- **Enable or disable** a provider using `PATCH /api/providers/:id`.
- **Test connection** using `POST /api/providers/:id/test`.
- **Remove for this session** using `DELETE /api/providers/:id`.

This state is held in server memory. Restarting watchShelly re-registers the adapters and resets enablement/removal. Credentials are configured in `.env`; there is no settings form for editing secrets, no database-backed provider configuration, and no way to add a new adapter from the browser. Adding one currently requires a new server module and one registration in `server/index.mjs`. The browser code can remain unchanged when the new adapter follows the contract.

## 6. API reference

- `GET /api/health` — local service status.
- `GET /api/metadata/status` — whether the app is using TMDB or demo catalogue data.
- `GET /api/providers` — provider descriptions and in-memory status.
- `GET /api/genres` — genres from TMDB or the fixture catalogue.
- `GET /api/catalog?collection=...` or `?genre=<id>` — catalogue shelves.
- `GET /api/search?q=...` — merged title search.
- `GET /api/providers/:id/content/:providerContentId` — provider details.
- `GET /api/providers/:id/content/:providerContentId/seasons` — season data when supported.
- `GET /api/movies/:id/recommendations` — TMDB recommendations.
- `POST /api/providers/:id/test` — connection test.
- `PATCH /api/providers/:id` — enable/disable.
- `DELETE /api/providers/:id` — remove until restart.
- `POST /api/playback/resolve` — resolve a permitted playback option.

The server has a small in-memory response cache and per-client request limit. TMDB requests are cached and spaced on the server. These safeguards are not a substitute for persistent settings, stronger rate limiting, or authentication if the service is later exposed outside the local computer.

## 7. Rights and permissions

Before adding data or a playback source, check the terms for the exact title and the exact method. Confirm licensing, attribution, geographic restrictions, access rules, whether playback may be embedded or must open on the provider's site, and any limits on caching or saving. Honour DRM, sign-in, subscription, and region controls. Do not scrape protected pages, bypass access checks, or treat a public URL as proof of permission. Keep evidence of the provider terms and any required attribution with the adapter's documentation.

## 8. Troubleshooting

| Symptom | What to check |
| --- | --- |
| TMDB says credentials are missing | Put `TMDB_READ_ACCESS_TOKEN` (recommended) or `TMDB_API_KEY` in the local `.env`; restart the server. Never paste the real value into the page or a commit. |
| Provider test fails | Check the provider's official status, API URL, credential scope, network access, and rate limits. The test message should not include secret values. |
| Search returns no title | Confirm the adapter is enabled, has `search: true`, passes `validateConfig()`, and maps the provider's response to `title` and other common fields. Check spelling and alternative titles. |
| Two versions of a title appear | The current matcher requires matching normalized title/alternative title, compatible kind, and release years within one year. Review metadata; do not loosen matching blindly. |
| One title merges incorrectly | Check kind, year, and alternative-title mappings. Add a stable provider ID matcher only as a deliberate future architecture change. |
| A title shows Not Available | TMDB and demo records do not supply playable video. A playback adapter must return explicitly authorized options and the content must have `availability.status: 'available'`. |
| Availability says it could not be checked | The resolver request failed or was rate-limited. Restore the API service and retry; a failed check is not proof that the movie is unavailable. |
| The player rejects a source | Check HTTPS, provider-approved domains, browser format support, CORS policy, DRM compatibility, and whether the URL is an actual media stream rather than a catalogue or login page. |
| Provider data is incomplete | Map optional fields carefully and let missing fields stay empty. Check provider response changes and the adapter's mocked tests. |
| Provider changes disappear after restart | Enablement and removal are session-only today. Adapter registration is in `server/index.mjs`; persistent management is not implemented. |

## 9. Run and verify locally

Use Node.js 20 or newer. From the project folder, run `npm test` for the automated suite and `npm start` to run watchShelly at `http://127.0.0.1:4173`. Copy `.env.example` to `.env` only if configuring TMDB. See `README.md` for setup notes and `CHANGELOG.md` for known limitations.
