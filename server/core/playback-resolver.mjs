const MODES = ['native', 'embedded', 'external'];

export function resolvePlayback({ provider, content, browser = {}, approvedDomains = [] }) {
  if (!provider || !content) return { ok: false, mode: 'unavailable', reason: 'provider-or-content-missing' };
  if (!provider.enabled) return { ok: false, mode: 'unavailable', reason: 'provider-disabled' };
  if (!content.availability || content.availability.status !== 'available') return { ok: false, mode: 'unavailable', reason: 'availability-unconfirmed' };
  if (provider.capabilities.authRequired && !provider.authenticated) return { ok: false, mode: 'unavailable', reason: 'authentication-required' };
  if (provider.capabilities.entitlementRequired && !provider.entitled) return { ok: false, mode: 'unavailable', reason: 'subscription-required' };
  const options = content.playbackOptions || [];
  for (const mode of MODES) {
    if (!provider.capabilities.playbackModes?.includes(mode)) continue;
    const option = options.find((candidate) => candidate.mode === mode && candidate.authorized === true);
    if (!option) continue;
    if (mode === 'native') {
      if (option.drm && !browser.drm?.includes(option.drm)) continue;
      if (option.format && browser.formats && !browser.formats.includes(option.format)) continue;
      if (option.url && !safeApprovedUrl(option.url, approvedDomains)) continue;
      return { ok: true, mode, providerId: provider.id, format: option.format || null, url: option.url || null, drm: option.drm || null, tracks: option.tracks || [] };
    }
    if (mode === 'embedded' && option.embedUrl && safeApprovedUrl(option.embedUrl, approvedDomains)) return { ok: true, mode, providerId: provider.id, embedUrl: option.embedUrl };
    if (mode === 'external' && option.url && safeApprovedUrl(option.url, approvedDomains)) return { ok: true, mode, providerId: provider.id, url: option.url };
  }
  return { ok: false, mode: 'unavailable', reason: provider.capabilities.drmRequired ? 'drm-not-compatible-or-authorized' : 'no-authorized-playback-option' };
}

function safeApprovedUrl(value, domains) {
  try { const url = new URL(value); return url.protocol === 'https:' && domains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)); } catch { return false; }
}
