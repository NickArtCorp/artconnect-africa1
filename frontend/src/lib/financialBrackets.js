export const SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', name_fr: 'Dollar américain ($ USD)', name_en: 'US Dollar ($ USD)', rate: 1, decimals: 0 },
  { code: 'EUR', symbol: '€', name_fr: 'Euro (€ EUR)', name_en: 'Euro (€ EUR)', rate: 0.92, decimals: 0 },
  { code: 'XAF', symbol: 'FCFA', name_fr: 'Franc CFA CEMAC (FCFA XAF)', name_en: 'Central African CFA (XAF)', rate: 600, decimals: 0 },
  { code: 'XOF', symbol: 'FCFA', name_fr: 'Franc CFA UEMOA (FCFA XOF)', name_en: 'West African CFA (XOF)', rate: 600, decimals: 0 },
  { code: 'MAD', symbol: 'MAD', name_fr: 'Dirham marocain (MAD)', name_en: 'Moroccan Dirham (MAD)', rate: 10, decimals: 0 },
  { code: 'DZD', symbol: 'DZD', name_fr: 'Dinar algérien (DZD)', name_en: 'Algerian Dinar (DZD)', rate: 135, decimals: 0 },
  { code: 'TND', symbol: 'TND', name_fr: 'Dinar tunisien (TND)', name_en: 'Tunisian Dinar (TND)', rate: 3.1, decimals: 0 },
  { code: 'EGP', symbol: 'EGP', name_fr: 'Livre égyptienne (EGP)', name_en: 'Egyptian Pound (EGP)', rate: 49, decimals: 0 },
  { code: 'NGN', symbol: '₦', name_fr: 'Naira nigérian (₦ NGN)', name_en: 'Nigerian Naira (₦ NGN)', rate: 1600, decimals: 0 },
  { code: 'GHS', symbol: 'GHS', name_fr: 'Cedi ghanéen (GHS)', name_en: 'Ghanaian Cedi (GHS)', rate: 15, decimals: 0 },
  { code: 'KES', symbol: 'KES', name_fr: 'Shilling kényan (KES)', name_en: 'Kenyan Shilling (KES)', rate: 130, decimals: 0 },
  { code: 'ZAR', symbol: 'R', name_fr: 'Rand sud-africain (R ZAR)', name_en: 'South African Rand (R ZAR)', rate: 18, decimals: 0 },
  { code: 'RWF', symbol: 'RWF', name_fr: 'Franc rwandais (RWF)', name_en: 'Rwandan Franc (RWF)', rate: 1350, decimals: 0 },
  { code: 'GBP', symbol: '£', name_fr: 'Livre sterling (£ GBP)', name_en: 'British Pound (£ GBP)', rate: 0.79, decimals: 0 },
  { code: 'CAD', symbol: 'CA$', name_fr: 'Dollar canadien (CA$ CAD)', name_en: 'Canadian Dollar (CA$ CAD)', rate: 1.38, decimals: 0 }
];

export const COUNTRY_DEFAULT_CURRENCY = {
  Cameroon: 'XAF',
  Cameroun: 'XAF',
  Gabon: 'XAF',
  Congo: 'XAF',
  Chad: 'XAF',
  Tchad: 'XAF',
  Senegal: 'XOF',
  'Sénégal': 'XOF',
  "Côte d'Ivoire": 'XOF',
  Mali: 'XOF',
  Benin: 'XOF',
  'Bénin': 'XOF',
  Togo: 'XOF',
  'Burkina Faso': 'XOF',
  Morocco: 'MAD',
  Maroc: 'MAD',
  Algeria: 'DZD',
  'Algérie': 'DZD',
  Tunisia: 'TND',
  Tunisie: 'TND',
  Egypt: 'EGP',
  'Égypte': 'EGP',
  Nigeria: 'NGN',
  'Nigéria': 'NGN',
  Ghana: 'GHS',
  Kenya: 'KES',
  'South Africa': 'ZAR',
  'Afrique du Sud': 'ZAR',
  Rwanda: 'RWF',
  Diaspora: 'EUR'
};

export function getCurrencyMeta(currencyCode = 'USD') {
  return SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode) || SUPPORTED_CURRENCIES[0];
}

export function getDefaultCurrencyForCountry(countryName) {
  if (!countryName) return 'USD';
  return COUNTRY_DEFAULT_CURRENCY[countryName] || 'USD';
}

/**
 * Rounds an amount to clean human-readable tiers so bracket thresholds stay intuitive in every currency.
 */
