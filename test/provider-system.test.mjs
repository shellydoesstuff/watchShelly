import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeContent, contentMatchScore, mergeContent, sortSearchResults } from '../server/core/content.mjs';
import { ProviderRegistry } from '../server/core/provider-registry.mjs';
import { resolvePlayback } from '../server/core/playback-resolver.mjs';
import { demoCatalogue } from '../server/providers/demo-catalogue.mjs';
import { demoArchive } from '../server/providers/demo-archive.mjs';
import { demoTitles } from '../server/providers/demo-data.mjs';
import { TmdbProvider } from '../server/providers/tmdb.mjs';
import { readFile } from 'node:fs/promises';

test('normalizes content and provider references', () => {
  const item = normalizeContent({ id: 'one', title: ' Demo ', kind: 'movie', year: 2024, poster: 'javascript:alert(1)' }, demoCatalogue);
  assert.equal(item.title, 'Demo');
  assert.equal(item.poster, '');
  assert.equal(item.providers[0].id, 'demo-catalogue');
  assert.equal(item.availability.status, 'unknown');
});

test('matches duplicates but keeps conflicting years and kinds separate', () => {
  const a = { title: 'The Last Garden', year: 2024, kind: 'movie' };
  assert.equal(contentMatchScore(a, { title: 'the last garden', year: 2024, kind: 'movie' }), 1);
  assert.equal(contentMatchScore(a, { title: 'The Last Garden', year: 1990, kind: 'movie' }), 0);
  assert.equal(contentMatchScore(a, { title: 'The Last Garden', year: 2024, kind: 'series' }), 0);
  const [merged] = mergeContent([normalizeContent({ id: 'a', ...a }, demoCatalogue), normalizeContent({ id: 'b', ...a }, demoArchive)]);
  assert.equal(merged.providers.length, 2);
});

test('search sorting prioritizes popularity, breaks ties by newest release, and stays stable with missing metadata', () => {
  const titles = [
    { title: 'Popular Older', popularity: 95, releaseDate: '2022-04-01' },
    { title: 'Popular Newer', popularity: 95, releaseDate: '2025-08-10' },
    { title: 'More Popular Older', popularity: 96, releaseDate: '2018-01-01' },
    { title: 'Less Popular Newer', popularity: 87, releaseDate: '2026-01-01' },
    { title: 'No Date A', popularity: 70 },
    { title: 'No Date B', popularity: 70 },
    { title: 'Missing Popularity Newer', popularity: null, year: 2025 },
    { title: 'Missing Popularity Older', popularity: undefined, releaseDate: '2021-02-03' },
    { title: 'Invalid Popularity', popularity: 'not-a-number', releaseDate: 'not-a-date' }
  ];
  assert.deepEqual(sortSearchResults(titles).map((item) => item.title), [
    'More Popular Older', 'Popular Newer', 'Popular Older', 'Less Popular Newer',
    'No Date A', 'No Date B', 'Missing Popularity Newer', 'Missing Popularity Older', 'Invalid Popularity'
  ]);
});

test('registry validates adapters and supports enable, test, and remove', async () => {
  const registry = new ProviderRegistry();
  registry.register(demoCatalogue);
  assert.equal((await registry.search(demoTitles[0].title)).length, 1);
  assert.equal((await registry.test('demo-catalogue')).demonstration, true);
  assert.equal(registry.setEnabled('demo-catalogue', false), true);
  assert.equal((await registry.search(demoTitles[0].title)).length, 0);
  assert.equal(registry.remove('demo-catalogue'), true);
});

test('registry rejects a capability that lacks its method', () => {
  const registry = new ProviderRegistry();
  assert.throws(() => registry.register({ id: 'bad-provider', name: 'Bad', capabilities: { search: true }, testConnection: async () => ({}) }), /does not implement search/);
});

test('resolver refuses unknown availability and unapproved destinations', () => {
  const provider = { id: 'p', enabled: true, capabilities: { playbackModes: ['native'] } };
  const content = { availability: { status: 'unknown' }, playbackOptions: [{ mode: 'native', authorized: true, format: 'mp4', url: 'https://video.example/movie.mp4' }] };
  assert.equal(resolvePlayback({ provider, content, approvedDomains: ['example'] }).reason, 'availability-unconfirmed');
  content.availability.status = 'available';
  assert.equal(resolvePlayback({ provider, content, approvedDomains: ['different.example'] }).reason, 'no-authorized-playback-option');
  assert.equal(resolvePlayback({ provider, content, approvedDomains: ['example'] }).ok, true);
});

