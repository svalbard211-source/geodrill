// Per-country choices for the data build. Everything here is a plain editorial choice
// made for this project (no third-party data). See README "Limits".

// Natural Earth admin-1 is too fine for these countries: level 1 = the NE `region`
// field (dissolved), level 2 = the raw NE admin-1 units.
// `group(p)` may override how a raw unit maps to its level-1 group.
export const GROUPED = {
  FR: { l1: ['Regions', 'Régions'], l2: ['Departments', 'Départements'] },
  IT: { l1: ['Regions', 'Régions'], l2: ['Provinces (before 2016)', 'Provinces (avant 2016)'] },
  ES: { l1: ['Autonomous communities', 'Communautés autonomes'], l2: ['Provinces', 'Provinces'] },
  GB: {
    l1: ['Nations and regions', 'Nations et régions'],
    l2: ['Council areas', 'Collectivités locales'],
    group: (p) => (p.geonunit === 'England' ? p.region : p.geonunit),
  },
  PH: { l1: ['Regions', 'Régions'], l2: ['Provinces and cities', 'Provinces et villes'] },
  SI: { l1: ['Statistical regions', 'Régions statistiques'], l2: ['Municipalities', 'Communes'] },
  LV: { l1: ['Regions', 'Régions'], l2: ['Municipalities (before 2021)', 'Municipalités (avant 2021)'] },
  UG: { l1: ['Regions', 'Régions'], l2: ['Districts', 'Districts'] },
  MT: { l1: ['Regions', 'Régions'], l2: ['Local councils', 'Conseils locaux'] },
  AZ: { l1: ['Economic regions', 'Régions économiques'], l2: ['Districts', 'Districts'] },
  BF: { l1: ['Regions', 'Régions'], l2: ['Provinces', 'Provinces'] },
};

// Level 1 = raw NE admin-1, plus a coarser grouping offered as an extra tab.
export const SECONDARY = {
  JP: { l2: ['Regions', 'Régions'], fill: { Saga: 'Kyushu', Nagasaki: 'Kyushu' } },
  RU: {
    l2: ['Federal districts', 'Districts fédéraux'],
    // NE's `region` field still has 6 districts (Southern and North Caucasian folded into Volga, and
    // Buryatia and Zabaykalsky in Siberia): the 8 current federal districts are set here by hand.
    set: {
      Krasnodar: 'Southern', Adygey: 'Southern', Kalmyk: 'Southern', "Astrakhan'": 'Southern', Volgograd: 'Southern', Rostov: 'Southern',
      Dagestan: 'North Caucasian', Ingush: 'North Caucasian', 'Kabardin-Balkar': 'North Caucasian', 'Karachay-Cherkess': 'North Caucasian',
      'North Ossetia': 'North Caucasian', Chechnya: 'North Caucasian', "Stavropol'": 'North Caucasian',
      Buryat: 'Far Eastern', Chita: 'Far Eastern',
    },
  },
  IN: { l2: ['Zones', 'Zones'], set: { Ladakh: 'North', 'Andaman and Nicobar': 'East' } },
  CN: { l2: ['Regions', 'Grandes régions'], set: { Fujian: 'East China' } },
  TH: { l2: ['Regions', 'Régions'] },
  IE: { l2: ['Regions', 'Régions'] },
  HU: { l2: ['Regions', 'Régions'] },
};

