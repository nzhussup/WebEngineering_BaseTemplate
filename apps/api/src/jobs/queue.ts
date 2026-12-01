import { and, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../database.js';
import { comments, jobs } from '../db/schema.js';

const maxAttempts = 3;
const leaseSeconds = 30;
const claimedJob = z.object({
  id: z.uuid(),
  type: z.string(),
  payload: z.unknown(),
  attempts: z.number().int().positive(),
});
const moderationPayload = z.object({ commentId: z.uuid() });
type Job = z.infer<typeof claimedJob>;
const blockedWords = ['spam', 'scam'];

export async function claimJob(
  database: AppDatabase
): Promise<Job | undefined> {
  const result = await database.execute(sql`
    WITH candidate AS (
      SELECT id FROM jobs
      WHERE (status = 'pending' AND run_at <= now())
         OR (status = 'running' AND locked_at <= now() - make_interval(secs => ${leaseSeconds}))
      ORDER BY run_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE jobs AS job
    SET status = CASE WHEN attempts >= ${maxAttempts} THEN 'dead' ELSE 'running' END,
        attempts = CASE WHEN attempts >= ${maxAttempts} THEN attempts ELSE attempts + 1 END,
        locked_at = CASE WHEN attempts >= ${maxAttempts} THEN NULL ELSE now() END,
        last_error = CASE WHEN attempts >= ${maxAttempts} THEN 'Final attempt expired' ELSE last_error END
    FROM candidate WHERE job.id = candidate.id
    RETURNING job.id, job.type, job.payload, job.attempts, job.status
  `);
  const row = result.rows[0];
  return row === undefined || row.status === 'dead'
    ? undefined
    : claimedJob.parse(row);
}

function ownsLease(job: Job): ReturnType<typeof and> {
  return and(
    eq(jobs.id, job.id),
    eq(jobs.status, 'running'),
    eq(jobs.attempts, job.attempts)
  );
}

export async function processJob(
  database: AppDatabase,
  job: Job
): Promise<void> {
  try {
    await database.transaction(async (transaction) => {
      // The guarded update locks the job and commits together with its effects.
      const [owned] = await transaction
        .update(jobs)
        .set({ status: 'done', lockedAt: null, lastError: null })
        .where(ownsLease(job))
        .returning({ id: jobs.id });
      if (owned === undefined) return;
      if (job.type !== 'moderate-comment') throw new Error('Unknown job type');
      const { commentId } = moderationPayload.parse(job.payload);
      await transaction
        .update(comments)
        .set({ hiddenAt: sql`now()` })
        .where(
          and(
            eq(comments.id, commentId),
            isNull(comments.hiddenAt),
            or(
              ...blockedWords.map((word) =>
                ilike(comments.text, '%' + word + '%')
              )
            )
          )
        );
    });
  } catch (error) {
    const lastError =
      error instanceof z.ZodError
        ? 'Invalid moderation payload'
        : job.type !== 'moderate-comment'
          ? 'Unknown job type'
          : 'Moderation failed';
    await database
      .update(jobs)
      .set({
        status: job.attempts >= maxAttempts ? 'dead' : 'pending',
        lockedAt: null,
        runAt: sql`now() + make_interval(secs => ${2 ** (job.attempts - 1)})`,
        lastError,
      })
      .where(ownsLease(job));
  }
}
