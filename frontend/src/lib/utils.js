import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes, isFrench = true) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return isFrench ? '0 o' : '0 B';
  const units = isFrench ? ['o', 'Ko', 'Mo', 'Go', 'To'] : ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  const val = num / Math.pow(1024, exp);
  const formatted = exp === 0 ? Math.round(val) : val.toFixed(val >= 100 ? 0 : val >= 10 ? 1 : 2);
  return `${formatted} ${units[exp]}`;
}

/**
 * Word count and limits for descriptions and presentations
 */
export const MAX_WORDS_LIMIT = 2000;

export function countWords(text) {
  if (!text || typeof text !== 'string') return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function isWithinWordLimit(text, limit = MAX_WORDS_LIMIT) {
  return countWords(text) <= limit;
}

function hasControlCharacters(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export function sanitizeSafeExternalUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlCharacters(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getSafeEmbedUrl(url) {
  const safe = sanitizeSafeExternalUrl(url);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const watchId = parsed.searchParams.get('v');
      if (watchId && /^[a-zA-Z0-9_-]{6,20}$/.test(watchId)) {
        return `https://www.youtube.com/embed/${encodeURIComponent(watchId)}`;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      const embedIdx = parts[0] === 'embed' || parts[0] === 'shorts' ? parts[1] : '';
      if (embedIdx && /^[a-zA-Z0-9_-]{6,20}$/.test(embedIdx)) {
        return `https://www.youtube.com/embed/${encodeURIComponent(embedIdx)}`;
      }
      return null;
    }
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const vimeoId = parts[parts.length - 1] || '';
      return /^\d+$/.test(vimeoId) ? `https://player.vimeo.com/video/${vimeoId}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Get the full URL for an image/media
 * Handles both safe external URLs (http/https) and local uploads (/uploads/... or /api/uploads/...)
 */
export function getMediaUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || hasControlCharacters(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('//')
  ) {
    return null;
  }

  // If it's already a full URL, validate scheme and block untrusted .svg files
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password) return null;
      const pathnameLower = parsed.pathname.toLowerCase();
      const isDicebear = parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'api.dicebear.com';
      if ((pathnameLower.endsWith('.svg') || pathnameLower.endsWith('.svgz')) && !isDicebear) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  if (trimmed.includes('..') || trimmed.includes('\\')) return null;

  const pathOnly = trimmed.split(/[?#]/)[0].toLowerCase();
  if (pathOnly.endsWith('.svg') || pathOnly.endsWith('.svgz')) {
    return null;
  }

  // If it's a local path, convert to /api/uploads/ path for proper routing
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/api/uploads/')) {
    const apiPath = trimmed.startsWith('/uploads/') ? trimmed.replace('/uploads/', '/api/uploads/') : trimmed;
    const backendUrl = process.env.REACT_APP_BACKEND_URL;
    const isLocalhostEnv = backendUrl && (backendUrl.includes('localhost') || backendUrl.includes('127.0.0.1'));
    const isBrowserOnLocalhost = typeof window !== 'undefined' && window.location && window.location.hostname === 'localhost';
    const useBackendUrl = backendUrl && backendUrl !== 'undefined' && (!isLocalhostEnv || isBrowserOnLocalhost);
    const base = useBackendUrl ? backendUrl : '';
    return `${base}${apiPath}`;
  }

  if (trimmed.startsWith('/images/')) {
    return trimmed;
  }

  return null;
}

/**
 * Check if URL is a valid image that can be displayed
 */
export function isValidImageUrl(url) {
  const safeUrl = getMediaUrl(url);
  if (!safeUrl) return false;

  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'];
  const imageServices = ['unsplash.com', 'dicebear.com', 'pexels.com', 'images.'];
  const lowerUrl = safeUrl.toLowerCase();
  const pathOnly = lowerUrl.split(/[?#]/)[0];

  if (imageExtensions.some(ext => pathOnly.endsWith(ext))) {
    return true;
  }

  if (imageServices.some(service => lowerUrl.includes(service))) {
    return true;
  }

  if (safeUrl.includes('/api/uploads/')) {
    const videoExts = ['.mp4', '.webm', '.mov', '.ogg', '.ogv', '.m4v', '.avi', '.mkv'];
    if (videoExts.some(ext => pathOnly.endsWith(ext))) {
      return false;
    }
    return true;
  }

  return false;
}

export function formatCompressionSummary(compression, isFrench = true) {
  if (!compression || !compression.attempted) return null;
  const orig = formatBytes(compression.original_size_bytes || 0, isFrench);
  const comp = formatBytes(compression.compressed_size_bytes || 0, isFrench);

  if (compression.applied) {
    const pct = compression.savings_percent || 0;
    const base = isFrench
      ? `Image compressée en WebP (avec perte) : ${orig} → ${comp} (-${pct}%).`
      : `Compressed to WebP (lossy): ${orig} → ${comp} (-${pct}%).`;
    if (compression.needs_further_reduction) {
      return `${base} ${compression.note || (isFrench ? 'Envisagez de réduire davantage la taille de cette image.' : 'Consider reducing image size further.')}`;
    }
    return base;
  }

  if (compression.failed) {
    return isFrench
      ? `Original conservé (${orig}) : la compression automatique n'a pas pu s'appliquer.`
      : `Original preserved (${orig}): automatic compression could not be applied.`;
  }

  return isFrench
    ? `Original conservé (${orig}) — déjà optimal.`
    : `Original preserved (${orig}) — already optimal.`;
}

/**
 * Check if URL is an embeddable video (YouTube, Vimeo)
 */
export function isEmbedVideo(url) {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes('youtube.com') || lower.includes('youtu.be') || lower.includes('vimeo.com');
}

/**
 * Check if URL or uploaded file is a direct video file (.mp4, .webm, .mov, etc.)
 */
export function isDirectVideo(url) {
  if (!url) return false;
  const lower = url.toLowerCase();
  const videoExts = ['.mp4', '.webm', '.mov', '.ogg', '.ogv', '.m4v', '.avi', '.mkv'];
  return videoExts.some(ext => lower.includes(ext));
}

/**
 * Check if URL is any video (embed or file)
 */
export function isVideoMedia(url) {
  return isEmbedVideo(url) || isDirectVideo(url);
}

import {
  translateProfession,
  translateCatalogDomain,
  translateCatalogCategory,
  translateStructureType,
  translateProfileTag,
  translateUserRole,
  findCanonicalMetierQuery,
} from './catalogI18n.js';

export {
  translateProfession,
  translateCatalogDomain,
  translateCatalogCategory,
  translateStructureType,
  translateProfileTag,
  translateUserRole,
  findCanonicalMetierQuery,
};

const normalizeSectorKey = (val) =>
  String(val || "")
    .replace(/[’`]/g, "'")
    .trim()
    .toLowerCase();

/**
 * Translate sector / global artistic domain name based on current language (11 languages).
 * Matches both English (`s.name`) and French (`s.name_fr`) stored values.
 */
export function translateSector(sectorName, sectors, language = 'fr') {
  if (!sectorName) return sectorName;

  const targetKey = normalizeSectorKey(sectorName);

  if (Array.isArray(sectors) && sectors.length > 0) {
    const sector = sectors.find(
      (s) =>
        normalizeSectorKey(s?.name) === targetKey ||
        normalizeSectorKey(s?.name_fr) === targetKey
    );
    if (sector) {
      if (language === 'en' && sector.name) return sector.name;
      const fieldMap = {
        fr: 'name_fr', pt: 'name_pt', es: 'name_es', ar: 'name_ar',
        sw: 'name_sw', af: 'name_af', mg: 'name_mg', ti: 'name_ti',
        so: 'name_so', am: 'name_am'
      };
      const field = fieldMap[language];
      if (field && sector[field]) return sector[field];
      // Fall back to static domain dictionary before defaulting to raw name
      const translatedFromDict = translateCatalogDomain(sector.name_fr || sector.name || sectorName, language);
      if (translatedFromDict && translatedFromDict !== (sector.name_fr || sector.name)) {
        return translatedFromDict;
      }
      return sector.name_fr || sector.name || sectorName;
    }
  }

  const dictMatch = translateCatalogDomain(sectorName, language);
  if (dictMatch && dictMatch !== sectorName) return dictMatch;

  return translateProfession(sectorName, language);
}

/**
 * Translate domain / specialty / métier / category name based on current language (11 languages).
 */
export function translateDomain(domainName, domains, sectorName, language = 'fr') {
  if (!domainName) return domainName;

  // First check structured object map if provided (legacy domains by sector)
  if (domains && !Array.isArray(domains) && typeof domains === 'object' && sectorName) {
    const sectorDomains = domains[sectorName];
    if (Array.isArray(sectorDomains)) {
      const targetKey = normalizeSectorKey(domainName);
      const domain = sectorDomains.find(
        (d) =>
          normalizeSectorKey(d?.name) === targetKey ||
          normalizeSectorKey(d?.name_fr) === targetKey
      );
      if (domain && typeof domain === 'object') {
        if (language === 'en' && domain.name) return domain.name;
        const fieldMap = {
          fr: 'name_fr', pt: 'name_pt', es: 'name_es', ar: 'name_ar',
          sw: 'name_sw', af: 'name_af', mg: 'name_mg', ti: 'name_ti',
          so: 'name_so', am: 'name_am'
        };
        const field = fieldMap[language];
        if (field && domain[field]) return domain[field];
      }
    }
  }

  // Next check global domain dictionary, category dictionary, or métier dictionary
  const domainMatch = translateCatalogDomain(domainName, language);
  if (domainMatch && domainMatch !== domainName) return domainMatch;

  const catMatch = translateCatalogCategory(domainName, language);
  if (catMatch && catMatch !== domainName) return catMatch;

  return translateProfession(domainName, language);
}

const COUNTRY_TRANSLATIONS = {
  "maroc": { fr: "Maroc", en: "Morocco", de: "Marokko", pt: "Marrocos", es: "Marruecos", ar: "المغرب", sw: "Moroko", af: "Marokko", mg: "Marôka", ti: "ማሮክ", so: "Marooko", am: "ሞሮኮ" },
  "sénégal": { fr: "Sénégal", en: "Senegal", de: "Senegal", pt: "Senegal", es: "Senegal", ar: "السنغال", sw: "Senegali", af: "Senegal", mg: "Senegala", ti: "ሴኔጋል", so: "Senegaal", am: "ሴኔጋል" },
  "cameroun": { fr: "Cameroun", en: "Cameroon", de: "Kamerun", pt: "Camarões", es: "Camerún", ar: "الكاميرون", sw: "Kameruni", af: "Kameroen", mg: "Kamerona", ti: "ካሜሩን", so: "Kaameruun", am: "ካሜሩን" },
  "kenya": { fr: "Kenya", en: "Kenya", de: "Kenia", pt: "Quénia", es: "Kenia", ar: "كينيا", sw: "Kenya", af: "Kenia", mg: "Kenya", ti: "ኬንያ", so: "Kenya", am: "ኬንያ" },
  "afrique du sud": { fr: "Afrique du Sud", en: "South Africa", de: "Südafrika", pt: "África do Sul", es: "Sudáfrica", ar: "جنوب أفريقيا", sw: "Afrika Kusini", af: "Suid-Afrika", mg: "Afrika Atsimo", ti: "ደቡብ ኣፍሪካ", so: "Koonfur Afrika", am: "ደቡብ አፍሪካ" },
  "france": { fr: "France", en: "France", de: "Frankreich", pt: "França", es: "Francia", ar: "فرنسا", sw: "Ufaransa", af: "Frankryk", mg: "Frantsa", ti: "ፈረንሳይ", so: "Faransiiska", am: "ፈረንሳይ" },
  "belgique": { fr: "Belgique", en: "Belgium", de: "Belgien", pt: "Bélgica", es: "Bélgica", ar: "بلجيكا", sw: "Ubelgiji", af: "België", mg: "Belzika", ti: "ቤልጅክ", so: "Beljam", am: "ቤልጅየም" },
  "canada": { fr: "Canada", en: "Canada", de: "Kanada", pt: "Canadá", es: "Canadá", ar: "كندا", sw: "Kanada", af: "Kanada", mg: "Kanada", ti: "ካናዳ", so: "Kanada", am: "ካናዳ" },
  "états-unis": { fr: "États-Unis", en: "United States", de: "Vereinigte Staaten", pt: "Estados Unidos", es: "Estados Unidos", ar: "الولايات المتحدة", sw: "Marekani", af: "Verenigde State", mg: "Etazonia", ti: "ሕቡራት መንግስታት ኣሜሪካ", so: "Maraykanka", am: "አሜሪካ" },
  "royaume-uni": { fr: "Royaume-Uni", en: "United Kingdom", de: "Vereinigtes Königreich", pt: "Reino Unido", es: "Reino Unido", ar: "المملكة المتحدة", sw: "Uingereza", af: "Verenigde Koninkryk", mg: "Fanjakana Mitambatra", ti: "ዓባይ ብሪጣንያ", so: "Boqortooyada Midowday", am: "ዩናይትድ ኪንግደም" },
  "allemagne": { fr: "Allemagne", en: "Germany", de: "Deutschland", pt: "Alemanha", es: "Alemania", ar: "ألمانيا", sw: "Ujerumani", af: "Duitsland", mg: "Alemaina", ti: "ጀርመን", so: "Jarmalka", am: "ጀርመን" },
  "suisse": { fr: "Suisse", en: "Switzerland", de: "Schweiz", pt: "Suíça", es: "Suiza", ar: "سويسرا", sw: "Uswisi", af: "Switserland", mg: "Soisa", ti: "ስዊዘርላንድ", so: "Swiiska", am: "ስዊዘርላንድ" },
  "italie": { fr: "Italie", en: "Italy", de: "Italien", pt: "Itália", es: "Italia", ar: "إيطاليا", sw: "Italia", af: "Italië", mg: "Italia", ti: "ኢጣልያ", so: "Talyaaniga", am: "ጣሊያን" },
  "espagne": { fr: "Espagne", en: "Spain", de: "Spanien", pt: "Espanha", es: "España", ar: "إسبانيا", sw: "Hispania", af: "Spanje", mg: "Espaina", ti: "ስጳኛ", so: "Isbayn", am: "ስፔን" },
  "algérie": { fr: "Algérie", en: "Algeria", de: "Algerien", pt: "Argélia", es: "Argelia", ar: "الجزائر", sw: "Algeria", af: "Algerië", mg: "Aljeria", ti: "ልጀርያ", so: "Aljeeriya", am: "አልጄሪያ" },
  "tunisie": { fr: "Tunisie", en: "Tunisia", de: "Tunesien", pt: "Tunísia", es: "Túnez", ar: "تونس", sw: "Tunisia", af: "Tunisië", mg: "Tonizia", ti: "ቱኒዝያ", so: "Tunisiya", am: "ቱኒዚያ" },
  "égypte": { fr: "Égypte", en: "Egypt", de: "Ägypten", pt: "Egito", es: "Egipto", ar: "مصر", sw: "Misri", af: "Egipte", mg: "Ejipta", ti: "ግብጺ", so: "Masar", am: "ግብፅ" },
  "nigéria": { fr: "Nigéria", en: "Nigeria", de: "Nigeria", pt: "Nigéria", es: "Nigeria", ar: "نيجيريا", sw: "Nigeria", af: "Nigerië", mg: "Nizeria", ti: "ናይጀሪያ", so: "Nayjeeriya", am: "ናይጄሪያ" },
  "ghana": { fr: "Ghana", en: "Ghana", de: "Ghana", pt: "Gana", es: "Ghana", ar: "غانا", sw: "Ghana", af: "Ghana", mg: "Ghana", ti: "ጋና", so: "Ghana", am: "ጋና" },
  "mali": { fr: "Mali", en: "Mali", de: "Mali", pt: "Mali", es: "Malí", ar: "مالي", sw: "Mali", af: "Mali", mg: "Mali", ti: "ማሊ", so: "Maali", am: "ማሊ" },
  "côte d'ivoire": { fr: "Côte d'Ivoire", en: "Ivory Coast", de: "Elfenbeinküste", pt: "Costa do Marfim", es: "Costa de Marfil", ar: "ساحل العاج", sw: "Pwani ya Vidonge", af: "Ivoorkus", mg: "Côte d'Ivoire", ti: "ኮት ዲቯር", so: "Xeebta Foolmaroodi", am: "ኮት ዲቯር" },
  "éthiopie": { fr: "Éthiopie", en: "Ethiopia", de: "Äthiopien", pt: "Etiópia", es: "Etiopía", ar: "إثيوبيا", sw: "Ethiopia", af: "Ethiopië", mg: "Etiopia", ti: "ኢትዮጵያ", so: "Itoobiya", am: "ኢትዮጵያ" },
  "rwanda": { fr: "Rwanda", en: "Rwanda", de: "Ruanda", pt: "Ruanda", es: "Ruanda", ar: "رواندا", sw: "Rwanda", af: "Rwanda", mg: "Roanda", ti: "ሩዋንዳ", so: "Ruwanda", am: "ሩዋንዳ" },
  "tanzanie": { fr: "Tanzanie", en: "Tanzania", de: "Tansania", pt: "Tanzânia", es: "Tanzania", ar: "تنزانيا", sw: "Tanzania", af: "Tanzanië", mg: "Tanzania", ti: "ታንዛንያ", so: "Tansaaniya", am: "ታንዛኒያ" },
  "ouganda": { fr: "Ouganda", en: "Uganda", de: "Uganda", pt: "Uganda", es: "Uganda", ar: "أوغندا", sw: "Uganda", af: "Uganda", mg: "Oganda", ti: "ኡጋንዳ", so: "Uganda", am: "ዩጋንዳ" },
  "rdc": { fr: "RDC", en: "DRC", de: "DR Kongo", pt: "RDC", es: "RDC", ar: "جمهورية الكونغو الديمقراطية", sw: "Jamhuri ya Kidemokrasia ya Kongo", af: "DRK", mg: "RDC", ti: "ዲሞክራስያዊ ሪፐብሊክ ኮንጎ", so: "Jamhuuriyadda Dimuqraadiga Kongo", am: "ዲሞክራቲክ ሪፐብሊክ ኮንጎ" },
  "congo": { fr: "Congo", en: "Congo", de: "Kongo", pt: "Congo", es: "Congo", ar: "الكونغو", sw: "Kongo", af: "Kongo", mg: "Kongo", ti: "ኮንጎ", so: "Kongo", am: "ኮንጎ" },
  "gabon": { fr: "Gabon", en: "Gabon", de: "Gabun", pt: "Gabão", es: "Gabón", ar: "غابون", sw: "Gabon", af: "Gaboen", mg: "Gabona", ti: "ጋቦን", so: "Gaboon", am: "ጋቦን" },
  "tchad": { fr: "Tchad", en: "Chad", de: "Tschad", pt: "Chade", es: "Chad", ar: "تشاد", sw: "Chad", af: "Tsjad", mg: "Tsady", ti: "ቻድ", so: "Jaad", am: "ቻድ" },
  "angola": { fr: "Angola", en: "Angola", de: "Angola", pt: "Angola", es: "Angola", ar: "أنغولا", sw: "Angola", af: "Angola", mg: "Angola", ti: "ኣንጎላ", so: "Angoola", am: "አንጎላ" },
  "mozambique": { fr: "Mozambique", en: "Mozambique", de: "Mosambik", pt: "Moçambique", es: "Mozambique", ar: "موزمبيق", sw: "Msumbiji", af: "Mosambiek", mg: "Mozambika", ti: "ሞዛምቢክ", so: "Musambique", am: "ሞዛምቢክ" },
  "zimbabwe": { fr: "Zimbabwe", en: "Zimbabwe", de: "Simbabwe", pt: "Zimbabué", es: "Zimbabue", ar: "زيمبابوي", sw: "Zimbabwe", af: "Zimbabwe", mg: "Zimbaboe", ti: "ዚምባብዌ", so: "Simbaabwe", am: "ዚምባብዌ" },
  "namibie": { fr: "Namibie", en: "Namibia", de: "Namibia", pt: "Namíbia", es: "Namibia", ar: "ناميبيا", sw: "Namibia", af: "Namibië", mg: "Namibia", ti: "ናሚቢያ", so: "Namiibiya", am: "ናሚቢያ" },
  "botswana": { fr: "Botswana", en: "Botswana", de: "Botswana", pt: "Botsuana", es: "Botsuana", ar: "بوتسوانا", sw: "Botswana", af: "Botswana", mg: "Botswana", ti: "ብዙዋና", so: "Botswana", am: "ቦትስዋና" },
  "libye": { fr: "Libye", en: "Libya", de: "Libyen", pt: "Líbia", es: "Libia", ar: "ليبيا", sw: "Libya", af: "Libië", mg: "Libia", ti: "ሊብያ", so: "Liibiya", am: "ሊቢያ" },
  "mauritanie": { fr: "Mauritanie", en: "Mauritania", de: "Mauretanien", pt: "Mauritânia", es: "Mauritania", ar: "موريتانيا", sw: "Mauritania", af: "Mauritanië", mg: "Maoritania", ti: "ሞሪታንያ", so: "Murikaaniya", am: "ሞሪታኒያ" },
  "madagascar": { fr: "Madagascar", en: "Madagascar", de: "Madagaskar", pt: "Madagáscar", es: "Madagascar", ar: "مدغشقر", sw: "Madagaska", af: "Madagaskar", mg: "Madagasikara", ti: "ማዳጋስካር", so: "Madagaskar", am: "ማዳጋስካር" }
};

export function translateCountry(countryName, language = 'fr') {
  if (!countryName || typeof countryName !== 'string') return countryName || '';
  const norm = countryName.trim().toLowerCase();
  const entry = COUNTRY_TRANSLATIONS[norm];
  if (!entry) return countryName;
  const lang = language || 'fr';
  return entry[lang] || entry.en || entry.fr || countryName;
}