// Name of a unit's administrative type, per country (level 1 tab), when the NE type is mixed.
export const L1_LABEL = {
  US: ['States', 'États'], DE: ['States', 'Länder'], AT: ['States', 'Länder'], BR: ['States', 'États'],
  MX: ['States', 'États'], AU: ['States and territories', 'États et territoires'], IN: ['States and territories', 'États et territoires'],
  CA: ['Provinces and territories', 'Provinces et territoires'], CH: ['Cantons', 'Cantons'], JP: ['Prefectures', 'Préfectures'],
  RU: ['Federal subjects', 'Sujets fédéraux'], CN: ['Provinces', 'Provinces'], NO: ['Counties (before 2018)', 'Comtés (avant 2018)'],
  SE: ['Counties', 'Comtés'], VN: ['Provinces (before 2025)', 'Provinces (avant 2025)'], KE: ['Provinces (before 2013)', 'Provinces (avant 2013)'],
  NP: ['Zones (before 2015)', 'Zones (avant 2015)'], GH: ['Regions (before 2018)', 'Régions (avant 2018)'], KZ: ['Regions (before 2022)', 'Régions (avant 2022)'], IE: ['Counties and cities', 'Comtés et villes'], PL: ['Voivodeships', 'Voïvodies'], CZ: ['Regions', 'Régions'],
  ID: ['Provinces (before 2012)', 'Provinces (avant 2012)'], AD: ['Parishes', 'Paroisses'], AE: ['Emirates', 'Émirats'], AR: ['Provinces', 'Provinces'],
  BD: ['Divisions', 'Divisions'], BW: ['Districts', 'Districts'], CF: ['Prefectures', 'Préfectures'], CO: ['Departments', 'Départements'],
  ET: ['Regions', 'Régions'], FJ: ['Divisions', 'Divisions'], GE: ['Regions', 'Régions'], GL: ['Municipalities', 'Municipalités'],
  GM: ['Divisions', 'Divisions'], HU: ['Counties and cities', 'Comitats et villes'], IS: ['Regions', 'Régions'], JM: ['Parishes', 'Paroisses'],
  KR: ['Provinces and cities', 'Provinces et villes'], LI: ['Municipalities', 'Communes'], LY: ['Districts', 'Districts'],
  MD: ['Districts', 'Districts'], MG: ['Regions', 'Régions'], MK: ['Municipalities', 'Municipalités'], NZ: ['Regions', 'Régions'],
  PE: ['Regions', 'Régions'], PK: ['Provinces and territories', 'Provinces et territoires'], SM: ['Municipalities', 'Communes'],
  TD: ['Provinces', 'Provinces'], TL: ['Municipalities', 'Municipalités'], TW: ['Counties and cities', 'Comtés et villes'],
  UA: ['Regions', 'Régions'], VE: ['States', 'États'],
};

// Units left out (remote, uninhabited or not a real subdivision): a list of names, or a test on the NE properties.
export const DROP = {
  NO: (p) => !p.type_en || p.type_en === 'Territory', // the Arctic territories, which are not counties
  NZ: ['Auckland Islands', 'Campbell Islands', 'Antipodes Islands', 'Kermadec Islands', 'The Snares', 'Three Kings Islands', 'Bounty Islands'],
  AU: ['Jervis Bay Territory', 'Macquarie Island', 'Lord Howe Island'],
  CN: ['Paracel Islands'], // not a province (disputed islets, administered from Hainan)
};

