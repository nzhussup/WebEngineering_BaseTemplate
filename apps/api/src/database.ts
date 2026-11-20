import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './db/schema.js';

function createOrm(pool: Pool): NodePgDatabase<typeof schema> {
  return drizzle({ client: pool, schema });
}

export type AppDatabase = ReturnType<typeof createOrm>;

export interface Database {
  readonly orm: AppDatabase;
  ping: () => Promise<void>;
  close: () => Promise<void>;
}

export function createDatabase(options: {
  connectionString: string;
  maxConnections: number;
  connectionTimeoutMillis: number;
}): Database {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.maxConnections,
    connectionTimeoutMillis: options.connectionTimeoutMillis,
  });
  const orm = createOrm(pool);

  return {
    orm,
    async ping(): Promise<void> {
      await pool.query('SELECT 1');
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}
