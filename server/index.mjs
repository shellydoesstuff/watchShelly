import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ProviderRegistry } from './core/provider-registry.mjs';
import { mergeContent, normalizeContent, sortSearchResults } from './core/content.mjs';
import { loadLocalEnv } from './core/env.mjs';
import { resolvePlayback } from './core/playback-resolver.mjs';
import { demoCatalogue } from './providers/demo-catalogue.mjs';
import { demoArchive } from './providers/demo-archive.mjs';
import { tmdbProvider } from './providers/tmdb.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadLocalEnv(path.join(root, '.env'));
const registry = new ProviderRegistry();
registry.register(demoCatalogue);
registry.register(demoArchive);
registry.register(tmdbProvider);
const cache = new Map();
const rate = new Map();
const maxBody = 16_384;

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(data), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  res.end(data);
}
function rateLimited(req) {
  const now = Date.now(), ip = req.socket.remoteAddress || 'local', state = rate.get(ip) || { start: now, count: 0 };
  if (now - state.start > 60_000) { state.start = now; state.count = 0; }
  state.count++; rate.set(ip, state); return state.count > 120;
}
async function bodyJson(req) {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > maxBody) throw Object.assign(new Error('Request body is too large.'), { status: 413 }); }
  try { return body ? JSON.parse(body) : {}; } catch { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
}
async function catalog(query = '', { collection = 'popular', page = 1, genreId = '' } = {}) {
  const tmdbEnabled = Boolean(registry.get('tmdb')?.enabled);
  const source = tmdbProvider.isConfigured() && tmdbEnabled ? 'tmdb' : 'demo';
  const key = `${source}:${query.toLowerCase()}:${collection}:${page}:${genreId}`;
  if (cache.has(key) && cache.get(key).until > Date.now()) return cache.get(key).value;
  let value;
  if (source === 'tmdb') {
    if (query) {
      const rows = await tmdbProvider.search(query, page);
      value = { items: sortSearchResults(mergeContent(rows.map((row) => normalizeContent(row, tmdbProvider)))), source, page: Number(page) || 1 };
    } else {
      const result = await tmdbProvider.getMovies({ collection, page, genreId });
      value = { ...result, items: mergeContent(result.items.map((row) => normalizeContent(row, tmdbProvider))), source };
    }
  } else {
    const rows = await registry.search(query);
    value = { items: query ? sortSearchResults(mergeContent(rows)) : mergeContent(rows), source, message: 'Showing fictional demo catalogue records. Configure TMDB to load real movie metadata.' };
  }
  cache.set(key, { value, until: Date.now() + 30_000 });
  return value;
}
async function handler(req, res) {
  if (rateLimited(req)) return json(res, 429, { error: { code: 'rate-limited', message: 'Too many requests. Please wait and try again.' } });
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      const html = await readFile(path.join(root, 'outputs', 'watchShelly.html'));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(html), 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' }); return res.end(html);
    }
    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, service: 'watchshelly-api', providers: registry.list().length, time: new Date().toISOString() });
    if (req.method === 'GET' && url.pathname === '/api/metadata/status') {
      const configured = tmdbProvider.isConfigured(), enabled = Boolean(registry.get('tmdb')?.enabled), source = configured && enabled ? 'tmdb' : 'demo';
      return json(res, 200, { source, configured, enabled, authMode: tmdbProvider.authMode(), message: source === 'tmdb' ? 'Live TMDB metadata is enabled.' : configured ? 'TMDB is disabled; the app is using labeled demo records.' : 'TMDB credentials are missing; the app is using labeled demo records.' });
    }
    if (req.method === 'GET' && url.pathname === '/api/providers') return json(res, 200, { providers: registry.list().map((state) => registry.publicInfo(state)) });
    if (req.method === 'GET' && url.pathname === '/api/genres') {
      if (tmdbProvider.isConfigured() && registry.get('tmdb')?.enabled) return json(res, 200, { genres: await tmdbProvider.getGenres(), source: 'tmdb' });
      const rows = await registry.search(''); return json(res, 200, { genres: [...new Set(rows.flatMap((row) => row.genres))].sort().map((name, id) => ({ id: null, name })), source: 'demo' });
    }
    if (req.method === 'GET' && url.pathname === '/api/catalog') {
      const collection = url.searchParams.get('collection') || 'popular', page = Math.max(1, Number(url.searchParams.get('page')) || 1), genreId = url.searchParams.get('genre') || '';
      if (genreId && !/^\d+$/.test(genreId)) return json(res, 400, { error: { code: 'invalid-genre', message: 'Genre must be a numeric TMDB genre id.' } });
      return json(res, 200, await catalog('', { collection, page, genreId }));
    }
    if (req.method === 'GET' && url.pathname === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim();
      if (q.length > 100) return json(res, 400, { error: { code: 'query-too-long', message: 'Search terms must be 100 characters or less.' } });
      const result = q ? await catalog(q) : { items: [], source: tmdbProvider.isConfigured() ? 'tmdb' : 'demo' };
      return json(res, 200, { ...result, items: result.items.slice(0, 20) });
    }
    const recommendations = url.pathname.match(/^\/api\/movies\/(\d+)\/recommendations$/);
    if (req.method === 'GET' && recommendations) {
      if (!tmdbProvider.isConfigured() || !registry.get('tmdb')?.enabled) return json(res, 200, { items: [], source: 'demo' });
      const result = await tmdbProvider.getRecommendations(recommendations[1], Math.max(1, Number(url.searchParams.get('page')) || 1));
      return json(res, 200, { ...result, items: result.items.map((row) => normalizeContent(row, tmdbProvider)), source: 'tmdb' });
    }
    const seasons = url.pathname.match(/^\/api\/providers\/([a-z0-9-]+)\/content\/([^/]+)\/seasons$/);
    if (req.method === 'GET' && seasons) {
      const state = registry.get(seasons[1]);
      if (!state?.enabled) return json(res, 404, { error: { code: 'provider-unavailable', message: 'Provider is missing or disabled.' } });
      if (!state.adapter.capabilities.seasonsEpisodes || typeof state.adapter.getSeasons !== 'function') return json(res, 501, { supported: false, error: { code: 'unsupported-operation', message: 'This provider does not support season and episode metadata.' } });
      return json(res, 200, { supported: true, seasons: await state.adapter.getSeasons(decodeURIComponent(seasons[2])) });
    }
    const details = url.pathname.match(/^\/api\/providers\/([a-z0-9-]+)\/content\/([^/]+)$/);
    if (req.method === 'GET' && details) {
      const item = await registry.details(details[1], decodeURIComponent(details[2]));
      if (!item) return json(res, 404, { error: { code: 'content-not-found', message: 'This provider has no matching content record.' } });
      return json(res, 200, { item });
    }
    const test = url.pathname.match(/^\/api\/providers\/([a-z0-9-]+)\/test$/);
    if (req.method === 'POST' && test) return json(res, 200, await registry.test(test[1]));
    const provider = url.pathname.match(/^\/api\/providers\/([a-z0-9-]+)$/);
    if (req.method === 'PATCH' && provider) {
      const data = await bodyJson(req);
      if (typeof data.enabled !== 'boolean') return json(res, 400, { error: { code: 'invalid-enabled', message: 'enabled must be true or false.' } });
      if (!registry.setEnabled(provider[1], data.enabled)) return json(res, 404, { error: { code: 'provider-not-found', message: 'Provider is not registered.' } });
      cache.clear(); return json(res, 200, { provider: registry.publicInfo(registry.get(provider[1])) });
    }
    if (req.method === 'DELETE' && provider) {
      if (!registry.remove(provider[1])) return json(res, 404, { error: { code: 'provider-not-found', message: 'Provider is not registered.' } });
      cache.clear(); return json(res, 200, { removed: true, scope: 'current server session' });
    }
    if (req.method === 'POST' && url.pathname === '/api/playback/resolve') {
      const data = await bodyJson(req), state = registry.get(data.providerId);
      if (!state?.enabled) return json(res, 404, { ok: false, mode: 'unavailable', reason: 'provider-unavailable' });
      const raw = await state.adapter.getDetails(data.contentId);
      if (!raw) return json(res, 404, { ok: false, mode: 'unavailable', reason: 'content-not-found' });
      const options = await state.adapter.getPlaybackOptions(data.contentId);
      const content = { ...raw, availability: raw.availability || { status: 'unknown' }, playbackOptions: Array.isArray(options) ? options : [] };
      return json(res, 200, resolvePlayback({ provider: { ...state.adapter, enabled: state.enabled }, content, browser: data.browser || {}, approvedDomains: state.adapter.approvedDomains || [] }));
    }
    return json(res, 404, { error: { code: 'not-found', message: 'Route not found.' } });
  } catch (error) {
    const status = error.status || 500;
    return json(res, status, { error: { code: status === 500 ? 'internal-error' : 'request-error', message: status === 500 ? 'The watchShelly service could not complete that request.' : error.message } });
  }
}

const port = Number(process.env.PORT || 4173);
http.createServer(handler).listen(port, '127.0.0.1', () => console.log(`watchShelly running at http://127.0.0.1:${port}`));