// Fixes of single units whose Natural Earth names are wrong or cut. `match`: NE properties to test.
// l/en/fr replace the names; `a` adds accepted spellings; `drop` removes wrong ones.
export const FIX = {
  RU: [
    { match: { name: 'Moskva' }, en: 'Moscow', fr: 'Moscou' },
    { match: { name: 'Moskovskaya' }, en: 'Moscow Oblast', fr: 'Oblast de Moscou' },
    { match: { name: 'Altay' }, en: 'Altai Krai', fr: 'Kraï de l’Altaï', drop: ['Altai Republic', 'République de l’Altaï', "république de l'Altaï", 'Republik Altai', 'República de Altái', 'Repubblica dell’Altaj', 'República de Altai'] },
    { match: { name: 'Gorno-Altay' }, en: 'Altai Republic', fr: 'République de l’Altaï' },
    { match: { name: 'Sakha (Yakutia)' }, fr: 'Sakha (Iakoutie)', drop: ['Chukotka', 'Chukotskiy AOk', 'Chukot', 'Чукотский АОк'] },
    { match: { name: 'Yevrey' }, en: 'Jewish Autonomous Oblast', fr: 'Oblast autonome juif' },
    { match: { name: 'Amur' }, fr: 'Amour' },
  ],
  BR: [{ match: { name: 'Distrito Federal' }, en: 'Federal District', fr: 'District fédéral' }],
  EG: [{ match: { name: 'Al Qahirah' }, fr: 'Le Caire' }],
  PH: [{ match: { name: 'Surigao del Norte' }, en: 'Surigao del Norte', fr: 'Surigao du Nord', drop: ['Dinagat Islands', 'Îles Dinagat', 'des Îles Dinagat'] }],
  GB: [
    { match: { name: 'City' }, en: 'City of London', fr: 'Cité de Londres' },
    { match: { name: 'Halton', gn_name: 'Metropolitan Borough of Wirral' }, l: 'Wirral', en: 'Wirral', fr: 'Wirral', drop: ['Halton', 'Halton Borough'] },
  ],
  VE: [{ match: { name: 'Distrito Capital' }, en: 'Capital District', fr: 'District capitale' }],
  ET: [{ match: { name: 'Southern Nations, Nationalities and Peoples' }, en: 'Southern Nations, Nationalities and Peoples', fr: 'Nations, nationalités et peuples du Sud' }],
  PG: [{ match: { name: 'Northern' }, fr: 'Oro' }],
  AF: [
    { match: { name: 'Parwan', gn_name: 'Panjshir' }, l: 'Panjshir', en: 'Panjshir', fr: 'Panchir', drop: ['Parwan', 'Charikar'] },
    { match: { name: 'Uruzgan', gn_name: 'Wilayat-e Daykundi' }, l: 'Daykundi', en: 'Daykundi', fr: 'Daikundi', drop: ['Uruzgan', 'Urozgan'] },
  ],
  MW: [{ match: { name: 'Chitipa', gn_name: 'Karonga District' }, l: 'Karonga', en: 'Karonga', fr: 'Karonga', drop: ['Chitipa'] }],
  RS: [{ match: { name: 'Pomoravski', name_en: 'Rasina' }, l: 'Rasinski', en: 'Rasina', fr: 'Rasina', drop: ['Pomoravski'] }],
  AZ: [{ match: { name: 'Lankaran', gn_name: 'Lacin Rayonu' }, l: 'Laçın', en: 'Lachin', fr: 'Latchine', drop: ['Lankaran', 'Lenkoran', 'Lənkəran', 'Astara'] }],
  UG: [{ match: { name: 'Mbarara', gn_name: 'Kiruhura District' }, l: 'Kiruhura', en: 'Kiruhura', fr: 'Kiruhura', drop: ['Mbarara'] }],
  HR: [{ match: { name: 'Brodsko-Posavska', name_en: 'Požega-Slavonia' }, l: 'Požeško-Slavonska', en: 'Požega-Slavonia', fr: 'Požega-Slavonie', drop: ['Brodsko-Posavska', 'Brod-Posavina', 'Slavonski Brod-Posavina', 'Brodsko-Posavska Zupanija'] }],
  AE: [
    { match: { name: 'Neutral Zone', name_en: 'Fujairah' }, l: 'Al Fujayrah', en: 'Fujairah', fr: 'Fujaïrah' },
    { match: { name: 'Neutral Zone', name_en: 'Sayh Mudayrah' }, l: 'Sayh Mudayrah', en: 'Sayh Mudayrah', fr: 'Sayh Mudayrah' },
  ],
  UA: [{ match: { name: 'Kiev' }, l: 'Kyiv', en: 'Kyiv', fr: 'Kiev' }],
  SA: [{ match: { name: '`Asir' }, l: 'Asir', en: 'Asir', fr: 'Asir' }],
  YE: [{ match: { name: '`Adan' }, l: 'Adan', en: 'Aden', fr: 'Aden' }],
  US: [{ match: { name: 'District of Columbia' }, a: ['Washington DC', 'Washington D.C.', 'DC', 'D.C.'] }],
};

// Country names: Natural Earth gives the formal name for a few.
export const COUNTRY_NAMES = { CN: ['China', 'Chine'] };

// Extra search words for countries (common abbreviations).
export const COUNTRY_SEARCH = {
  US: ['USA', 'US', 'America', 'Amérique'], GB: ['UK', 'Britain', 'Great Britain', 'Grande-Bretagne', 'England', 'Angleterre'],
  AE: ['UAE', 'EAU'], CD: ['RDC', 'DRC'], KR: ['South Korea', 'Corée du Sud'], KP: ['North Korea', 'Corée du Nord'], NL: ['Holland', 'Hollande'],
  CZ: ['Czechia', 'Tchéquie', 'Česko'], CI: ['Ivory Coast'],
  DE: ['Deutschland'], AT: ['Österreich'], CH: ['Schweiz', 'Svizzera'], ES: ['España'], IT: ['Italia'], NL: ['Nederland'], PL: ['Polska'],
  SE: ['Sverige'], NO: ['Norge'], DK: ['Danmark'], FI: ['Suomi'], HU: ['Magyarország'], HR: ['Hrvatska'], BR: ['Brasil'], GR: ['Hellas', 'Ellada'],
};

// Units always drawn in an inset box even if they are close to the main mass.
export const FORCE_INSET = { US: ['Alaska', 'Hawaii'] };

// Countries left out: islands scattered over an ocean, or no meaningful admin-1 in NE.
export const SKIP = ['AQ', 'AX', 'KI', 'FM', 'MH', 'TV', 'NR', 'PW', 'SC', 'MV', 'TO', 'WS', 'VU', 'SB', 'CV', 'BS', 'MU', 'AG', 'KN',
  'TT', 'GD', 'VC', 'LC', 'DM', 'BB', 'ST', 'KM', 'MC', 'VA', 'SG', 'BH', 'HK', 'MO', 'PS'];

