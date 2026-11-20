import { eq, sql } from 'drizzle-orm';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { bears, comments } from './schema.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});

try {
  const [bear] = await database.orm
    .select({ id: bears.id })
    .from(bears)
    .orderBy(bears.id)
    .limit(1);
  if (bear === undefined) {
    throw new Error('Seed the bears before creating benchmark comments.');
  }

  await database.orm.delete(comments).where(eq(comments.author, 'Benchmark'));
  await database.orm.execute(sql`
    INSERT INTO comments (id, bear_id, author, text, created_at)
    SELECT
      gen_random_uuid(),
      ${bear.id},
      'Benchmark',
      'Generated benchmark comment ' || value,
      clock_timestamp() - (value * interval '1 millisecond')
    FROM generate_series(1, 100000) AS series(value)
  `);

  console.log(`Seeded 100000 benchmark comments for ${bear.id}.`);
} finally {
  await database.close();
}
