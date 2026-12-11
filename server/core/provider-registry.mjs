import { normalizeContent } from './content.mjs';

const REQUIRED = ['id', 'name', 'capabilities', 'testConnection'];

/** Adapter contract: required fields/methods above; all other methods are optional and capability-gated. */
export class ProviderRegistry {
  #providers = new Map();
  register(adapter, config = {}) {
    const missing = REQUIRED.filter((key) => adapter?.[key] == null || (key !== 'id' && key !== 'name' && key !== 'capabilities' && typeof adapter[key] !== 'function'));
    if (missing.length) throw new TypeError(`Provider adapter missing: ${missing.join(', ')}`);
    if (typeof adapter.id !== 'string' || !/^[a-z0-9-]+$/.test(adapter.id) || typeof adapter.name !== 'string' || !adapter.capabilities || typeof adapter.capabilities !== 'object') throw new TypeError('Provider id, name, and capabilities are invalid.');
    for (const [capability, method] of [['search', 'search'], ['metadata', 'getDetails'], ['seasonsEpisodes', 'getSeasons']]) {
      if (adapter.capabilities[capability] && typeof adapter[method] !== 'function') throw new TypeError(`Provider declares ${capability} but does not implement ${method}().`);
    }
    if (adapter.capabilities.playbackModes?.length && typeof adapter.getPlaybackOptions !== 'function') throw new TypeError('Provider declares playback modes but does not implement getPlaybackOptions().');
    if (this.#providers.has(adapter.id)) throw new Error(`Provider already registered: ${adapter.id}`);
    const state = { adapter, enabled: config.enabled !== false, lastChecked: null, lastError: null, responseMs: null, connectionStatus: 'not-tested' };
    this.#providers.set(adapter.id, state);
    return state;
  }
  get(id) { return this.#providers.get(id); }
  list() { return [...this.#providers.values()]; }
  setEnabled(id, enabled) { const state = this.#providers.get(id); if (!state) return false; state.enabled = Boolean(enabled); return true; }
  remove(id) { return this.#providers.delete(id); }
  publicInfo(state) {
    const { adapter, enabled } = state;
    const configStatus = adapter.validateConfig?.() || { valid: true, missing: [] };
    return { id: adapter.id, name: adapter.name, description: adapter.description || '', logo: adapter.logo || '', integrationStatus: adapter.integrationStatus || 'unverified', enabled, capabilities: adapter.capabilities, configStatus, lastChecked: state.lastChecked, lastError: state.lastError, responseMs: state.responseMs, connectionStatus: configStatus.valid ? state.connectionStatus : 'configuration-required', documentation: adapter.documentation || null };
  }
  async test(id) {
    const state = this.#providers.get(id);
    if (!state) return { ok: false, error: 'Provider is not registered.' };
    const config = state.adapter.validateConfig?.();
    if (config && !config.valid) { state.connectionStatus = 'configuration-required'; state.lastError = 'Provider credentials are not configured.'; return { ok: false, configurationRequired: true, error: state.lastError, missing: config.missing || [], responseMs: 0 }; }
    const started = Date.now();
    try {
      const result = await state.adapter.testConnection();
      state.lastChecked = new Date().toISOString(); state.responseMs = Date.now() - started; state.lastError = null;
      state.connectionStatus = result?.demonstration ? 'demonstration' : 'connected';
      return { ok: true, ...result, responseMs: state.responseMs };
    } catch (error) {
      state.lastChecked = new Date().toISOString(); state.responseMs = Date.now() - started; state.lastError = safeError(error); state.connectionStatus = 'error';
      return { ok: false, error: state.lastError, responseMs: state.responseMs };
    }
  }
  async search(query, { timeoutMs = 5000 } = {}) {
    const settled = await Promise.allSettled(this.list().filter((s) => s.enabled && s.adapter.capabilities.search && (s.adapter.validateConfig?.().valid ?? true)).map(async (state) => {
      const { adapter } = state, started = Date.now();
      try {
        const rows = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Provider request timed out.')), timeoutMs);
          Promise.resolve().then(() => adapter.search(query)).then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
        });
        state.lastChecked = new Date().toISOString(); state.responseMs = Date.now() - started; state.lastError = null; state.connectionStatus = adapter.integrationStatus === 'demonstration' ? 'demonstration' : 'connected';
        return rows.map((row) => normalizeContent(row, adapter));
      } catch (error) {
        state.lastChecked = new Date().toISOString(); state.responseMs = Date.now() - started; state.lastError = safeError(error); state.connectionStatus = 'error'; throw error;
      }
    }));
    return settled.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  }
  async details(providerId, contentId) {
    const state = this.#providers.get(providerId);
    if (!state?.enabled || !state.adapter.capabilities.metadata || !(state.adapter.validateConfig?.().valid ?? true)) return null;
    const row = await state.adapter.getDetails(contentId);
    return row ? normalizeContent(row, state.adapter) : null;
  }
}

export function safeError(error) { return String(error?.message || 'Provider request failed.').replace(/(token|secret|key|authorization)\s*[:=]\s*\S+/ig, '$1=[redacted]').slice(0, 240); }