// Names of the dissolved groups, in English and French (hand-written, project's own).
export const GROUP_NAMES = {
  FR: {
    'Occitanie': ['Occitania', 'Occitanie'], 'Auvergne-Rhône-Alpes': ['Auvergne-Rhône-Alpes', 'Auvergne-Rhône-Alpes'],
    'Nouvelle-Aquitaine': ['Nouvelle-Aquitaine', 'Nouvelle-Aquitaine'], 'Grand Est': ['Grand Est', 'Grand Est'],
    'Bourgogne-Franche-Comté': ['Bourgogne-Franche-Comté', 'Bourgogne-Franche-Comté'], 'Île-de-France': ['Île-de-France', 'Île-de-France'],
    "Provence-Alpes-Côte-d'Azur": ["Provence-Alpes-Côte d'Azur", "Provence-Alpes-Côte d'Azur"], 'Centre-Val de Loire': ['Centre-Val de Loire', 'Centre-Val de Loire'],
    'Hauts-de-France': ['Hauts-de-France', 'Hauts-de-France'], 'Pays de la Loire': ['Pays de la Loire', 'Pays de la Loire'],
    'Normandie': ['Normandy', 'Normandie'], 'Bretagne': ['Brittany', 'Bretagne'], 'Corse': ['Corsica', 'Corse'],
    'Guyane française': ['French Guiana', 'Guyane'], 'Martinique': ['Martinique', 'Martinique'], 'Guadeloupe': ['Guadeloupe', 'Guadeloupe'],
    'Réunion': ['Réunion', 'La Réunion'], 'Mayotte': ['Mayotte', 'Mayotte'],
  },
  IT: {
    'Lombardia': ['Lombardy', 'Lombardie'], 'Toscana': ['Tuscany', 'Toscane'], 'Emilia-Romagna': ['Emilia-Romagna', 'Émilie-Romagne'],
    'Sicily': ['Sicily', 'Sicile', 'Sicilia'], 'Piemonte': ['Piedmont', 'Piémont'], 'Sardegna': ['Sardinia', 'Sardaigne'],
    'Veneto': ['Veneto', 'Vénétie'], 'Apulia': ['Apulia', 'Pouilles', 'Puglia'], 'Marche': ['Marche', 'Marches'], 'Calabria': ['Calabria', 'Calabre'],
    'Campania': ['Campania', 'Campanie'], 'Lazio': ['Lazio', 'Latium'], 'Liguria': ['Liguria', 'Ligurie'],
    'Friuli-Venezia Giulia': ['Friuli-Venezia Giulia', 'Frioul-Vénétie julienne'], 'Abruzzo': ['Abruzzo', 'Abruzzes'],
    'Trentino-Alto Adige': ['Trentino-South Tyrol', 'Trentin-Haut-Adige'], 'Molise': ['Molise', 'Molise'], 'Basilicata': ['Basilicata', 'Basilicate'],
    'Umbria': ['Umbria', 'Ombrie'], "Valle d'Aosta": ['Aosta Valley', "Vallée d'Aoste"],
  },
  ES: {
    'Castilla y León': ['Castile and León', 'Castille-et-León'], 'Andalucía': ['Andalusia', 'Andalousie'],
    'Castilla-La Mancha': ['Castilla-La Mancha', 'Castille-La Manche'], 'Cataluña': ['Catalonia', 'Catalogne', 'Catalunya'],
    'Galicia': ['Galicia', 'Galice'], 'País Vasco': ['Basque Country', 'Pays basque', 'Euskadi'], 'Aragón': ['Aragon', 'Aragon'],
    'Valenciana': ['Valencian Community', 'Communauté valencienne', 'Comunidad Valenciana'], 'Extremadura': ['Extremadura', 'Estrémadure'],
    'Canary Is.': ['Canary Islands', 'Îles Canaries', 'Canarias'], 'Ceuta': ['Ceuta', 'Ceuta'], 'Melilla': ['Melilla', 'Melilla'],
    'Foral de Navarra': ['Navarre', 'Navarre', 'Navarra'], 'Murcia': ['Murcia', 'Murcie'], 'Asturias': ['Asturias', 'Asturies'],
    'Cantabria': ['Cantabria', 'Cantabrie'], 'Islas Baleares': ['Balearic Islands', 'Îles Baléares', 'Illes Balears'],
    'La Rioja': ['La Rioja', 'La Rioja'], 'Madrid': ['Madrid', 'Madrid'],
  },
  GB: {
    'Greater London': ['Greater London', 'Grand Londres', 'London'], 'North West': ['North West England', 'Nord-Ouest de l\'Angleterre'],
    'South East': ['South East England', 'Sud-Est de l\'Angleterre'], 'South West': ['South West England', 'Sud-Ouest de l\'Angleterre'],
    'Yorkshire and the Humber': ['Yorkshire and the Humber', 'Yorkshire-et-Humber'], 'West Midlands': ['West Midlands', 'Midlands de l\'Ouest'],
    'North East': ['North East England', 'Nord-Est de l\'Angleterre'], 'East Midlands': ['East Midlands', 'Midlands de l\'Est'],
    'East': ['East of England', 'Est de l\'Angleterre'], 'Scotland': ['Scotland', 'Écosse'], 'Wales': ['Wales', 'Pays de Galles', 'Cymru'],
    'Northern Ireland': ['Northern Ireland', 'Irlande du Nord'],
  },
  JP: {
    'Chubu': ['Chūbu', 'Chūbu'], 'Kinki': ['Kansai (Kinki)', 'Kansai (Kinki)', 'Kansai'], 'Kanto': ['Kantō', 'Kantō'], 'Tohoku': ['Tōhoku', 'Tōhoku'],
    'Kyushu': ['Kyūshū', 'Kyūshū'], 'Chugoku': ['Chūgoku', 'Chūgoku'], 'Shikoku': ['Shikoku', 'Shikoku'], 'Hokkaido': ['Hokkaidō', 'Hokkaidō'], 'Okinawa': ['Okinawa', 'Okinawa'],
  },
  RU: {
    'Southern': ['Southern', 'Sud'], 'North Caucasian': ['North Caucasian', 'Caucase du Nord'],
    'Volga': ['Volga', 'Volga'], 'Central': ['Central', 'Centre'], 'Siberian': ['Siberian', 'Sibérie'], 'Northwestern': ['Northwestern', 'Nord-Ouest'],
    'Far Eastern': ['Far Eastern', 'Extrême-Orient'], 'Urals': ['Ural', 'Oural'],
  },
  CN: {
    'South Central China': ['South Central China', 'Centre-Sud'], 'East China': ['East China', 'Est'], 'Northwest China': ['Northwest China', 'Nord-Ouest'],
    'Southwest China': ['Southwest China', 'Sud-Ouest'], 'North China': ['North China', 'Nord'], 'Northeast China': ['Northeast China', 'Nord-Est'],
  },
  IN: {
    'Northeast': ['Northeast', 'Nord-Est'], 'Central': ['Central', 'Centre'], 'South': ['South', 'Sud'], 'East': ['East', 'Est'], 'North': ['North', 'Nord'], 'West': ['West', 'Ouest'],
  },
  TH: {
    'Central': ['Central', 'Centre'], 'Northeastern': ['Northeast (Isan)', 'Nord-Est (Isan)', 'Isan'], 'Southern': ['South', 'Sud'],
    'Northern': ['North', 'Nord'], 'Eastern': ['East', 'Est'], 'Western': ['West', 'Ouest'],
  },
  UG: { 'Eastern': ['Eastern', 'Est'], 'Northern': ['Northern', 'Nord'], 'Western': ['Western', 'Ouest'], 'Central': ['Central', 'Centre'] },
  HU: {
    'Western Transdanubia': ['Western Transdanubia', 'Transdanubie occidentale'], 'Great Southern Plain': ['Southern Great Plain', 'Grande Plaine du Sud'],
    'Central Transdanubia': ['Central Transdanubia', 'Transdanubie centrale'], 'Northern Great Plain': ['Northern Great Plain', 'Grande Plaine du Nord'],
    'Southern Transdanubia': ['Southern Transdanubia', 'Transdanubie méridionale'], 'Northern Hungary': ['Northern Hungary', 'Hongrie du Nord'],
    'Central Hungary': ['Central Hungary', 'Hongrie centrale'],
  },
  MT: { 'Malta Majjistral': ['Northern Malta (Majjistral)', 'Malte du Nord (Majjistral)'], 'Malta Xlokk': ['Southern Malta (Xlokk)', 'Malte du Sud (Xlokk)'], 'Gozo': ['Gozo', 'Gozo', 'Għawdex'] },
};

// Units moved to another country than the one in Natural Earth's default files.
// Crimea and Sevastopol: Natural Earth's current default files draw them in Russia (de facto);
// this project shows them in Ukraine, its internationally recognised border (UN General Assembly
// resolution 68/262), as Natural Earth's own Ukrainian point-of-view files do.
export const MOVE = { Crimea: ['RU', 'UA'], Sevastopol: ['RU', 'UA'] };
