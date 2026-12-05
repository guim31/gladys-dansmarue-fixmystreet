// -----------------------------------------------------------------------------
// The scene action `read_reports`: reads the source again when the last cycle
// is older than one interval, and answers the counts of the zone and one
// sentence ready for a message or a voice ("12 in 7 days and 48 in 30 days
// within 500 m. Latest: …"). A scene action does not receive the user's
// language: the sentence is in the configured `language`.
//
// Every failure is thrown as an ActionFailure, so Gladys shows it in red, in
// the user's language.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ActionFailure, PHRASES, STATUS, describe, render } from './messages.js';

const logger = createLogger({ name: 'dansmarue-fixmystreet-actions' });

export const SCENE_ACTION = 'read_reports';

/** Outputs `text`, `count_7d`, `count_30d`. */
export async function readReports(monitor) {
  const { view, stale } = await monitor.fresh();
  const source = monitor.sourceName;
  if (!view.ready) {
    const center = await monitor.center();
    let reason = 'notReady';
    if (!center) {
      reason = 'noCenter';
    } else if (monitor.config.source === 'open311' && monitor.config.invalidUrl) {
      reason = 'invalidUrl';
    } else if (monitor.failing.has('api')) {
      reason = monitor.rateLimited ? 'rateLimited' : 'apiDown';
    }
    logger.info(`Reports asked by a scene: not available (${reason})`);
    throw new ActionFailure(render(STATUS, reason, { source }));
  }
  if (stale) {
    // The source does not answer now: old figures are not given as fresh.
    logger.info('Reports asked by a scene: the source does not answer');
    throw new ActionFailure(
      render(STATUS, monitor.rateLimited ? 'rateLimited' : 'apiDown', { source }),
    );
  }
  if (view.total7 === null || view.total30 === null) {
    logger.info('Reports asked by a scene: the history is still being read');
    throw new ActionFailure(render(STATUS, 'history'));
  }
  const language = monitor.config.language;
  const text = PHRASES[language].sentence({
    count7: PHRASES[language].reports({ count: view.total7 }),
    count30: view.total30,
    radius: monitor.radiusText(),
    latest: view.latest ? describe(view.latest, language) : null,
  });
  logger.info(`Reports asked by a scene: ${view.total7} in 7 days`);
  return { text, count_7d: view.total7, count_30d: view.total30 };
}
