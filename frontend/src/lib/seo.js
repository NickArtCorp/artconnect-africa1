export const SITE_URL = 'https://www.artconnectafrica.com';
export const BRAND_NAME = 'ArtConnectAfrica';

export function getBaseUrl() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (!origin.includes('ais-dev') && !origin.includes('ais-pre') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
      return origin;
    }
  }
  return SITE_URL;
}

export function getApiBaseUrl() {
  const envUrl = process.env.REACT_APP_BACKEND_URL || process.env.REACT_APP_API_URL;
  const isLocalhostEnv = envUrl && (envUrl.includes('localhost') || envUrl.includes('127.0.0.1'));
  const isBrowserOnLocalhost =
    typeof window !== 'undefined' && window.location && window.location.hostname === 'localhost';
  const useEnvUrl = envUrl && envUrl !== 'undefined' && (!isLocalhostEnv || isBrowserOnLocalhost);
  return useEnvUrl ? envUrl : '';
}

export function slugifySeo(text, fallback = 'item') {
  const cleaned = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function resolveHreflangPaths(pathname = '/') {
  const p = pathname === '' ? '/' : pathname;

  if (p === '/' || p === '/fr' || p === '/en') {
    return { frPath: '/', enPath: '/en' };
  }
  if (p === '/discover' || p === '/fr/artistes' || p === '/en/artists') {
    return { frPath: '/discover', enPath: '/en/artists' };
  }
  if (p === '/projects' || p === '/fr/evenements' || p === '/en/events') {
    return { frPath: '/projects', enPath: '/en/events' };
  }
  if (p === '/actualites' || p === '/fr/guides' || p === '/en/guides') {
    return { frPath: '/actualites', enPath: '/en/guides' };
  }
  if (p === '/fr/partenaires' || p === '/en/partners') {
    return { frPath: '/fr/partenaires', enPath: '/en/partners' };
  }

  const artistMatch = p.match(/^\/(?:fr\/artistes|en\/artists|artist)\/([^/?#]+)/);
  if (artistMatch) {
    const slug = artistMatch[1];
    return { frPath: `/fr/artistes/${slug}`, enPath: `/en/artists/${slug}` };
  }

  const guideMatch = p.match(/^\/(?:fr\/guides|en\/guides)\/([^/?#]+)/);
  if (guideMatch) {
    const slug = guideMatch[1];
    return { frPath: `/fr/guides/${slug}`, enPath: `/en/guides/${slug}` };
  }

  const eventMatch = p.match(/^\/(?:fr\/evenements|en\/events)\/([^/?#]+)/);
  if (eventMatch) {
    const slug = eventMatch[1];
    return { frPath: `/fr/evenements/${slug}`, enPath: `/en/events/${slug}` };
  }

  return { frPath: p, enPath: p };
}
