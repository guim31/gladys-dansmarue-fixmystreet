// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `reports`.
//
// A heading with the number of reports of the last 7 days within the radius,
// then the newest reports as a `card-list` (8 rows at most, the core's cap):
// the type as title, the date, the distance and the address (or the
// FixMyStreet title) as subtitle, cut at 60 characters. Tapping a row opens the core's detail panel: the
// sub-type or the description, as published, and the FixMyStreet page of the
// report. A caption gives the source and, for DansMaRue, the date of the data
// (three months late); a button opens the source's site. The setting
// `show_source` hides both.
// Budget: 2 texts, 1 card-list, 1 button.
// -----------------------------------------------------------------------------

import { SITE_URL } from './dansmarue.js';
import { PHRASES, formatDate, formatDay, formatDistance, placeOf, typeName } from './messages.js';
import { LIST_SIZE, WIDGET_KEY } from './monitor.js';

export const TTL_SECONDS = 900;

export const TEXT = {
  waiting: {
    en: 'Waiting for the reports…',
    fr: 'En attente des signalements…',
    de: 'Warte auf die Meldungen…',
    es: 'Esperando los avisos…',
  },
  history: {
    en: 'Reading the last 30 days…',
    fr: 'Lecture des 30 derniers jours…',
    de: 'Lese die letzten 30 Tage…',
    es: 'Leyendo los últimos 30 días…',
  },
  inWeek: {
    en: 'in 7 days',
    fr: 'en 7 jours',
    de: 'in 7 Tagen',
    es: 'en 7 días',
  },
  source: { en: 'Source', fr: 'Source', de: 'Quelle', es: 'Fuente' },
  open: { en: 'Open the site', fr: 'Ouvrir le site', de: 'Website öffnen', es: 'Abrir el sitio' },
};

const t = (text, language) => text[language] ?? text.en;
const clip = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

/** One row of the list, and its detail panel. */
export function itemOf(report, language) {
  const item = {
    title: clip(typeName(report, language), 60),
    // The address last: the one cut when the line is too long.
    subtitle: clip(
      [
        formatDate(report, language),
        Number.isFinite(report.distanceM) ? formatDistance(report.distanceM, language) : '',
        placeOf(report),
      ]
        .filter(Boolean)
        .join(' · '),
      60,
    ),
  };
  // The sub-type of DansMaRue, the title of FixMyStreet: as published.
  const description = [report.detail, report.status].filter(Boolean).join(' · ');
  if (description && description !== placeOf(report)) {
    item.description = clip(description, 500);
  }
  if (report.url) {
    item.links = [{ url: report.url, label: 'FixMyStreet' }];
  }
  return item;
}

/** The site of the source, https only (the core refuses other links). */
function siteOf(monitor) {
  if (monitor.config.source === 'dansmarue') {
    return { url: SITE_URL, label: 'DansMaRue' };
  }
  const url = new URL(monitor.config.open311Url);
  return url.protocol === 'https:' ? { url: url.origin, label: url.host } : null;
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    async get(monitor, { settings, language = 'en' } = {}) {
      const lang = PHRASES[language] ? language : 'en';
      const view = monitor.view();
      let heading;
      if (!view.ready) {
        heading = t(TEXT.waiting, lang);
      } else if (view.total7 === null) {
        heading = t(TEXT.history, lang);
      } else {
        heading = clip(
          `${PHRASES[lang].reports({ count: view.total7 })} ${t(TEXT.inWeek, lang)} · ${monitor.radiusText(lang)}`,
          40,
        );
      }
      const components = [{ type: 'text', variant: 'heading', text: heading }];
      if (view.list.length > 0) {
        components.push({
          type: 'card-list',
          display: 'list',
          items: view.list.slice(0, LIST_SIZE).map((report) => itemOf(report, lang)),
        });
      }
      if (settings?.show_source !== false) {
        const site = siteOf(monitor);
        const name = monitor.config.source === 'dansmarue' ? 'DansMaRue' : monitor.sourceName;
        const caption = view.dataDate
          ? `${t(TEXT.source, lang)} : ${name} · ${PHRASES[lang].dataDate({ date: formatDay(view.dataDate, lang) })}`
          : `${t(TEXT.source, lang)} : ${name}`;
        components.push({
          type: 'text',
          variant: 'caption',
          text: lang === 'fr' ? caption : caption.replace(' : ', ': '),
        });
        if (site) {
          components.push({
            type: 'button',
            label: t(TEXT.open, lang),
            icon: 'external-link',
            link: { url: site.url },
          });
        }
      }
      return { ttl_seconds: TTL_SECONDS, components };
    },
  },
};
