import { sql } from 'drizzle-orm';
import { createWikipediaBearSource } from '../bears/wikipedia.js';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { bears } from './schema.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});

try {
  const source = createWikipediaBearSource({
    apiUrl: config.wikipediaApiUrl,
    userAgent: config.wikimediaUserAgent,
  });
  const fetchedBears = await source.getBears();
  const fetchedAt = new Date();

  await database.orm.transaction(async (transaction) => {
    await transaction
      .insert(bears)
      .values(fetchedBears.map((bear) => ({ ...bear, fetchedAt })))
      .onConflictDoUpdate({
        target: bears.id,
        set: {
          name: sql`excluded.name`,
          binomial: sql`excluded.binomial`,
          imageUrl: sql`excluded.image_url`,
          range: sql`excluded.range`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
    await transaction.execute(sql`NOTIFY bears_changed`);
  });

  console.log(`Seeded ${fetchedBears.length} bears.`);
} finally {
  await database.close();
}
