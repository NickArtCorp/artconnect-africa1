import {
  normalizeCatalogKey,
  DOMAIN_TRANSLATIONS,
  CATEGORY_TRANSLATIONS,
  STRUCTURE_TYPE_TRANSLATIONS,
  PROFILE_TAG_TRANSLATIONS,
  ROLE_TRANSLATIONS,
} from './i18n/domainsAndCategories.js';
import { METIERS_PART_1 } from './i18n/metiersPart1.js';
import { METIERS_PART_2 } from './i18n/metiersPart2.js';
import { METIERS_PART_3 } from './i18n/metiersPart3.js';

export const METIER_TRANSLATIONS = {
  ...METIERS_PART_1,
  ...METIERS_PART_2,
  ...METIERS_PART_3,
};

function buildLookupIndex(map) {
  const index = new Map();
  Object.entries(map).forEach(([canonicalKey, entry]) => {
    index.set(normalizeCatalogKey(canonicalKey), { canonicalKey, entry });
    if (entry && typeof entry === 'object') {
      Object.values(entry).forEach((translatedValue) => {
        const norm = normalizeCatalogKey(translatedValue);
        if (norm && !index.has(norm)) {
          index.set(norm, { canonicalKey, entry });
        }
      });
    }
  });
  return index;
}

const METIER_INDEX = buildLookupIndex(METIER_TRANSLATIONS);
const DOMAIN_INDEX = buildLookupIndex(DOMAIN_TRANSLATIONS);
const CATEGORY_INDEX = buildLookupIndex(CATEGORY_TRANSLATIONS);
const STRUCTURE_INDEX = buildLookupIndex(STRUCTURE_TYPE_TRANSLATIONS);
const TAG_INDEX = buildLookupIndex(PROFILE_TAG_TRANSLATIONS);
const ROLE_INDEX = buildLookupIndex(ROLE_TRANSLATIONS);

function pickLangValue(record, language, fallback) {
  if (!record || !record.entry) return fallback;
  const lang = language || 'fr';
  return record.entry[lang] || record.entry.en || record.entry.fr || fallback;
}

export function translateProfession(name, language = 'fr') {
  if (!name || typeof name !== 'string') return name || '';
  const norm = normalizeCatalogKey(name);
  if (!norm) return name;

  const exact = METIER_INDEX.get(norm);
  if (exact) {
    return pickLangValue(exact, language, name);
  }

  // Handle comma-separated or slash-separated lists if encountered
  if (name.includes(',')) {
    return name
      .split(',')
      .map((part) => {
        const trimmed = part.trim();
        const found = METIER_INDEX.get(normalizeCatalogKey(trimmed));
        return found ? pickLangValue(found, language, trimmed) : trimmed;
      })
      .join(', ');
  }

  // Check if it matches a domain or category string
  const domainMatch = DOMAIN_INDEX.get(norm);
  if (domainMatch) return pickLangValue(domainMatch, language, name);

  const catMatch = CATEGORY_INDEX.get(norm);
  if (catMatch) return pickLangValue(catMatch, language, name);

  return name;
}

export function translateCatalogDomain(name, language = 'fr') {
  if (!name || typeof name !== 'string') return name || '';
  const match = DOMAIN_INDEX.get(normalizeCatalogKey(name));
  return match ? pickLangValue(match, language, name) : name;
}

export function translateCatalogCategory(name, language = 'fr') {
  if (!name || typeof name !== 'string') return name || '';
  const match = CATEGORY_INDEX.get(normalizeCatalogKey(name));
  return match ? pickLangValue(match, language, name) : name;
}

export function translateStructureType(type, language = 'fr') {
  if (!type || typeof type !== 'string') return type || '';
  const match = STRUCTURE_INDEX.get(normalizeCatalogKey(type));
  return match ? pickLangValue(match, language, type) : type;
}

export function translateProfileTag(tag, language = 'fr') {
  if (!tag || typeof tag !== 'string') return tag || '';
  const match = TAG_INDEX.get(normalizeCatalogKey(tag));
  return match ? pickLangValue(match, language, tag) : tag;
}

export function translateUserRole(role, language = 'fr') {
  if (!role || typeof role !== 'string') return role || '';
  const match = ROLE_INDEX.get(normalizeCatalogKey(role));
  return match ? pickLangValue(match, language, role) : role;
}

function foldForSearch(val) {
  return String(val || '')
    .replace(/[’`]/g, "'")
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\-.,;:!?/\\()[\]{}"_+@#&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Given a user-entered search query (in any of the 11 languages),
 * returns canonical French métier names that match, so API searches
 * can match stored French profession names reliably.
 */
export function findCanonicalMetierQuery(input) {
  const norm = foldForSearch(input);
  if (!norm || norm.length < 2) return [];
  const matches = new Set();
  Object.entries(METIER_TRANSLATIONS).forEach(([canonicalKey, entry]) => {
    if (foldForSearch(canonicalKey).includes(norm)) {
      matches.add(canonicalKey);
      return;
    }
    if (entry && typeof entry === 'object') {
      for (const val of Object.values(entry)) {
        if (foldForSearch(val).includes(norm)) {
          matches.add(canonicalKey);
          break;
        }
      }
    }
  });
  return Array.from(matches).slice(0, 15);
}

/**
 * Builds a per-term alias map { [searchTerm]: string[] } mapping any
 * non-French (or translated) profession, domain, structure type, or profile
 * tag term in the query to canonical database values across all 11 languages.
 */
export function findCanonicalSearchAliases(query) {
  const cleaned = foldForSearch(query);
  if (!cleaned || cleaned.length < 2) return {};

  const tokens = cleaned.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) return {};

  const maps = [
    METIER_TRANSLATIONS,
    DOMAIN_TRANSLATIONS,
    STRUCTURE_TYPE_TRANSLATIONS,
    PROFILE_TAG_TRANSLATIONS,
  ];

  const phraseTargets = new Set();
  const termAliases = {};

  const collectMatchesForNeedle = (needle, bucket) => {
    if (!needle || needle.length < 2) return;
    for (const map of maps) {
      for (const [canonicalKey, entry] of Object.entries(map)) {
        const canonicalFold = foldForSearch(canonicalKey);
        let matched = canonicalFold === needle || canonicalFold.includes(needle);
        if (!matched && entry && typeof entry === 'object') {
          for (const val of Object.values(entry)) {
            const foldedVal = foldForSearch(val);
            if (foldedVal && (foldedVal === needle || (needle.length >= 3 && foldedVal.includes(needle)))) {
              matched = true;
              break;
            }
          }
        }
        if (matched) {
          bucket.add(canonicalFold);
          if (bucket.size >= 18) return;
        }
      }
    }
  };

  if (tokens.length > 1) {
    collectMatchesForNeedle(cleaned, phraseTargets);
  }

  for (const term of tokens.slice(0, 8)) {
    const bucket = new Set(phraseTargets);
    collectMatchesForNeedle(term, bucket);
    if (bucket.size > 0) {
      termAliases[term] = Array.from(bucket).slice(0, 18);
    }
  }

  return termAliases;
}
