import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDatabase } from './database.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});
const app = buildApp({
  secureSessionCookie: config.nodeEnv === 'production',
  database,
  corsAllowedOrigins: config.corsAllowedOrigins,
  enableErrorTestRoute: config.enableErrorTestRoute,
  reportImplementation: config.reportImplementation,
  cacheBears: config.cacheBearList,
});

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
