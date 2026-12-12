import { demoTitles } from './demo-data.mjs';

// Twelve shared records demonstrate cross-provider title matching; the remaining eight are unique.
const titles = [...demoTitles.slice(0, 12), ...demoTitles.slice(72, 80)];

export const demoArchive = {
  id: 'demo-archive', name: 'watchShelly Demo Archive', logo: 'DA', description: 'Second independent fixture adapter with overlapping and unique fictional titles.',
  integrationStatus: 'demonstration', documentation: 'docs/providers.md', approvedDomains: [],
  capabilities: { search: true, metadata: true, seasonsEpisodes: false, playbackModes: [], formats: [], drm: [], subtitles: false, multipleAudio: false, authRequired: false, entitlementRequired: false, geoRestrictions: 'not-applicable-demo', sessionExpiration: null, rateLimit: 'local fixture; no network API' },
  async search(query = '') { const q = query.trim().toLowerCase(); return titles.filter((item) => !q || `${item.title} ${item.genres.join(' ')}`.toLowerCase().includes(q)); },
  async getDetails(id) { return titles.find((item) => item.id === id) || null; },
  async getPlaybackOptions() { return []; },
  async testConnection() { return { demonstration: true, message: 'Demo adapter is responding. No external archive or video service was contacted.' }; },
  validateConfig() { return { valid: true, missing: [], mode: 'demo' }; }
};
