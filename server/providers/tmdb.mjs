const BASE = 'https://api.themoviedb.org/3';
const CACHE_MS = 15 * 60_000;
const cleanPath = (value) => typeof value === 'string' && /^\/[a-zA-Z0-9/_-]+\.(?:jpg|png|webp)$/i.test(value) ? value : '';

export class TmdbProvider {
  id = 'tmdb';
  name = 'The Movie Database';
  logo = 'TMDB';
  description = 'Live movie metadata from TMDB. Playback availability is handled by separate providers.';
  integrationStatus = 'live';
  documentation = 'https://developer.themoviedb.org/';
  approvedDomains = ['image.tmdb.org'];
  capabilities = { search: true, metadata: true, seasonsEpisodes: false, playbackModes: [], formats: [], drm: [], subtitles: false, multipleAudio: false, authRequired: false, entitlementRequired: false, geoRestrictions: 'not-disclosed-by-metadata-provider', sessionExpiration: null, rateLimit: 'TMDB documented limits; requests throttled and cached by watchShelly' };
  #cache = new Map();
  #queue = Promise.resolve();
  #lastRequestAt = 0;
  #configPromise = null;
  #genrePromise = null;

  isConfigured() { return Boolean(process.env.TMDB_READ_ACCESS_TOKEN || process.env.TMDB_API_KEY); }
  authMode() { return process.env.TMDB_READ_ACCESS_TOKEN ? 'bearer' : process.env.TMDB_API_KEY ? 'api-key' : 'missing'; }
  validateConfig() { const mode = this.authMode(); return { valid: mode !== 'missing', missing: mode === 'missing' ? ['TMDB_READ_ACCESS_TOKEN (recommended) or TMDB_API_KEY'] : [], mode }; }