export function roundPrettyCurrencyAmount(rawAmount) {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  if (rawAmount < 100) return Math.round(rawAmount / 10) * 10;
  if (rawAmount < 1000) return Math.round(rawAmount / 50) * 50;
  if (rawAmount < 10000) return Math.round(rawAmount / 100) * 100;
  if (rawAmount < 100000) return Math.round(rawAmount / 1000) * 1000;
  if (rawAmount < 1000000) return Math.round(rawAmount / 5000) * 5000;
  if (rawAmount < 10000000) return Math.round(rawAmount / 50000) * 50000;
  if (rawAmount < 100000000) return Math.round(rawAmount / 500000) * 500000;
  return Math.round(rawAmount / 5000000) * 5000000;
}

export function formatCurrencyValue(usdAmount, currencyCode = 'USD', isFrench = true, compact = false) {
  const meta = getCurrencyMeta(currencyCode);
  const converted = currencyCode === 'USD' ? usdAmount : roundPrettyCurrencyAmount(usdAmount * meta.rate);

  if (compact) {
    if (converted >= 1000000000) {
      const num = (converted / 1000000000).toFixed(converted % 1000000000 === 0 ? 0 : 1);
      return `${num}${isFrench ? ' Md' : 'B'} ${meta.symbol}`;
    }
    if (converted >= 1000000) {
      const num = (converted / 1000000).toFixed(converted % 1000000 === 0 ? 0 : 1);
      return `${num}M ${meta.symbol}`;
    }
    if (converted >= 1000) {
      const num = Math.round(converted / 1000);
      return `${num}k ${meta.symbol}`;
    }
  }

  const formattedNum = converted.toLocaleString(isFrench ? 'fr-FR' : 'en-US');
  if (meta.code === 'USD' || meta.code === 'NGN' || meta.code === 'GBP' || meta.code === 'CAD' || meta.code === 'ZAR') {
    return isFrench ? `${formattedNum} ${meta.symbol}` : `${meta.symbol}${formattedNum}`;
  }
  return `${formattedNum} ${meta.symbol}`;
}

export const INCOME_BRACKETS = [
  {
    id: 'lt_1000',
    min_usd: null,
    max_usd: 1000,
    label_fr: 'Moins de 1 000 $ / an',
    label_en: 'Less than $1,000 / year',
    short_fr: '< 1 000 $',
    short_en: '< $1,000',
    order: 1
  },
  {
    id: '1000_5000',
    min_usd: 1000,
    max_usd: 5000,
    label_fr: '1 000 $ – 5 000 $ / an',
    label_en: '$1,000 – $5,000 / year',
    short_fr: '1k – 5k $',
    short_en: '$1k – $5k',
    order: 2
  },
  {
    id: '5000_15000',
    min_usd: 5000,
    max_usd: 15000,
    label_fr: '5 000 $ – 15 000 $ / an',
    label_en: '$5,000 – $15,000 / year',
    short_fr: '5k – 15k $',
    short_en: '$5k – $15k',
    order: 3
  },
  {
    id: '15000_30000',
    min_usd: 15000,
    max_usd: 30000,
    label_fr: '15 000 $ – 30 000 $ / an',
    label_en: '$15,000 – $30,000 / year',
    short_fr: '15k – 30k $',
    short_en: '$15k – $30k',
    order: 4
  },
  {
    id: '30000_60000',
    min_usd: 30000,
    max_usd: 60000,
    label_fr: '30 000 $ – 60 000 $ / an',
    label_en: '$30,000 – $60,000 / year',
    short_fr: '30k – 60k $',
    short_en: '$30k – $60k',
    order: 5
  },
  {
    id: 'gt_60000',
    min_usd: 60000,
    max_usd: null,
    label_fr: 'Plus de 60 000 $ / an',
    label_en: 'More than $60,000 / year',
    short_fr: '> 60 000 $',
    short_en: '> $60,000',
    order: 6
  }
];

export const TURNOVER_BRACKETS = [
  {
    id: 'lt_10000',
    min_usd: null,
    max_usd: 10000,
    label_fr: 'Moins de 10 000 $ / an',
    label_en: 'Less than $10,000 / year',
    short_fr: '< 10 000 $',
    short_en: '< $10,000',
    order: 1
  },
  {
    id: '10000_50000',
    min_usd: 10000,
    max_usd: 50000,
    label_fr: '10 000 $ – 50 000 $ / an',
    label_en: '$10,000 – $50,000 / year',
    short_fr: '10k – 50k $',
    short_en: '$10k – $50k',
    order: 2
  },
  {
    id: '50000_250000',
    min_usd: 50000,
    max_usd: 250000,
    label_fr: '50 000 $ – 250 000 $ / an',
    label_en: '$50,000 – $250,000 / year',
    short_fr: '50k – 250k $',
    short_en: '$50k – $250k',
    order: 3
  },
  {
    id: '250000_1000000',
    min_usd: 250000,
    max_usd: 1000000,
    label_fr: '250 000 $ – 1 000 000 $ / an',
    label_en: '$250,000 – $1,000,000 / year',
    short_fr: '250k – 1M $',
    short_en: '$250k – $1M',
    order: 4
  },
  {
    id: '1000000_5000000',
    min_usd: 1000000,
    max_usd: 5000000,
    label_fr: '1 000 000 $ – 5 000 000 $ / an',
    label_en: '$1,000,000 – $5,000,000 / year',
    short_fr: '1M – 5M $',
    short_en: '$1M – $5M',
    order: 5
  },
  {
    id: 'gt_5000000',
    min_usd: 5000000,
    max_usd: null,
    label_fr: 'Plus de 5 000 000 $ / an',
    label_en: 'More than $5,000,000 / year',
    short_fr: '> 5M $',
    short_en: '> $5M',
    order: 6
  }
];

