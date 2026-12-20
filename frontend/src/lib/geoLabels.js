// Display labels for countries and sub-regions. Values are stored in English
// (e.g. "Cameroon", "Central Africa"); French is shown when the site language is French.
const COUNTRY_FR = {
  'Algeria': 'Algérie', 'Egypt': 'Égypte', 'Libya': 'Libye', 'Morocco': 'Maroc',
  'Mauritania': 'Mauritanie', 'Tunisia': 'Tunisie', 'Sudan': 'Soudan',
  'Senegal': 'Sénégal', "Côte d'Ivoire": "Côte d'Ivoire", 'Nigeria': 'Nigéria', 'Ghana': 'Ghana',
  'Mali': 'Mali', 'Benin': 'Bénin', 'Togo': 'Togo', 'Burkina Faso': 'Burkina Faso',
  'Guinea': 'Guinée', 'Cape Verde': 'Cap-Vert', 'Gambia': 'Gambie', 'Guinea-Bissau': 'Guinée-Bissau',
  'Liberia': 'Libéria', 'Niger': 'Niger', 'Sierra Leone': 'Sierra Leone',
  'Cameroon': 'Cameroun', 'DRC': 'RDC', 'Congo': 'Congo (Brazzaville)', 'Gabon': 'Gabon',
  'Chad': 'Tchad', 'Central African Republic': 'République centrafricaine',
  'Equatorial Guinea': 'Guinée équatoriale', 'Sao Tome and Principe': 'Sao Tomé-et-Principe',
  'Kenya': 'Kenya', 'Ethiopia': 'Éthiopie', 'Rwanda': 'Rwanda', 'Tanzania': 'Tanzanie',
  'Uganda': 'Ouganda', 'Madagascar': 'Madagascar', 'Burundi': 'Burundi', 'Comoros': 'Comores',
  'Djibouti': 'Djibouti', 'Eritrea': 'Érythrée', 'Mauritius': 'Maurice', 'Seychelles': 'Seychelles',
  'Somalia': 'Somalie', 'South Sudan': 'Soudan du Sud', 'South Africa': 'Afrique du Sud',
  'Angola': 'Angola', 'Mozambique': 'Mozambique', 'Botswana': 'Botswana', 'Eswatini': 'Eswatini',
  'Lesotho': 'Lesotho', 'Malawi': 'Malawi', 'Namibia': 'Namibie', 'Zambia': 'Zambie',
  'Zimbabwe': 'Zimbabwe', 'Diaspora': 'Diaspora',
};

const REGION_FR = {
  'North Africa': 'Afrique du Nord',
  'West Africa': "Afrique de l'Ouest",
  'Central Africa': 'Afrique Centrale',
  'East Africa': "Afrique de l'Est",
  'Southern Africa': 'Afrique Australe',
  'Diaspora': 'Diaspora',
  'Rest of the World': 'Reste du monde',
};

// French when the site is in French, English otherwise.
export function countryLabel(name, lang) {
  if (!name) return '';
  if (lang === 'fr') return COUNTRY_FR[name] || name;
  return name;
}

export function subregionLabel(name, lang) {
  if (!name) return '';
  if (lang === 'fr') return REGION_FR[name] || name;
  return name;
}
