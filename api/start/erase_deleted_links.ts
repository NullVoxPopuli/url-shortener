import app from '@adonisjs/core/services/app';
import logger from '@adonisjs/core/services/logger';
import { eraseOldDeletedLinks } from '#services/deleted_links';

const ONE_DAY = 24 * 60 * 60 * 1000;

async function erase() {
  try {
    await eraseOldDeletedLinks();
  } catch (error) {
    logger.error({ err: error }, 'Failed to erase old deleted links');
  }
}

/**
 * Also at boot, because a server that restarts every day never reaches
 * the interval.
 */
app.ready(async () => {
  await erase();
  setInterval(erase, ONE_DAY).unref();
});
