// -----------------------------------------------------------------------------
// The monitor: reads the reports of the followed source every
// `refresh_interval` minutes, keeps what it needs under /data, publishes the
// states of the device, fires the scene trigger and serves the widget and the
// scene action.
//
// Centre: the coordinates of the configuration, else the first located house
// of Gladys (manifest `location: true`). The coordinates are never logged.
//
// DansMaRue (src/dansmarue.js): one small request per cycle (the time of the
// last rebuild of the dataset); when it changed, four more: the newest date,
// the counts per type over 30 and 7 days, the newest reports of the 7 days.
// Everything is filtered by the server, and dated by the data (three months
// late), not by today.
//
// Open311 (src/open311.js): the new reports of the whole server since the
// newest one read, then the radius here. The reports of the zone are kept 30
// days. The history of a new zone is read backwards a few pages at a time
// (FixMyStreet: about 85 pages of 1000 for 30 days), a cycle every 5 minutes
// until done; the 7- and 30-day counters are published only once their window
// is read to the end, so they never show a partial count.
//
// Trigger "new report": once per report entering the data that was not seen
// before, never at the first reading of a zone (it only sets what is known),
// nor for a report long past (Open311: requested more than 2 hours or two
// intervals ago; DansMaRue: dated more than 2 days before the previous newest
// date). 20 per cycle at most.
//
// States: `publishChangedStates` sends only what changed, plus a heartbeat every
// 12 hours. Everything again in onDeviceCreated and on a reconnection.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { fold, zoneSignature } from './config.js';
import { DansMaRueClient, minusDays } from './dansmarue.js';
import {
  FEATURE_KEYS,
  MAX_COUNT,
  MAX_TEXT,
  buildDevice,
  deviceIds,
  perTypeFeatures,
} from './device.js';
import { distanceKm } from './geo.js';
import {
  PHRASES,
  STATUS,
  describe,
  formatDate,
  formatDay,
  formatDistance,
  join,
  placeOf,
  render,
  typeName,
} from './messages.js';
import { Open311Client } from './open311.js';

const logger = createLogger({ name: 'dansmarue-fixmystreet' });

export const WIDGET_KEY = 'reports';
export const TRIGGER = 'new_report';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DEFAULT_TIMINGS = {
  heartbeatMs: 12 * HOUR,
  // requestWidgetRefresh is rate-limited to one call every 10 s by the core.
  widgetRefreshMs: 10000,
  // The houses of Gladys are read again this often (no update event).
  housesMaxAgeMs: HOUR,
  // Open311: a report requested longer ago than this (or two intervals), read
  // for the first time, is not news.
  freshMs: 2 * HOUR,
  // Open311: the next pages of the history, while it is not read to the end.
  backfillEveryMs: 5 * MINUTE,
  // A pause asked by a 429 without Retry-After.
  pauseMs: 15 * MINUTE,
};

// Open311 pages per cycle: the new reports (FixMyStreet: 2,500 a day, so one
// page per cycle), and the history.
export const FORWARD_PAGES = 10;
export const BACKFILL_PAGES = 10;
// The new reports are read from the newest one read minus this.
const OVERLAP_MS = HOUR;
const RETENTION_MS = 30 * DAY;
// A report dated later than this after now is left out.
const FUTURE_MS = 10 * MINUTE;
// DansMaRue: a report dated this many days before the previous newest date is news.
const DMR_FRESH_DAYS = 2;
// Scene events fired by one cycle at most: the core takes 300 a minute.
export const MAX_EVENTS_PER_CYCLE = 20;
// Reports in the widget and the scene variables.
export const LIST_SIZE = 8;

const SOURCE_NAMES = { dansmarue: 'DansMaRue', open311: 'Open311' };

const newestFirst = (a, b) => b.time - a.time || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0);

function emptyData(signature = null) {
  return {
    version: 1,
    signature,
    seeded: false,
    // DansMaRue
    datasetVersion: null,
    newest: null,
    counts7: {},
    counts30: {},
    recent: [],
    seen: {},
    // Open311
    reports: [],
    newestTime: null,
    backfillCursor: null,
  };
}

