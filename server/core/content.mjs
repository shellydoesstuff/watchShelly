const text = (value) => typeof value === 'string' ? value.trim() : '';

/** Normalize metadata to watchShelly's provider-neutral content schema. */
export function normalizeContent(raw, provider) {
  if (!raw || !text(raw.title)) throw new TypeError('A content record needs a title.');
  const year = raw.year == null || raw.year === '' ? NaN : Number(raw.year);
  const kind = ['movie', 'series', 'documentary', 'other'].includes(raw.kind) ? raw.kind : 'other';
  return {
    id: text(raw.id) || `${provider.id}:${slug(raw.title)}-${Number.isFinite(year) ? year : 'na'}`,
    title: text(raw.title), alternativeTitles: Array.isArray(raw.alternativeTitles) ? raw.alternativeTitles.map(text).filter(Boolean) : [],
    description: text(raw.description), year: Number.isFinite(year) ? year : null, releaseDate: text(raw.releaseDate), originalLanguage: text(raw.originalLanguage), kind,
    genres: Array.isArray(raw.genres) ? raw.genres.map(text).filter(Boolean) : [],
    poster: safeHttpUrl(raw.poster), backdrop: safeHttpUrl(raw.backdrop), runtimeMinutes: raw.runtimeMinutes == null || raw.runtimeMinutes === '' ? null : Number.isFinite(Number(raw.runtimeMinutes)) ? Number(raw.runtimeMinutes) : null,
    cast: Array.isArray(raw.cast) ? raw.cast.map(text).filter(Boolean) : [], crew: Array.isArray(raw.crew) ? raw.crew.map(text).filter(Boolean) : [],
    rating: raw.rating && typeof raw.rating === 'object' ? { value: Number(raw.rating.value) || null, scale: text(raw.rating.scale), source: text(raw.rating.source) } : null,
    popularity: raw.popularity == null || raw.popularity === '' ? null : Number.isFinite(Number(raw.popularity)) ? Number(raw.popularity) : null,
    collection: raw.collection && typeof raw.collection === 'object' ? { id: text(raw.collection.id), name: text(raw.collection.name), poster: safeHttpUrl(raw.collection.poster), backdrop: safeHttpUrl(raw.collection.backdrop) } : null,
    related: Array.isArray(raw.related) ? raw.related.map((x) => ({ id: text(x.id), title: text(x.title), year: Number(x.year) || null, poster: safeHttpUrl(x.poster), backdrop: safeHttpUrl(x.backdrop) })).filter((x) => x.id && x.title) : [],
    seasons: Array.isArray(raw.seasons) ? raw.seasons.map((s, index) => ({ number: Number(s.number) || index + 1, episodes: Array.isArray(s.episodes) ? s.episodes.map((e, ei) => ({ number: Number(e.number) || ei + 1, title: text(e.title), id: text(e.id) })) : [] })) : [],
    availability: raw.availability && typeof raw.availability === 'object' ? { status: ['available', 'unavailable', 'unknown'].includes(raw.availability.status) ? raw.availability.status : 'unknown', region: text(raw.availability.region), note: text(raw.availability.note) } : { status: 'unknown', region: '', note: '' },
    providerData: provider.id === 'tmdb' && raw.providerData && typeof raw.providerData === 'object' ? {
      tmdbId: Number(raw.providerData.tmdbId) || null, homepage: safeHttpUrl(raw.providerData.homepage),
      status: text(raw.providerData.status), tagline: text(raw.providerData.tagline),
      budget: Number(raw.providerData.budget) || 0, revenue: Number(raw.providerData.revenue) || 0
    } : undefined,
    providers: [{ id: provider.id, name: provider.name, contentId: text(raw.providerContentId) || text(raw.id), status: provider.integrationStatus === 'demonstration' ? 'demonstration' : 'live' }],
    demo: provider.integrationStatus === 'demonstration'
  };
}

export function slug(value) { return text(value).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

export function safeHttpUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
}

/** Conservative title/year matcher; avoid merging same-name works from different years. */
export function contentMatchScore(a, b) {
  const norm = (s) => text(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
  const left = new Set([a.title, ...(a.alternativeTitles || [])].map(norm));
  const right = new Set([b.title, ...(b.alternativeTitles || [])].map(norm));
  if (![...left].some((name) => right.has(name))) return 0;
  if (a.year && b.year && Math.abs(a.year - b.year) > 1) return 0;
  if (a.kind !== 'other' && b.kind !== 'other' && a.kind !== b.kind) return 0;
  return a.year && b.year && a.year === b.year ? 1 : 0.85;
}

export function mergeContent(records) {
  const merged = [];
  for (const item of records) {
    const match = merged.find((candidate) => contentMatchScore(candidate, item) >= 0.85);
    if (!match) { merged.push(structuredClone(item)); continue; }
    match.providers = [...match.providers, ...item.providers.filter((p) => !match.providers.some((known) => known.id === p.id && known.contentId === p.contentId))];
    match.alternativeTitles = [...new Set([...match.alternativeTitles, ...item.alternativeTitles, item.title].filter((t) => t !== match.title))];
    if (!match.description) match.description = item.description;
    if (!match.poster) match.poster = item.poster;
  }
  return merged;
}

/** Stable search ordering: popularity first, then newest release date. Missing metadata sorts last. */
export function sortSearchResults(records) {
  const finiteNumber = (value) => {
    if (value == null || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const releaseTime = (item) => {
    const releaseDate = text(item.releaseDate);
    if (releaseDate) {
      const timestamp = Date.parse(releaseDate);
      if (Number.isFinite(timestamp)) return timestamp;
    }
    const year = finiteNumber(item.year);
    return year != null && year >= 1 ? Date.UTC(year, 0, 1) : null;
  };

  return records.map((item, index) => ({ item, index })).sort((left, right) => {
    const leftPopularity = finiteNumber(left.item.popularity);
    const rightPopularity = finiteNumber(right.item.popularity);
    if (leftPopularity != null && rightPopularity == null) return -1;
    if (leftPopularity == null && rightPopularity != null) return 1;
    if (leftPopularity != null && rightPopularity != null && leftPopularity !== rightPopularity) return rightPopularity - leftPopularity;

    const leftRelease = releaseTime(left.item);
    const rightRelease = releaseTime(right.item);
    if (leftRelease != null && rightRelease == null) return -1;
    if (leftRelease == null && rightRelease != null) return 1;
    if (leftRelease != null && rightRelease != null && leftRelease !== rightRelease) return rightRelease - leftRelease;
    return left.index - right.index;
  }).map(({ item }) => item);
}