test('two adapter integration merges a shared title across independent catalogues', async () => {
  const registry = new ProviderRegistry(); registry.register(demoCatalogue); registry.register(demoArchive);
  const catalog = mergeContent(await registry.search(''));
  const shared = catalog.find((x) => x.title === demoTitles[0].title);
  assert.equal(catalog.length, 80);
  assert.equal(shared.providers.length, 2);
  assert.equal(shared.availability.status, 'unknown');
  assert.equal(catalog.filter((x) => x.kind === 'movie').length, 40);
  assert.equal(catalog.filter((x) => x.kind === 'series').length, 40);
});

test('existing player page JavaScript parses as valid browser script', async () => {
  const html = await readFile(new URL('../outputs/watchShelly.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new Function(scripts[0][1]));
  assert.match(html, /id="rewind10"[^>]*aria-label="Rewind 10 seconds"/);
  assert.match(html, /id="forward10"[^>]*aria-label="Forward 10 seconds"/);
  assert.match(html, /document\.querySelector\('#rewind10'\)\.addEventListener\('click',[\s\S]*?seekBy\(-10\)/);
  assert.match(html, /document\.querySelector\('#forward10'\)\.addEventListener\('click',[\s\S]*?seekBy\(10\)/);
  assert.match(html, /playerLayout\.requestFullscreen/);
  assert.match(html, /document\.addEventListener\('fullscreenchange',syncFullscreen\)/);
  assert.match(html, /setTimeout\(\(\)=>stage\.classList\.add\('controls-hidden'\),4000\)/);
  assert.match(html, /stage\.addEventListener\('pointermove',showControls\)/);
  assert.match(html, /stage\.addEventListener\('pointerdown',showControls\)/);
  assert.match(html, /stage\.addEventListener\('touchstart',showControls/);
  assert.doesNotMatch(html, /stage\.addEventListener\('pointerleave'/);
  assert.match(html, /playButton\.textContent='Not Available'/);
  assert.match(html, /checkFailed\?'Couldn’t check availability\.'\:'Not Available'/);
  assert.match(html, /playbackChoices\[0\]/);
  assert.match(html, /const active=i===current/);
  assert.match(html, /d\.classList\.toggle\('active',active\)/);
  const seekFunction = scripts[0][1].match(/function seekTarget\(current,duration,offset\)\{[^}]+\}/)?.[0];
  assert.ok(seekFunction, 'player exposes an isolated seek calculation');
  const seekTarget = new Function(`${seekFunction}; return seekTarget;`)();
  assert.equal(seekTarget(30, 120, -10), 20);
  assert.equal(seekTarget(5, 120, -10), 0);
  assert.equal(seekTarget(115, 120, 10), 120);
});

test('TMDB prefers the Read Access Token and reports missing credentials', () => {
  const oldToken = process.env.TMDB_READ_ACCESS_TOKEN, oldKey = process.env.TMDB_API_KEY;
  try {
    delete process.env.TMDB_READ_ACCESS_TOKEN; delete process.env.TMDB_API_KEY;
    const provider = new TmdbProvider();
    assert.equal(provider.validateConfig().valid, false);
    process.env.TMDB_API_KEY = 'test-api-key';
    assert.equal(provider.authMode(), 'api-key');
    process.env.TMDB_READ_ACCESS_TOKEN = 'test-bearer-token';
    assert.equal(provider.authMode(), 'bearer');
    assert.deepEqual(provider.capabilities.playbackModes, []);
  } finally {
    if (oldToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN; else process.env.TMDB_READ_ACCESS_TOKEN = oldToken;
    if (oldKey === undefined) delete process.env.TMDB_API_KEY; else process.env.TMDB_API_KEY = oldKey;
  }
});

test('TMDB maps search, detail, credits, images, recommendations, and unknown playback without a live key', async () => {
  const oldToken = process.env.TMDB_READ_ACCESS_TOKEN, oldKey = process.env.TMDB_API_KEY, oldFetch = globalThis.fetch;
  const requests = [];
  const baseMovie = { id: 42, title: 'A Real Movie', original_title: 'A Real Movie', release_date: '2024-05-17', overview: 'A test synopsis.', genre_ids: [28], poster_path: '/one.jpg', backdrop_path: '/wide.jpg', vote_average: 8.4, popularity: 123 };
  const related = { id: 43, title: 'A Related Movie', release_date: '2022-01-02', poster_path: '/related.jpg', backdrop_path: '/related-wide.jpg' };
  try {
    process.env.TMDB_READ_ACCESS_TOKEN = 'unit-test-bearer'; delete process.env.TMDB_API_KEY;
    globalThis.fetch = async (input, options = {}) => {
      const url = new URL(input); requests.push({ url, headers: options.headers || {} });
      assert.equal(options.headers?.authorization, 'Bearer unit-test-bearer');
      assert.equal(url.searchParams.has('api_key'), false);
      let body;
      if (url.pathname === '/3/genre/movie/list') body = { genres: [{ id: 28, name: 'Action' }] };
      else if (url.pathname === '/3/configuration') body = { images: { secure_base_url: 'https://image.tmdb.org/t/p/', poster_sizes: ['w92','w185','w342','w500','original'], backdrop_sizes: ['w300','w780','w1280','original'] } };
      else if (url.pathname === '/3/search/movie') body = { results: [baseMovie], total_results: 1 };
      else if (url.pathname === '/3/movie/42') body = { ...baseMovie, genres: [{ id: 28, name: 'Action' }], runtime: 111, homepage: 'https://example.test/movie', status: 'Released', tagline: 'A test tagline.', budget: 100, revenue: 200, credits: { cast: [{ name: 'Actor One', character: 'Hero' }], crew: [{ name: 'Director One', job: 'Director' }] }, recommendations: { results: [related] } };
      else throw new Error(`Unexpected test URL: ${url.pathname}`);
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const provider = new TmdbProvider(), [searched] = await provider.search('A Real Movie');
    assert.equal(searched.id, 'tmdb:42');
    assert.equal(searched.year, 2024);
    assert.equal(searched.genres[0], 'Action');
    assert.equal(searched.poster, 'https://image.tmdb.org/t/p/w342/one.jpg');
    assert.equal(searched.backdrop, 'https://image.tmdb.org/t/p/w1280/wide.jpg');
    assert.equal(searched.availability.status, 'unknown');
    const detailed = normalizeContent(await provider.getDetails('42'), provider);
    assert.equal(detailed.runtimeMinutes, 111);
    assert.deepEqual(detailed.cast, ['Actor One as Hero']);
    assert.deepEqual(detailed.crew, ['Director One (Director)']);
    assert.equal(detailed.related[0].id, 'tmdb:43');
    assert.equal(detailed.related[0].poster, 'https://image.tmdb.org/t/p/w342/related.jpg');
    assert.equal(detailed.providerData.tmdbId, 42);
    assert.equal(detailed.providers[0].id, 'tmdb');
    assert.equal(requests.some(request => request.url.pathname === '/3/search/movie'), true);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN; else process.env.TMDB_READ_ACCESS_TOKEN = oldToken;
    if (oldKey === undefined) delete process.env.TMDB_API_KEY; else process.env.TMDB_API_KEY = oldKey;
  }
});

test('TMDB catalog collections and genre filters use their matching v3 endpoints', async () => {
  const oldToken = process.env.TMDB_READ_ACCESS_TOKEN, oldKey = process.env.TMDB_API_KEY, oldFetch = globalThis.fetch;
  const paths = [];
  try {
    process.env.TMDB_READ_ACCESS_TOKEN = 'catalog-test-token'; delete process.env.TMDB_API_KEY;
    globalThis.fetch = async (input) => {
      const url = new URL(input); paths.push(url);
      let body;
      if (url.pathname === '/3/configuration') body = { images: { secure_base_url: 'https://image.tmdb.org/t/p/', poster_sizes: ['w342','original'], backdrop_sizes: ['w780','original'] } };
      else if (url.pathname === '/3/genre/movie/list') body = { genres: [{ id: 28, name: 'Action' }] };
      else if (['/3/movie/popular','/3/trending/movie/week','/3/movie/top_rated','/3/movie/upcoming','/3/discover/movie'].includes(url.pathname)) body = { results: [{ id: 9, title: 'Catalog Movie', release_date: '2023-02-03', genre_ids: [28] }] };
      else throw new Error(`Unexpected test URL: ${url.pathname}`);
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const provider = new TmdbProvider();
    for (const collection of ['popular','trending','top-rated','upcoming']) assert.equal((await provider.getMovies({ collection })).items[0].title, 'Catalog Movie');
    assert.equal((await provider.getMovies({ genreId: 28 })).items[0].title, 'Catalog Movie');
    for (const endpoint of ['/3/movie/popular','/3/trending/movie/week','/3/movie/top_rated','/3/movie/upcoming']) assert.equal(paths.some(url => url.pathname === endpoint), true, endpoint);
    assert.equal(paths.find(url => url.pathname === '/3/discover/movie')?.searchParams.get('with_genres'), '28');
  } finally {
    globalThis.fetch = oldFetch;
    if (oldToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN; else process.env.TMDB_READ_ACCESS_TOKEN = oldToken;
    if (oldKey === undefined) delete process.env.TMDB_API_KEY; else process.env.TMDB_API_KEY = oldKey;
  }
});
