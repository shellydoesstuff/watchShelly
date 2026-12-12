import { demoTitles } from './demo-data.mjs';

export const demoCatalogue = {
  id: 'demo-catalogue', name: 'watchShelly Demo Catalogue', logo: 'WS', description: 'Local fictional catalogue for testing discovery, seasons, recommendations, and provider normalization.',
  integrationStatus: 'demonstration', documentation: 'docs/providers.md', approvedDomains: [],
  capabilities: { search: true, metadata: true, seasonsEpisodes: true, playbackModes: [], formats: [], drm: [], subtitles: false, multipleAudio: false, authRequired: false, entitlementRequired: false, geoRestrictions: 'not-applicable-demo', sessionExpiration: null, rateLimit: 'local fixture; no network API' },
  async search(query = '') { const q = query.trim().toLowerCase(); return demoTitles.filter((item) => !q || `${item.title} ${item.genres.join(' ')}`.toLowerCase().includes(q)); },
  async getDetails(id) { return demoTitles.find((item) => item.id === id) || null; },
  async getSeasons(id) { const item = await this.getDetails(id); return item?.seasons || []; },
  async getPlaybackOptions() { return []; },
  async testConnection() { return { demonstration: true, message: 'Demo adapter is responding. No provider API was contacted.' }; },
  validateConfig() { return { valid: true, missing: [], mode: 'demo' }; }
};