export class Monitor {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK fake)
   * @param {object} options.store see src/store.js
   * @param {Function} [options.fetch] fetch
   * @param {boolean} [options.timers] false: no background timer (tests drive the cycles)
   * @param {Function} [options.now] clock in ms
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   */
  constructor({ gladys, store, fetch: fetchImpl, timers = true, now, timings }) {
    this.gladys = gladys;
    this.store = store;
    this.timers = timers;
    this.now = now ?? (() => Date.now());
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.dmr = new DansMaRueClient({ fetch: fetchImpl, now: this.now });
    this.open311 = new Open311Client({ fetch: fetchImpl, now: this.now });
    this.config = null;
    this.data = emptyData();
    this.lastSuccessAt = null;
    this.lastCycleAt = -Infinity;
    this.pausedUntil = 0;
    this.rateLimited = false;
    this.restored = false;
    this.house = undefined;
    this.houseReadAt = -Infinity;
    this.statusKey = undefined;
    this.cycleTimer = null;
    this.backfillTimer = null;
    this.running = null;
    this.lastRefreshAt = -Infinity;
    this.refreshTimer = null;
    // null: the first successful cycle always nudges the widget.
    this.widgetSignature = null;
    this.stopped = false;
    // Keys of the failures already logged, so a repeated one is not logged again.
    this.failing = new Set();
  }

  /** Log a failure once (warn or error), then at debug until `recovered(key)`. */
  failed(key, level, message, err) {
    const details = err ? [message, err] : [message];
    if (this.failing.has(key)) {
      logger.debug(...details);
      return;
    }
    this.failing.add(key);
    logger[level](...details);
  }

  /** One line when a failure logged by `failed(key)` is over. */
  recovered(key, message) {
    if (this.failing.delete(key)) {
      logger.info(message);
    }
  }

  get sourceName() {
    if (this.config.source === 'open311' && this.config.open311Url) {
      return new URL(this.config.open311Url).host;
    }
    return SOURCE_NAMES[this.config.source];
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    this.config = config;
    const saved = await this.store.load();
    if (saved?.version === 1 && typeof saved.signature === 'string' && saved.seeded) {
      this.data = { ...emptyData(), ...saved };
      // Shown until the first cycle, even if the source is down at boot.
      this.restored = true;
    }
    await this.publishDiscovered();
    logger.info(
      `Started: ${SOURCE_NAMES[config.source]} reports read every ${config.refreshMinutes} min`,
    );
    this.schedule();
    this.runCycle();
  }

  /** Reconnection: Gladys may have restarted, publish everything again. */
  async resync(config) {
    this.config = config;
    this.houseReadAt = -Infinity;
    await this.publishDiscovered();
    this.statusKey = undefined;
    await this.updateConnectionStatus();
    this.gladys.forgetPublishedStates?.();
    await this.publishStates();
    this.requestRefresh();
  }

  async reconfigure(config) {
    // A cycle already running finishes with the old configuration, whole.
    await this.running;
    const languageChanged = config.language !== this.config.language;
    this.config = config;
    this.houseReadAt = -Infinity;
    logger.info('Configuration saved');
    if (languageChanged) {
      this.gladys.forgetPublishedStates?.();
    }
    await this.publishDiscovered();
    this.schedule();
    await this.runCycle();
    this.requestRefresh();
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.cycleTimer);
    clearTimeout(this.backfillTimer);
    clearTimeout(this.refreshTimer);
    this.cycleTimer = null;
    this.backfillTimer = null;
    await this.running?.catch(() => {});
    await this.store.flush();
  }

  schedule() {
    if (!this.timers || this.stopped) {
      return;
    }
    clearInterval(this.cycleTimer);
    this.cycleTimer = setInterval(() => this.runCycle(), this.config.refreshMinutes * MINUTE);
    this.cycleTimer.unref?.();
  }

  /** One more cycle soon while the Open311 history is not read to the end. */
  scheduleBackfill() {
    if (!this.timers || this.stopped || this.backfillTimer || !this.backfilling()) {
      return;
    }
    this.backfillTimer = setTimeout(() => {
      this.backfillTimer = null;
      this.runCycle();
    }, this.timings.backfillEveryMs);
    this.backfillTimer.unref?.();
  }

  backfilling() {
    return this.config.source === 'open311' && this.data.backfillCursor !== null;
  }

  async publishDiscovered() {
    await this.gladys.publishDiscoveredDevices([buildDevice(this.gladys, this.config)]);
  }

  ids() {
    return deviceIds(this.gladys, this.config.source);
  }

  isCreated() {
    const id = this.ids().device;
    return (this.gladys.devices ?? []).some((device) => device.external_id === id);
  }

  ours(device) {
    return device?.external_id === this.ids().device;
  }

  // --- Centre ------------------------------------------------------------------

  /** The centre of the radius: the configured coordinates, else the first located house. */
  async center() {
    if (this.config.center) {
      return this.config.center;
    }
    if (this.now() - this.houseReadAt >= this.timings.housesMaxAgeMs) {
      try {
        const houses = await this.gladys.getHouses();
        this.house =
          houses.find(
            (house) => Number.isFinite(house.latitude) && Number.isFinite(house.longitude),
          ) ?? null;
        this.houseReadAt = this.now();
        this.recovered('houses', 'The houses of Gladys are readable again');
      } catch (err) {
        this.failed('houses', 'warn', `Cannot read the houses of Gladys: ${err.message}`);
      }
    }
    return this.house ? { latitude: this.house.latitude, longitude: this.house.longitude } : null;
  }

  // --- Cycles ------------------------------------------------------------------

  runCycle() {
    if (this.running || this.stopped) {
      return this.running;
    }
    this.running = this.cycle()
      .catch((err) => this.failed('cycle', 'error', 'Refresh cycle failed', err))
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  async cycle() {
    const now = this.now();
    this.lastCycleAt = now;
    const center = await this.center();
    if (!center || (this.config.source === 'open311' && this.config.invalidUrl)) {
      await this.updateConnectionStatus();
      return;
    }
    const signature = zoneSignature(this.config, center);
    if (signature !== this.data.signature) {
      // A new zone: read from scratch, and taken as known (no trigger).
      this.data = emptyData(signature);
      this.lastSuccessAt = null;
      this.restored = false;
    }
    if (now < this.pausedUntil) {
      logger.debug('Paused after a 429: no request this cycle');
      return;
    }
    let news;
    try {
      news =
        this.config.source === 'dansmarue'
          ? await this.readDansMaRue(center)
          : await this.readOpen311(center);
      this.recovered('api', `${this.sourceName} answers again`);
    } catch (err) {
      if (err.rateLimited) {
        this.pausedUntil = now + (err.retryAfterMs ?? this.timings.pauseMs);
      }
      this.failed('api', 'warn', `${this.sourceName} unreachable: ${err.message}`);
      this.rateLimited = Boolean(err.rateLimited);
      // What was read before stays published (the Open311 windows slide).
      await this.publishStates();
      await this.updateConnectionStatus();
      return;
    }
    this.rateLimited = false;
    if (this.data.seeded) {
      await this.fire(news);
    } else {
      logger.debug(`First reading of the zone: ${news.length} report(s) taken as known`);
      this.data.seeded = true;
    }
    this.lastSuccessAt = now;
    this.store.save(this.data);
    this.recovered('cycle', 'Refresh cycles work again');
    await this.publishStates();
    await this.updateConnectionStatus();
    const view = this.view();
    const widgetSignature = JSON.stringify([view.total7, view.list.map((report) => report.id)]);
    if (widgetSignature !== this.widgetSignature) {
      this.widgetSignature = widgetSignature;
      this.requestRefresh();
    }
    this.scheduleBackfill();
  }

  /** DansMaRue: everything again when the dataset was rebuilt. Returns the new reports. */
  async readDansMaRue(center) {
    const data = this.data;
    const version = await this.dmr.version();
    if (version !== null && version === data.datasetVersion && data.newest) {
      logger.debug('DansMaRue: the dataset did not change');
      return [];
    }
    const zone = { center, radiusM: this.config.radiusM, types: this.config.types };
    const newest = await this.dmr.newestDate();
    const counts30 = await this.dmr.countByType(zone, minusDays(newest, 29));
    const counts7 = await this.dmr.countByType(zone, minusDays(newest, 6));
    const recent = (await this.dmr.recent(zone, minusDays(newest, 6))).map((report) =>
      this.withDistance(report, center),
    );
    const previous = data.newest;
    const news = previous
      ? recent.filter(
          (report) => !data.seen[report.id] && report.date >= minusDays(previous, DMR_FRESH_DAYS),
        )
      : [];
    // Seen: the reports of the last 14 days of data (older ones never come back as news).
    const seen = {};
    for (const [id, date] of Object.entries(data.seen)) {
      if (date >= minusDays(newest, 14)) {
        seen[id] = date;
      }
    }
    for (const report of recent) {
      seen[report.id] = report.date;
    }
    Object.assign(data, { datasetVersion: version, newest, counts7, counts30, recent, seen });
    logger.debug(
      `DansMaRue read: data up to ${newest}, ${sum(counts7)} report(s) in 7 days, ${news.length} new`,
    );
    return news;
  }

  /** Open311: the new reports of the server, then a few pages of history. Returns the new ones. */
  async readOpen311(center) {
    const data = this.data;
    const now = this.now();
    const url = this.config.open311Url;
    const start30 = now - RETENTION_MS;
    const known = new Set(data.reports.map((report) => report.id));
    const kept = [];
    const keep = (reports) => {
      for (const report of reports) {
        const placed = this.withDistance(report, center);
        if (!known.has(report.id) && this.inZone(placed)) {
          known.add(report.id);
          kept.push(placed);
        }
      }
    };
    // A report dated in the future (a server's clock) would stop the forward reads.
    const valid = (reports) => reports.filter((report) => report.time <= now + FUTURE_MS);
    const newestOf = (reports, floor) =>
      Math.min(now, Math.max(floor, ...reports.map((report) => report.time)));
    let news = [];
    const first = data.newestTime === null;
    if (first) {
      // First reading: the newest pages, then the rest of the history later.
      const read = await this.open311.range(url, { start: start30, maxPages: BACKFILL_PAGES });
      const reports = valid(read.reports);
      keep(reports);
      data.newestTime = newestOf(reports, now - OVERLAP_MS);
      data.backfillCursor = read.complete ? null : read.oldest;
    } else {
      const read = await this.open311.range(url, {
        start: Math.max(start30, data.newestTime - OVERLAP_MS),
        maxPages: FORWARD_PAGES,
      });
      const reports = valid(read.reports);
      keep(reports);
      const freshMs = Math.max(this.timings.freshMs, 2 * this.config.refreshMinutes * MINUTE);
      // Below the history cursor, the reports are not read yet: not news.
      const cursor = data.backfillCursor;
      news = kept.filter(
        (report) => now - report.time <= freshMs && (cursor === null || report.time > cursor),
      );
      data.newestTime = newestOf(reports, data.newestTime);
      if (!read.complete) {
        // A long outage: the gap is read again as history (counters wait, no trigger).
        logger.warn('More new reports than the pages read: the gap is read again as history');
        data.backfillCursor = read.oldest;
      }
    }
    if (!first && data.backfillCursor !== null) {
      try {
        const history = await this.open311.range(url, {
          start: start30,
          end: data.backfillCursor,
          maxPages: BACKFILL_PAGES,
        });
        keep(valid(history.reports));
        data.backfillCursor = history.complete ? null : history.oldest;
        if (data.backfillCursor === null) {
          logger.debug('Open311: the history of 30 days is read');
        }
      } catch (err) {
        // The new reports read above are kept; the history goes on next time.
        logger.debug(`Open311 history not read this cycle: ${err.message}`);
      }
    }
    data.reports = [...kept, ...data.reports]
      .filter((report) => report.time >= start30)
      .sort(newestFirst);
    logger.debug(
      `Open311 read: ${kept.length} report(s) added in the zone, ${data.reports.length} kept, ${news.length} new`,
    );
    return news;
  }

  withDistance(report, center) {
    const distanceM =
      Number.isFinite(report.latitude) && Number.isFinite(report.longitude)
        ? Math.round(
            distanceKm(center.latitude, center.longitude, report.latitude, report.longitude) * 1000,
          )
        : null;
    return { ...report, distanceM };
  }

  /** Open311: within the radius, and of a followed keyword if there are some. */
  inZone(report) {
    if (report.distanceM === null || report.distanceM > this.config.radiusM) {
      return false;
    }
    return this.config.keywords.length === 0 || this.keywordsOf(report).length > 0;
  }

  keywordsOf(report) {
    const haystack = fold(`${report.service ?? ''} ${report.serviceCode ?? ''}`);
    return this.config.keywords
      .filter((keyword) => haystack.includes(keyword.folded))
      .map((keyword) => keyword.key);
  }

  /** A successful cycle, or a reading restored from /data at start. */
  hasReading() {
    return this.lastSuccessAt !== null || this.restored;
  }

  /** Open311: is the history read back to `time`? */
  covered(time) {
    return this.data.backfillCursor === null || this.data.backfillCursor <= time;
  }

  /**
   * What the device, the widget and the scene action show:
   * { ready, total7, total30, perType: { key: count|null }, latest, list, dataDate }.
   * A count is null while it is not known in full.
   */
  view() {
    const data = this.data;
    if (this.config.source === 'dansmarue') {
      const ready = data.newest !== null && this.hasReading();
      return {
        ready,
        total7: ready ? sum(data.counts7) : null,
        total30: ready ? sum(data.counts30) : null,
        perType: Object.fromEntries(
          this.config.types.map((key) => [key, ready ? (data.counts30[key] ?? 0) : null]),
        ),
        latest: ready ? (data.recent[0] ?? null) : null,
        list: ready ? data.recent.slice(0, LIST_SIZE) : [],
        dataDate: ready ? data.newest : null,
      };
    }
    const ready = data.newestTime !== null && this.hasReading();
    const now = this.now();
    const since7 = now - 7 * DAY;
    const since30 = now - RETENTION_MS;
    const inWindow = (since) => data.reports.filter((report) => report.time >= since);
    const ok7 = ready && this.covered(since7);
    const ok30 = ready && this.covered(since30);
    const month = ok30 ? inWindow(since30) : [];
    return {
      ready,
      total7: ok7 ? inWindow(since7).length : null,
      total30: ok30 ? month.length : null,
      perType: Object.fromEntries(
        this.config.keywords.map(({ key }) => [
          key,
          ok30 ? month.filter((report) => this.keywordsOf(report).includes(key)).length : null,
        ]),
      ),
      latest: ready ? (data.reports[0] ?? null) : null,
      list: ready ? data.reports.slice(0, LIST_SIZE) : [],
      dataDate: null,
    };
  }

  /** Fire the scene trigger for the new reports, oldest first. */
  async fire(news) {
    const sorted = [...news].sort((a, b) => -newestFirst(a, b));
    for (const [index, report] of sorted.entries()) {
      if (index >= MAX_EVENTS_PER_CYCLE) {
        logger.debug(`${sorted.length - index} more report(s) not sent to the scenes`);
        break;
      }
      try {
        await this.gladys.publishSceneEvent(TRIGGER, this.eventData(report));
        this.recovered('scene', 'Scene triggers work again');
      } catch (err) {
        this.failed('scene', 'warn', `Firing the scene trigger failed: ${err.message}`);
      }
    }
  }

  /** The flat data of a scene event (fields, then variables of the manifest). */
  eventData(report) {
    const language = this.config.language;
    return {
      type: report.type === 'open311' ? 'other' : report.type,
      source: this.config.source,
      type_name: typeName(report, language),
      detail: report.detail ?? '',
      address: placeOf(report),
      date: formatDate(report, language),
      distance_m: report.distanceM,
      summary: describe(report, language),
      url: report.url ?? '',
    };
  }

  // --- States ------------------------------------------------------------------

  statesOf(view) {
    const ids = this.ids();
    const language = this.config.language;
    const states = [];
    const count = (key, value) => {
      if (value !== null && value !== undefined) {
        states.push({
          device_feature_external_id: ids.feature(key),
          state: Math.min(MAX_COUNT, value),
        });
      }
    };
    count(FEATURE_KEYS.WEEK, view.total7);
    count(FEATURE_KEYS.MONTH, view.total30);
    const latest = view.latest ? describe(view.latest, language) : PHRASES[language].none;
    states.push({
      device_feature_external_id: ids.feature(FEATURE_KEYS.LATEST),
      text: latest.length <= MAX_TEXT ? latest : `${latest.slice(0, MAX_TEXT - 1)}…`,
    });
    if (this.config.source === 'dansmarue' && view.dataDate) {
      states.push({
        device_feature_external_id: ids.feature(FEATURE_KEYS.DATA_DATE),
        text: formatDay(view.dataDate, language),
      });
    }
    for (const { key, group } of perTypeFeatures(this.config, language)) {
      count(key, view.perType[group]);
    }
    return states;
  }

  async publishStates() {
    const view = this.view();
    if (!view.ready || !this.isCreated()) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(this.statesOf(view), {
        heartbeat: this.timings.heartbeatMs,
      });
      this.recovered('publish', 'Publishing the states works again');
    } catch (err) {
      // Sent again at the next cycle (the SDK forgets what Gladys refused).
      this.failed('publish', 'warn', `Publishing the states failed: ${err.message}`);
    }
  }

  async updateConnectionStatus() {
    const parts = [];
    const source = this.sourceName;
    if (this.failing.has('api')) {
      parts.push(render(STATUS, this.rateLimited ? 'rateLimited' : 'apiDown', { source }));
    }
    if (this.config.source === 'open311' && this.config.invalidUrl) {
      parts.push(render(STATUS, 'invalidUrl'));
    }
    // Unknown while the houses could not be read: the logs say why.
    const noHouse = !this.house && this.houseReadAt !== -Infinity;
    if (!this.config.center && noHouse) {
      parts.push(render(STATUS, 'noCenter'));
    } else if (this.config.invalidCenter) {
      parts.push(render(STATUS, 'invalidCenter'));
    }
    const message = parts.length > 0 ? join(...parts) : undefined;
    const connected = !this.failing.has('api') && this.lastSuccessAt !== null;
    const key = JSON.stringify([connected, message]);
    if (key === this.statusKey) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message);
      // Only once accepted: a refused status is sent again at the next cycle.
      this.statusKey = key;
    } catch (err) {
      logger.debug(`Cannot publish the connection status: ${err.message}`);
    }
  }

  // --- Gladys events -----------------------------------------------------------

  async onDeviceCreated(device) {
    if (!this.ours(device)) {
      return;
    }
    if (this.lastSuccessAt === null) {
      await this.runCycle();
    }
    // The SDK forgot the states of the device: everything is published again.
    this.gladys.forgetPublishedStates?.(device.external_id);
    await this.publishStates();
    this.requestRefresh();
  }

  /** A device renamed or deleted: the widget follows. */
  onDeviceChanged() {
    this.requestRefresh();
  }

  /** onPoll fallback: should_poll is false, but a Gladys polling anyway gets an answer. */
  async poll(device) {
    if (!this.ours(device)) {
      return;
    }
    // Read again only if the last cycle is older than half the interval.
    if (this.now() - this.lastCycleAt >= (this.config.refreshMinutes * MINUTE) / 2) {
      await this.runCycle();
    } else {
      await this.publishStates();
    }
  }

  /** The view, read again if the last cycle is older than one interval. */
  async fresh() {
    if (this.now() - this.lastCycleAt >= this.config.refreshMinutes * MINUTE) {
      await this.runCycle();
    } else {
      await this.running;
    }
    return { view: this.view(), stale: this.failing.has('api') };
  }

  /** "500 m" in the configured language. */
  radiusText(language = this.config.language) {
    return formatDistance(this.config.radiusM, language);
  }

  // --- Widget -------------------------------------------------------------------

  requestRefresh() {
    if (this.stopped) {
      return;
    }
    const now = this.now();
    const wait = this.lastRefreshAt + this.timings.widgetRefreshMs - now;
    if (wait <= 0) {
      this.lastRefreshAt = now;
      Promise.resolve(this.gladys.requestWidgetRefresh(WIDGET_KEY)).catch((err) =>
        logger.debug(`Widget refresh refused: ${err.message}`),
      );
    } else if (this.timers && !this.refreshTimer) {
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = null;
        this.requestRefresh();
      }, wait);
      this.refreshTimer.unref?.();
    }
  }
}

function sum(counts) {
  return Object.values(counts ?? {}).reduce((total, value) => total + value, 0);
}
