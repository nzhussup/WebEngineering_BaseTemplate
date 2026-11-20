import { desc, eq, sql } from 'drizzle-orm';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { comments } from './schema.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});

const [cursor] = await database.orm
  .select({
    bearId: comments.bearId,
    createdAt: comments.createdAt,
    id: comments.id,
  })
  .from(comments)
  .where(eq(comments.author, 'Benchmark'))
  .orderBy(desc(comments.createdAt), desc(comments.id))
  .offset(50_000)
  .limit(1);
if (cursor === undefined) {
  await database.close();
  throw new Error('Run db:seed:benchmark before this benchmark.');
}
const benchmarkCursor = cursor;

async function explain(label: string): Promise<void> {
  const result = await database.orm.execute(sql`
    EXPLAIN (ANALYZE, BUFFERS)
    SELECT id, bear_id, author, text, created_at
    FROM comments
    WHERE bear_id = ${benchmarkCursor.bearId}
      AND (created_at, id) < (${benchmarkCursor.createdAt}, ${benchmarkCursor.id})
    ORDER BY created_at DESC, id DESC
    LIMIT 20
  `);
  console.log(`\n${label}`);
  for (const row of result.rows) {
    console.log(row['QUERY PLAN']);
  }
}

try {
  await database.orm.execute(
    sql`DROP INDEX IF EXISTS comments_bear_created_id_idx`
  );
  await database.orm.execute(sql`ANALYZE comments`);
  await explain('WITHOUT composite index');

  await database.orm.execute(sql`
    CREATE INDEX comments_bear_created_id_idx
    ON comments USING btree (bear_id, created_at, id)
  `);
  await database.orm.execute(sql`ANALYZE comments`);
  await explain('WITH composite index');
} finally {
  await database.orm.execute(sql`
    CREATE INDEX IF NOT EXISTS comments_bear_created_id_idx
    ON comments USING btree (bear_id, created_at, id)
  `);
  await database.close();
}
