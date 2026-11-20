import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { commentSchema } from '../comments/comment.js';
import { commentReportResultSchema } from '../comments/report.js';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { bears, comments } from './schema.js';

const config = loadConfig(process.env);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});

let commentId: string | undefined;
try {
  const [bear] = await database.orm
    .select({ id: bears.id })
    .from(bears)
    .orderBy(bears.id)
    .limit(1);
  if (bear === undefined) throw new Error('Seed the bears first.');

  const createResponse = await fetch(
    `${config.reportTestApiUrl}/api/bears/${bear.id}/comments`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        author: 'Concurrency test',
        text: 'Temporary report race comment',
      }),
    }
  );
  if (!createResponse.ok) {
    throw new Error(`Comment creation failed with ${createResponse.status}.`);
  }
  const comment = commentSchema.parse(await createResponse.json());
  commentId = comment.id;

  const results = await Promise.all(
    Array.from({ length: 50 }, async () => {
      const response = await fetch(
        `${config.reportTestApiUrl}/api/comments/${comment.id}/report`,
        { method: 'POST' }
      );
      if (!response.ok) {
        throw new Error(`Report request failed with ${response.status}.`);
      }
      return commentReportResultSchema.parse(await response.json());
    })
  );

  const [stored] = await database.orm
    .select({
      reportCount: comments.reportCount,
      hiddenAt: comments.hiddenAt,
    })
    .from(comments)
    .where(eq(comments.id, comment.id))
    .limit(1);
  const reportCount = z.number().int().parse(stored?.reportCount);
  console.log(`Sent ${results.length} concurrent reports.`);
  console.log(`Final stored report_count: ${reportCount}.`);
  console.log(`Comment hidden: ${stored?.hiddenAt !== null}.`);
} finally {
  if (commentId !== undefined) {
    await database.orm.delete(comments).where(eq(comments.id, commentId));
  }
  await database.close();
}