  async #request(path, params = {}, ttl = CACHE_MS) {
    if (!this.isConfigured()) throw Object.assign(new Error('TMDB credentials are not configured.'), { code: 'configuration-required', status: 503 });
    const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''));
    const cacheKey = `${path}?${search.toString()}`;
    const cached = this.#cache.get(cacheKey);
    if (cached?.expires > Date.now()) return structuredClone(cached.value);
    const url = new URL(`${BASE}${path}`);
    if (!process.env.TMDB_READ_ACCESS_TOKEN) search.set('api_key', process.env.TMDB_API_KEY);
    for (const [key, value] of search) url.searchParams.set(key, value);
    const task = this.#queue.then(async () => {
      const delay = Math.max(0, 250 - (Date.now() - this.#lastRequestAt));
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      this.#lastRequestAt = Date.now();
      const headers = { accept: 'application/json' };
      if (process.env.TMDB_READ_ACCESS_TOKEN) headers.authorization = `Bearer ${process.env.TMDB_READ_ACCESS_TOKEN}`;
      let response;
      try { response = await fetch(url, { headers, signal: AbortSignal.timeout(9000) }); }
      catch (error) { throw Object.assign(new Error(error.name === 'TimeoutError' ? 'TMDB request timed out.' : 'TMDB could not be reached.'), { code: 'provider-network-error', status: 502 }); }
      if (response.status === 401) throw Object.assign(new Error('TMDB rejected the configured credential.'), { code: 'provider-auth-error', status: 502 });
      if (response.status === 429) throw Object.assign(new Error('TMDB rate limit reached. Wait before retrying.'), { code: 'provider-rate-limited', status: 429 });
      if (!response.ok) throw Object.assign(new Error(`TMDB returned HTTP ${response.status}.`), { code: response.status === 404 ? 'content-not-found' : 'provider-error', status: response.status === 404 ? 404 : 502 });
      const value = await response.json();
      for (const [key, entry] of this.#cache) if (entry.expires <= Date.now()) this.#cache.delete(key);
      if (this.#cache.size >= 250) this.#cache.delete(this.#cache.keys().next().value);
      this.#cache.set(cacheKey, { value, expires: Date.now() + ttl });
      return structuredClone(value);
    });
    this.#queue = task.catch(() => {});
    return task;
  }

  async #images() {
    if (!this.#configPromise) this.#configPromise = this.#request('/configuration', {}, 24 * 60 * 60_000).catch((error) => { this.#configPromise = null; throw error; });
    return this.#configPromise;
  }
  async getGenres() {
    if (!this.#genrePromise) this.#genrePromise = this.#request('/genre/movie/list', { language: 'en-US' }, 24 * 60 * 60_000).then((data) => data.genres || []).catch((error) => { this.#genrePromise = null; throw error; });
    return structuredClone(await this.#genrePromise);
  }
  async #image(path, type, minWidth) {
    const file = cleanPath(path);
    if (!file) return '';
    try {
      const config = await this.#images(), images = config.images;
      if (!images || new URL(images.secure_base_url).hostname !== 'image.tmdb.org') return '';
      const sizes = type === 'poster' ? images.poster_sizes : images.backdrop_sizes;
      const size = sizes.find((name) => name === 'original' || Number(name.slice(1)) >= minWidth) || sizes.at(-1);
      return `${images.secure_base_url}${size}${file}`;
    } catch { return ''; }
  }
  async #rawMovie(movie, { detailed = false } = {}) {
    const genres = await this.getGenres().catch(() => []), genreMap = new Map(genres.map((g) => [g.id, g.name]));
    const genreNames = Array.isArray(movie.genres) ? movie.genres.map((g) => g.name).filter(Boolean) : (movie.genre_ids || []).map((id) => genreMap.get(id)).filter(Boolean);
    const credits = movie.credits || {};
    const recs = movie.recommendations?.results || [];
    return {
      id: `tmdb:${movie.id}`, providerContentId: String(movie.id), title: movie.title || movie.original_title,
      alternativeTitles: movie.original_title && movie.original_title !== movie.title ? [movie.original_title] : [],
      year: Number((movie.release_date || '').slice(0, 4)) || null, releaseDate: movie.release_date || '', kind: 'movie',
      description: movie.overview || '', genres: genreNames, poster: await this.#image(movie.poster_path, 'poster', 342),
      backdrop: await this.#image(movie.backdrop_path, 'backdrop', 1280), runtimeMinutes: movie.runtime || null,
      originalLanguage: movie.original_language || '', cast: (credits.cast || []).slice(0, 12).map((person) => person.character ? `${person.name} as ${person.character}` : person.name),
      crew: (credits.crew || []).filter((person) => ['Director', 'Screenplay', 'Writer', 'Producer'].includes(person.job)).slice(0, 12).map((person) => `${person.name} (${person.job})`),
      rating: { value: movie.vote_average, scale: '10', source: 'TMDB' }, popularity: movie.popularity,
      collection: movie.belongs_to_collection ? { id: String(movie.belongs_to_collection.id), name: movie.belongs_to_collection.name, poster: await this.#image(movie.belongs_to_collection.poster_path, 'poster', 342), backdrop: await this.#image(movie.belongs_to_collection.backdrop_path, 'backdrop', 780) } : null,
      related: await Promise.all(recs.slice(0, 12).map(async (item) => ({ id: `tmdb:${item.id}`, title: item.title, year: Number((item.release_date || '').slice(0, 4)) || null, poster: await this.#image(item.poster_path, 'poster', 342), backdrop: await this.#image(item.backdrop_path, 'backdrop', 780) }))),
      availability: { status: 'unknown', note: 'TMDB provides movie metadata. Playback availability has not been checked.' },
      providerData: detailed ? { tmdbId: movie.id, homepage: movie.homepage || '', status: movie.status || '', tagline: movie.tagline || '', budget: movie.budget || 0, revenue: movie.revenue || 0 } : undefined
    };
  }

  async getMovies({ collection = 'popular', page = 1, genreId = '', language = 'en-US', region = '' } = {}) {
    const safePage = Math.max(1, Math.min(500, Number(page) || 1));
    let path, params = { page: safePage, language, region };
    if (genreId) { path = '/discover/movie'; params.with_genres = String(genreId); params.sort_by = 'popularity.desc'; }
    else if (collection === 'trending') { path = '/trending/movie/week'; delete params.page; }
    else if (collection === 'top-rated') path = '/movie/top_rated';
    else if (collection === 'upcoming') path = '/movie/upcoming';
    else if (collection === 'popular') path = '/movie/popular';
    else throw Object.assign(new Error('Unknown TMDB movie collection.'), { code: 'invalid-collection', status: 400 });
    const data = await this.#request(path, params, collection === 'upcoming' ? 60 * 60_000 : CACHE_MS);
    const items = await Promise.all((data.results || []).map((movie) => this.#rawMovie(movie)));
    return { items, page: data.page || safePage, totalPages: data.total_pages || 1, totalResults: data.total_results || items.length };
  }
  async search(query = '', page = 1) {
    const q = String(query).trim().slice(0, 100);
    if (!q) return [];
    const data = await this.#request('/search/movie', { query: q, page: Math.max(1, Number(page) || 1), include_adult: false, language: 'en-US' });
    return Promise.all((data.results || []).map((movie) => this.#rawMovie(movie)));
  }
  async getDetails(id) {
    const numeric = String(id).replace(/^tmdb:/, '');
    if (!/^\d+$/.test(numeric)) return null;
    const movie = await this.#request(`/movie/${numeric}`, { language: 'en-US', append_to_response: 'credits,recommendations' });
    return this.#rawMovie(movie, { detailed: true });
  }
  async getRecommendations(id, page = 1) {
    const numeric = String(id).replace(/^tmdb:/, '');
    if (!/^\d+$/.test(numeric)) return { items: [], page: 1, totalPages: 1 };
    const data = await this.#request(`/movie/${numeric}/recommendations`, { page: Math.max(1, Number(page) || 1), language: 'en-US' });
    return { items: await Promise.all((data.results || []).map((movie) => this.#rawMovie(movie))), page: data.page || 1, totalPages: data.total_pages || 1 };
  }
  async getPlaybackOptions() { return []; }
  async testConnection() {
    const data = await this.#request('/movie/popular', { page: 1, language: 'en-US' }, 60_000);
    return { demonstration: false, message: 'TMDB API responded successfully.', resultCount: data.results?.length || 0, authentication: this.authMode() };
  }
}

export const tmdbProvider = new TmdbProvider();
