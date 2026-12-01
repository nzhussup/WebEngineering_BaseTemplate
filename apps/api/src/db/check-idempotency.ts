import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { buildApp } from '../app.js';
import { commentSchema } from '../comments/comment.js';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { processJob } from '../jobs/queue.js';
import { bears, comments, jobs, users } from './schema.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});
const id = randomUUID();
const bearId = 'idempotency-' + id;
const user = { id, email: id + '@example.test', role: 'user' };
const app = buildApp({
  database,
  cacheBears: false,
  logger: false,
  resolveSession: async () => user,
});

try {
  await database.orm
    .insert(users)
    .values({ ...user, passwordHash: 'unusable-test-fixture' });
  await database.orm.insert(bears).values({
    id: bearId,
    name: 'Test bear',
    binomial: 'U. test',
    range: 'Test range',
  });
  const base = await app.listen({ host: '127.0.0.1', port: 0 });
  const send = async (text: string): Promise<Response> =>
    await fetch(base + '/api/bears/' + bearId + '/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify({ author: 'Test', text }),
      signal: AbortSignal.timeout(10_000),
    });
  const responses = await Promise.all(
    Array.from({ length: 20 }, async () => {
      const response = await send('Test spam comment');
      return {
        status: response.status,
        location: response.headers.get('location'),
        body: await response.text(),
      };
    })
  );
  const first = responses[0];
  assert.ok(first);
  assert.equal(first.status, 201);
  assert.ok(
    responses.every(
      (response) =>
        response.status === first.status &&
        response.location === first.location &&
        response.body === first.body
    )
  );
  assert.equal((await send('Different text')).status, 422);
  const comment = commentSchema.parse(JSON.parse(first.body));
  const saved = await database.orm
    .select()
    .from(comments)
    .where(eq(comments.bearId, bearId));
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.id, comment.id);

  const queued = await database.orm
    .select()
    .from(jobs)
    .where(sql`${jobs.payload}->>'commentId' = ${comment.id}`);
  assert.equal(queued.length, 1);
  const job = queued[0];
  assert.ok(job);
  await database.orm
    .update(jobs)
    .set({ status: 'running', attempts: 1, lockedAt: new Date() })
    .where(eq(jobs.id, job.id));
  const claim = { ...job, attempts: 1 };
  await processJob(database.orm, claim);
  const [moderated] = await database.orm
    .select()
    .from(comments)
    .where(eq(comments.id, comment.id));
  assert.ok(moderated?.hiddenAt);
  await processJob(database.orm, claim);
  const [after] = await database.orm
    .select()
    .from(comments)
    .where(eq(comments.id, comment.id));
  const [finished] = await database.orm
    .select()
    .from(jobs)
    .where(eq(jobs.id, job.id));
  assert.deepEqual(after, moderated);
  assert.equal(finished?.status, 'done');
  assert.equal(finished?.attempts, 1);
  console.log(
    '20 identical 201 responses, one comment, one job, 422 on conflict, and no effect on job replay.'
  );
} finally {
  try {
    await database.orm
      .delete(jobs)
      .where(
        sql`${jobs.payload}->>'commentId' IN (SELECT id::text FROM comments WHERE bear_id = ${bearId})`
      );
    await database.orm.delete(bears).where(eq(bears.id, bearId));
    await database.orm.delete(users).where(eq(users.id, id));
  } finally {
    await app.close();
  }
}
