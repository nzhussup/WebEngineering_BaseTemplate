import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Client, Pool } from 'pg';
import * as schema from './db/schema.js';

function createOrm(pool: Pool): NodePgDatabase<typeof schema> {
  return drizzle({ client: pool, schema });
}

export type AppDatabase = ReturnType<typeof createOrm>;

export interface Database {
  readonly orm: AppDatabase;
  ping: () => Promise<void>;
  close: () => Promise<void>;
  listenForBearChanges?: (
    invalidate: () => void,
    onError: (error: Error) => void
  ) => Promise<void>;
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
  let listener: Client | undefined;

  return {
    orm,
    async listenForBearChanges(invalidate, onError): Promise<void> {
      const client = new Client({
        connectionString: options.connectionString,
        connectionTimeoutMillis: options.connectionTimeoutMillis,
      });
      listener = client;
      client.on('notification', (message) => {
        if (message.channel === 'bears_changed') invalidate();
      });
      client.on('error', (error) => {
        invalidate();
        onError(error);
      });
      await client.connect();
      await client.query('LISTEN bears_changed');
    },
    async ping(): Promise<void> {
      await pool.query('SELECT 1');
    },
    async close(): Promise<void> {
      await listener?.end();
      await pool.end();
    },
  };
}
