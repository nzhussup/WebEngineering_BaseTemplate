import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '../database.js';
import { comments, jobs } from '../db/schema.js';
import type {
  Comment,
  CommentCursor,
  CommentPage,
  CommentRepository,
  NewComment,
} from './comment.js';
import type { CommentReportState } from './report.js';

function toComment(row: typeof comments.$inferSelect): Comment {
  return {
    id: row.id,
    bearId: row.bearId,
    author: row.author,
    authorId: row.authorId,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

export class DrizzleCommentRepository implements CommentRepository {
  public constructor(private readonly database: AppDatabase) {}

  public async list(
    bearId: string,
    limit: number,
    cursor?: CommentCursor
  ): Promise<CommentPage> {
    const cursorDate =
      cursor === undefined ? undefined : new Date(cursor.createdAt);
    const rows = await this.database
      .select()
      .from(comments)
      .where(
        cursor === undefined || cursorDate === undefined
          ? and(eq(comments.bearId, bearId), isNull(comments.hiddenAt))
          : and(
              eq(comments.bearId, bearId),
              isNull(comments.hiddenAt),
              sql`(${comments.createdAt}, ${comments.id}) < (${cursorDate}, ${cursor.id})`
            )
      )
      .orderBy(desc(comments.createdAt), desc(comments.id))
      .limit(limit + 1);
    const hasNextPage = rows.length > limit;
    const selected = rows.slice(0, limit).map(toComment);
    const last = selected.at(-1);
    return {
      comments: selected,
      nextCursor:
        hasNextPage && last !== undefined
          ? { createdAt: last.createdAt, id: last.id }
          : null,
    };
  }

  public async listForBears(
    bearIds: readonly string[]
  ): Promise<readonly Comment[]> {
    if (bearIds.length === 0) return [];
    const rows = await this.database
      .select()
      .from(comments)
      .where(
        and(inArray(comments.bearId, [...bearIds]), isNull(comments.hiddenAt))
      )
      .orderBy(asc(comments.createdAt));
    return rows.map(toComment);
  }

  public async findTarget(
    id: string
  ): Promise<Pick<Comment, 'authorId' | 'bearId'> | undefined> {
    const [row] = await this.database
      .select({ authorId: comments.authorId, bearId: comments.bearId })
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);
    return row;
  }

  public async create(
    bearId: string,
    input: NewComment,
    authorId?: string
  ): Promise<Comment> {
    return await this.database.transaction(async (transaction) => {
      const [row] = await transaction
        .insert(comments)
        .values({ bearId, author: input.author, text: input.text, authorId })
        .returning();
      if (row === undefined) {
        throw new Error('The database did not return the created comment.');
      }
      await transaction.insert(jobs).values({
        type: 'moderate-comment',
        payload: { commentId: row.id },
      });
      return toComment(row);
    });
  }

  public async delete(id: string): Promise<boolean> {
    const deleted = await this.database
      .delete(comments)
      .where(eq(comments.id, id))
      .returning({ id: comments.id });
    return deleted.length !== 0;
  }

  public async getReportState(
    id: string
  ): Promise<CommentReportState | undefined> {
    const [state] = await this.database
      .select({
        id: comments.id,
        reportCount: comments.reportCount,
        hiddenAt: comments.hiddenAt,
      })
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);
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
