import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});

try {
  await migrate(database.orm, {
    migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)),
  });
  console.log('Database migrations completed.');
} finally {
  await database.close();
}
