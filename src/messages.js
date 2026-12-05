// -----------------------------------------------------------------------------
// Texts sent from the container (feature values, connection status, action and
// scene messages, scene variables), in the four languages of the Gladys
// interface. Entries are strings or functions of one parameter object. German
// says "du", Spanish "usted". Addresses, sub-types and Open311 categories come
// from the source as published: they are not translated; DansMaRue types are
// (src/types.js).
// -----------------------------------------------------------------------------

import { LANGUAGES } from './config.js';
import { typeOfKey } from './types.js';

/** A failure of an action or a scene action: shown in red, in the user's language. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const PHRASES = {
  en: {
    none: 'No report recently',
    reports: ({ count }) => (count === 1 ? '1 report' : `${count} reports`),
    away: ({ distance }) => `${distance} away`,
    sentence: ({ count7, count30, radius, latest }) =>
      `${count7} in 7 days and ${count30} in 30 days within ${radius}.${latest ? ` Latest: ${latest}.` : ''}`,
    dataDate: ({ date }) => `Data up to ${date}`,
    late: 'DansMaRue publishes its reports three months late.',
  },
  fr: {
    none: 'Aucun signalement récent',
    reports: ({ count }) => (count <= 1 ? `${count} signalement` : `${count} signalements`),
    away: ({ distance }) => `à ${distance}`,
    sentence: ({ count7, count30, radius, latest }) =>
      `${count7} en 7 jours et ${count30} en 30 jours dans un rayon de ${radius}.${latest ? ` Le dernier : ${latest}.` : ''}`,
    dataDate: ({ date }) => `Données au ${date}`,
    late: 'DansMaRue publie ses signalements avec trois mois de retard.',
  },
  de: {
    none: 'Keine Meldung in letzter Zeit',
    reports: ({ count }) => (count === 1 ? '1 Meldung' : `${count} Meldungen`),
    away: ({ distance }) => `${distance} entfernt`,
    sentence: ({ count7, count30, radius, latest }) =>
      `${count7} in 7 Tagen und ${count30} in 30 Tagen im Umkreis von ${radius}.${latest ? ` Neueste: ${latest}.` : ''}`,
    dataDate: ({ date }) => `Daten bis ${date}`,
    late: 'DansMaRue veröffentlicht seine Meldungen mit drei Monaten Verspätung.',
  },
  es: {
    none: 'Ningún aviso reciente',
    reports: ({ count }) => (count === 1 ? '1 aviso' : `${count} avisos`),
    away: ({ distance }) => `a ${distance}`,
    sentence: ({ count7, count30, radius, latest }) =>
      `${count7} en 7 días y ${count30} en 30 días en un radio de ${radius}.${latest ? ` El último: ${latest}.` : ''}`,
    dataDate: ({ date }) => `Datos hasta el ${date}`,
    late: 'DansMaRue publica sus avisos con tres meses de retraso.',
  },
};

export const STATUS = {
  en: {
    initFailed: 'Initialization failed, check the integration logs.',
    apiDown: ({ source }) => `${source} does not answer: the reports are not updated.`,
    rateLimited: ({ source }) => `${source} asks to wait (request limit): the integration waits.`,
    noCenter:
      'No centre for the radius: give your house a location in Gladys (Settings, Houses) or type coordinates.',
    invalidCenter: 'The coordinates are not valid: the location of your house is used.',
    invalidUrl: 'The Open311 address is not valid: type the address of a requests.json.',
    notReady: 'No reading yet: try again in a few minutes.',
    history:
      'The history of the last 30 days is still being read: try again in an hour (Open311 only).',
  },
  fr: {
    initFailed: "L'initialisation a échoué, consultez les logs de l'intégration.",
    apiDown: ({ source }) => `${source} ne répond pas : les signalements ne sont pas mis à jour.`,
    rateLimited: ({ source }) =>
      `${source} demande d'attendre (limite de requêtes) : l'intégration patiente.`,
    noCenter:
      'Aucun centre pour le rayon : indiquez la position de votre maison dans Gladys (Paramètres, Maisons) ou saisissez des coordonnées.',
    invalidCenter:
      'Les coordonnées ne sont pas valides : la position de votre maison est utilisée.',
    invalidUrl: "L'adresse Open311 n'est pas valide : saisissez l'adresse d'un requests.json.",
    notReady: 'Pas encore de lecture : réessayez dans quelques minutes.',
    history:
      "L'historique des 30 derniers jours est en cours de lecture : réessayez dans une heure (Open311 seulement).",
  },
  de: {
    initFailed: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
    apiDown: ({ source }) => `${source} antwortet nicht: Die Meldungen werden nicht aktualisiert.`,
    rateLimited: ({ source }) =>
      `${source} bittet zu warten (Anfragelimit): Die Integration wartet.`,
    noCenter:
      'Kein Mittelpunkt für den Radius: Gib deinem Haus in Gladys einen Standort (Einstellungen, Häuser) oder trage Koordinaten ein.',
    invalidCenter: 'Die Koordinaten sind ungültig: Der Standort deines Hauses wird verwendet.',
    invalidUrl: 'Die Open311-Adresse ist ungültig: Trage die Adresse einer requests.json ein.',
    notReady: 'Noch keine Abfrage: Versuche es in ein paar Minuten erneut.',
    history:
      'Der Verlauf der letzten 30 Tage wird noch gelesen: Versuche es in einer Stunde erneut (nur Open311).',
  },
  es: {
    initFailed: 'La inicialización ha fallado, consulte los registros de la integración.',
    apiDown: ({ source }) => `${source} no responde: los avisos no se actualizan.`,
    rateLimited: ({ source }) =>
      `${source} pide esperar (límite de solicitudes): la integración espera.`,
    noCenter:
      'Sin centro para el radio: indique la ubicación de su casa en Gladys (Ajustes, Casas) o introduzca coordenadas.',
    invalidCenter: 'Las coordenadas no son válidas: se usa la ubicación de su casa.',
    invalidUrl: 'La dirección Open311 no es válida: introduzca la dirección de un requests.json.',
    notReady: 'Aún no hay lectura: vuelva a intentarlo en unos minutos.',
    history:
      'El historial de los últimos 30 días aún se está leyendo: vuelva a intentarlo en una hora (solo Open311).',
  },
};

/** One entry of a message table, in every language: `{ en, fr, de, es }`. */
export function render(table, key, params = {}) {
  return Object.fromEntries(
    LANGUAGES.map((language) => {
      const entry = table[language][key];
      return [language, typeof entry === 'function' ? entry(params) : entry];
    }),
  );
}

