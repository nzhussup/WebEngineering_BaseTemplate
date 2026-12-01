import { setTimeout } from 'node:timers/promises';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { claimJob, processJob } from './queue.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});
const shutdown = new AbortController();
function stop(): void {
  shutdown.abort();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

try {
  while (!shutdown.signal.aborted) {
    try {
      const job = await claimJob(database.orm);
      if (job === undefined) await setTimeout(500);
      else await processJob(database.orm, job);
    } catch (error) {
      console.error(
        'Job worker database operation failed',
        error instanceof Error ? error.name : 'Unknown error'
      );
      await setTimeout(1000);
    }
  }
} finally {
  await database.close();
}
