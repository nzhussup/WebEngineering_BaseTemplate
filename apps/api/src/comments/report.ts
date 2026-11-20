import type { CommentRepository } from './comment.js';
import { z } from 'zod';

export const commentReportResultSchema = z.object({
  reportCount: z.number().int().nonnegative(),
  hidden: z.boolean(),
});

export interface CommentReportState {
  readonly id: string;
  readonly reportCount: number;
  readonly hiddenAt: Date | null;
}

export interface CommentReportResult {
  readonly reportCount: number;
  readonly hidden: boolean;
}

export interface CommentReportRepository {
  getReportState: (id: string) => Promise<CommentReportState | undefined>;
  updateReportState: (
    id: string,
    reportCount: number,
    hiddenAt: Date | null
  ) => Promise<void>;
}

export interface CommentTransactionManager {
  runInTransaction: <T>(
    work: (comments: CommentReportRepository) => Promise<T>
  ) => Promise<T>;
}

export interface CommentReportService {
  report: (id: string) => Promise<CommentReportResult | undefined>;
}

async function increment(
  comments: CommentReportRepository,
  id: string
): Promise<CommentReportResult | undefined> {
  const state = await comments.getReportState(id);
  if (state === undefined) return undefined;
  const reportCount = state.reportCount + 1;
  const hiddenAt = state.hiddenAt ?? (reportCount >= 3 ? new Date() : null);
  await comments.updateReportState(id, reportCount, hiddenAt);
  return { reportCount, hidden: hiddenAt !== null };
}

export class NaiveCommentReportService implements CommentReportService {
  public constructor(private readonly comments: CommentReportRepository) {}

  public async report(id: string): Promise<CommentReportResult | undefined> {
    return await increment(this.comments, id);
  }
}

export class TransactionalCommentReportService implements CommentReportService {
  public constructor(
    private readonly transactions: CommentTransactionManager
  ) {}

  public async report(id: string): Promise<CommentReportResult | undefined> {
    return await this.transactions.runInTransaction(
      async (comments) => await increment(comments, id)
    );
  }
}

export function createInMemoryTransactionManager(
  comments: CommentRepository
): CommentTransactionManager {
  let queue = Promise.resolve();
  return {
    async runInTransaction<T>(
      work: (repository: CommentReportRepository) => Promise<T>
    ): Promise<T> {
      const previous = queue;
      let release = (): void => {};
      queue = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await work(comments);
      } finally {
        release();
      }
    },
  };
}