export function findBracketDefinition(bracketIdOrObj, type = 'income') {
  if (!bracketIdOrObj) return null;
  const id = typeof bracketIdOrObj === 'string' ? bracketIdOrObj : (bracketIdOrObj.bracket_id || bracketIdOrObj.id);
  const list = type === 'turnover' ? TURNOVER_BRACKETS : INCOME_BRACKETS;
  return list.find((b) => b.id === id) || null;
}

export function formatBracketLabel(bracketIdOrObj, type = 'income', currencyCode = 'USD', isFrench = true, short = false) {
  const def = findBracketDefinition(bracketIdOrObj, type);
  if (!def) {
    if (typeof bracketIdOrObj === 'object' && bracketIdOrObj !== null) {
      if (short) return isFrench ? bracketIdOrObj.short_fr : bracketIdOrObj.short_en;
      return isFrench ? bracketIdOrObj.label_fr : bracketIdOrObj.label_en;
    }
    return bracketIdOrObj || '';
  }

  const { min_usd: minUsd, max_usd: maxUsd } = def;
  const perYear = isFrench ? ' / an' : ' / year';

  if (minUsd === null && maxUsd !== null) {
    const val = formatCurrencyValue(maxUsd, currencyCode, isFrench, short);
    if (short) return `< ${val}`;
    return isFrench ? `Moins de ${val}${perYear}` : `Less than ${val}${perYear}`;
  }
  if (minUsd !== null && maxUsd === null) {
    const val = formatCurrencyValue(minUsd, currencyCode, isFrench, short);
    if (short) return `> ${val}`;
    return isFrench ? `Plus de ${val}${perYear}` : `More than ${val}${perYear}`;
  }
  if (minUsd !== null && maxUsd !== null) {
    const vMin = formatCurrencyValue(minUsd, currencyCode, isFrench, short);
    const vMax = formatCurrencyValue(maxUsd, currencyCode, isFrench, short);
    if (short) return `${vMin} – ${vMax}`;
    return `${vMin} – ${vMax}${perYear}`;
  }
  return isFrench ? def.label_fr : def.label_en;
}

export function getBracketLabel(bracketId, type = 'income', isFrench = true, short = false, currencyCode = 'USD') {
  return formatBracketLabel(bracketId, type, currencyCode, isFrench, short);
}

export const AGE_BRACKETS = [
  { id: '18_25', label_fr: '18 – 25 ans', label_en: '18 – 25 years', short_fr: '18-25', short_en: '18-25', order: 1 },
  { id: '26_35', label_fr: '26 – 35 ans', label_en: '26 – 35 years', short_fr: '26-35', short_en: '26-35', order: 2 },
  { id: '36_45', label_fr: '36 – 45 ans', label_en: '36 – 45 years', short_fr: '36-45', short_en: '36-45', order: 3 },
  { id: '46_55', label_fr: '46 – 55 ans', label_en: '46 – 55 years', short_fr: '46-55', short_en: '46-55', order: 4 },
  { id: '56_plus', label_fr: '56 ans et plus', label_en: '56+ years', short_fr: '56+', short_en: '56+', order: 5 }
];

export function getAgeBracketLabel(bracketIdOrObj, isFrench = true, short = false) {
  if (!bracketIdOrObj) return '';
  if (typeof bracketIdOrObj === 'object') {
    if (short) return (isFrench ? bracketIdOrObj.short_fr : bracketIdOrObj.short_en) || bracketIdOrObj.label_fr || '';
    return (isFrench ? bracketIdOrObj.label_fr : bracketIdOrObj.label_en) || bracketIdOrObj.label_fr || '';
  }
  const found = AGE_BRACKETS.find((b) => b.id === bracketIdOrObj);
  if (!found) return bracketIdOrObj;
  if (short) return isFrench ? found.short_fr : found.short_en;
  return isFrench ? found.label_fr : found.label_en;
}

