import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../database.js';
import { comments } from '../db/schema.js';
import type {
  CommentReportRepository,
  CommentReportState,
  CommentTransactionManager,
} from './report.js';

type ReportDatabase = Pick<AppDatabase, 'select' | 'update'>;

export class DrizzleCommentReportRepository implements CommentReportRepository {
  public constructor(
    private readonly database: ReportDatabase,
    private readonly lockReads = false
  ) {}

  public async getReportState(
    id: string
  ): Promise<CommentReportState | undefined> {
    const query = this.database
      .select({
        id: comments.id,
        reportCount: comments.reportCount,
        hiddenAt: comments.hiddenAt,
      })
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);
    const [state] = this.lockReads ? await query.for('update') : await query;
    return state;
  }

  public async updateReportState(
    id: string,
    reportCount: number,
    hiddenAt: Date | null
  ): Promise<void> {
    await this.database
      .update(comments)
      .set({ reportCount, hiddenAt })
      .where(eq(comments.id, id));
  }
}

export function createDrizzleTransactionManager(
  database: AppDatabase
): CommentTransactionManager {
  return {
    async runInTransaction<T>(
      work: (comments: CommentReportRepository) => Promise<T>
    ): Promise<T> {
      return await database.transaction(
        async (transaction) =>
          await work(new DrizzleCommentReportRepository(transaction, true))
      );
    },
  };
}
