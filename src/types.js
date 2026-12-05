// -----------------------------------------------------------------------------
// The report types of DansMaRue (field `type` of the open data, 10 values in
// 2025-2026), with a stable key (stored by Gladys: features, scene filters,
// manifest options) and their name in the four languages. `label` is the exact
// French value of the dataset, used in the queries. A type the list does not
// know (one "Dégradation du sol" report in 1.8 million) is `other`.
// -----------------------------------------------------------------------------

export const DMR_TYPES = [
  {
    key: 'abandoned_objects',
    label: 'Objets abandonnés',
    names: {
      en: 'Abandoned objects',
      fr: 'Objets abandonnés',
      de: 'Abgestellte Gegenstände',
      es: 'Objetos abandonados',
    },
  },
  {
    key: 'graffiti',
    label: 'Graffitis, tags, affiches et autocollants',
    names: {
      en: 'Graffiti and posters',
      fr: 'Graffitis et affiches',
      de: 'Graffiti und Plakate',
      es: 'Grafitis y carteles',
    },
  },
  {
    key: 'cleanliness',
    label: 'Propreté',
    names: { en: 'Cleanliness', fr: 'Propreté', de: 'Sauberkeit', es: 'Limpieza' },
  },
  {
    key: 'vehicles',
    label: 'Autos, motos, vélos, trottinettes...',
    names: {
      en: 'Vehicles and scooters',
      fr: 'Autos, vélos, trottinettes',
      de: 'Fahrzeuge und Roller',
      es: 'Vehículos y patinetes',
    },
  },
  {
    key: 'roads',
    label: 'Voirie et espace public',
    names: {
      en: 'Roads and public space',
      fr: 'Voirie et espace public',
      de: 'Straße, öffentlicher Raum',
      es: 'Vía y espacio públicos',
    },
  },
  {
    key: 'street_furniture',
    label: 'Mobiliers urbains',
    names: {
      en: 'Street furniture',
      fr: 'Mobilier urbain',
      de: 'Stadtmobiliar',
      es: 'Mobiliario urbano',
    },
  },
  {
    key: 'businesses',
    label: 'Activités commerciales et professionnelles',
    names: {
      en: 'Shops and businesses',
      fr: 'Activités commerciales',
      de: 'Geschäfte und Gewerbe',
      es: 'Comercios y actividades',
    },
  },
  {
    key: 'trees_animals',
    label: 'Arbres, végétaux et animaux',
    names: {
      en: 'Trees, plants and animals',
      fr: 'Arbres, végétaux et animaux',
      de: 'Bäume, Pflanzen und Tiere',
      es: 'Árboles, plantas y animales',
    },
  },
  {
    key: 'water',
    label: 'Eau',
    names: { en: 'Water', fr: 'Eau', de: 'Wasser', es: 'Agua' },
  },
  {
    key: 'lighting',
    label: 'Éclairage / Électricité',
    names: {
      en: 'Lighting and electricity',
      fr: 'Éclairage et électricité',
      de: 'Beleuchtung und Strom',
      es: 'Alumbrado y electricidad',
    },
  },
];

export const DMR_TYPE_KEYS = DMR_TYPES.map((type) => type.key);

export const OTHER = {
  key: 'other',
  names: { en: 'Other', fr: 'Autre', de: 'Sonstiges', es: 'Otro' },
};

/** The type of a DansMaRue `type` value (the French label of the dataset). */
export function typeOfLabel(label) {
  return DMR_TYPES.find((type) => type.label === label) ?? OTHER;
}

/** The type of a key, `other` included. */
export function typeOfKey(key) {
  return DMR_TYPES.find((type) => type.key === key) ?? OTHER;
}
