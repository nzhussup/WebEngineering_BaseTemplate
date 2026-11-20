import { Pool } from 'pg';

export interface Database {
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

  return {
    async ping(): Promise<void> {
      await pool.query('SELECT 1');
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}