/** Several multi-language texts joined, language by language. */
export function join(...messages) {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      messages
        .filter(Boolean)
        .map((message) => message[language])
        .join(' '),
    ]),
  );
}

const locale = (language) => (language === 'en' ? 'en-GB' : language);

/**
 * The date of a report: the day alone for DansMaRue (dated by day, read in
 * UTC so it never shifts), day and time in the user's time zone (TZ, set by
 * the Gladys supervisor) for Open311.
 */
export function formatDate(report, language) {
  if (report.dayOnly) {
    return new Intl.DateTimeFormat(locale(language), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(report.time));
  }
  return new Intl.DateTimeFormat(locale(language), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(report.time));
}

/** A day "2026-09-03" in the user's language ("03/09/2026"). */
export const formatDay = (date, language) =>
  formatDate({ dayOnly: true, time: Date.parse(`${date}T12:00:00Z`) }, language);

/** A number in the user's language, e.g. "1,2" in French. */
export function formatNumber(value, language, digits = 0) {
  return new Intl.NumberFormat(locale(language), {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

/** A distance in metres, e.g. "120 m", "1,2 km". */
export function formatDistance(metres, language) {
  if (metres < 1000) {
    return `${formatNumber(Math.round(metres / 10) * 10, language)} m`;
  }
  const km = metres < 10000 ? Math.round(metres / 100) / 10 : Math.round(metres / 1000);
  return `${formatNumber(km, language, Number.isInteger(km) ? 0 : 1)} km`;
}

/** The name of the type of a report: translated for DansMaRue, as published for Open311. */
export function typeName(report, language) {
  if (report.type === 'open311') {
    return report.service ?? 'Open311';
  }
  return typeOfKey(report.type).names[language];
}

/** Where a report is: its address, else its title (FixMyStreet gives no address). */
export const placeOf = (report) => report.address ?? report.detail ?? '';

/**
 * The value of the "Latest report" feature, e.g.
 * "Propreté · 40 rue des Archives, 75004 PARIS · 03/09/2026 · 120 m".
 */
export function describe(report, language) {
  return [
    typeName(report, language),
    placeOf(report),
    formatDate(report, language),
    Number.isFinite(report.distanceM) ? formatDistance(report.distanceM, language) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
