import { asc, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '../database.js';
import { comments } from '../db/schema.js';
import type { Comment, CommentRepository, NewComment } from './comment.js';

function toComment(row: typeof comments.$inferSelect): Comment {
  return {
    id: row.id,
    bearId: row.bearId,
    author: row.author,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

export class DrizzleCommentRepository implements CommentRepository {
  public constructor(private readonly database: AppDatabase) {}

  public async list(bearId: string): Promise<readonly Comment[]> {
    const rows = await this.database
      .select()
      .from(comments)
      .where(eq(comments.bearId, bearId))
      .orderBy(asc(comments.createdAt));
    return rows.map(toComment);
  }

  public async listForBears(
    bearIds: readonly string[]
  ): Promise<readonly Comment[]> {
    if (bearIds.length === 0) return [];
    const rows = await this.database
      .select()
      .from(comments)
      .where(inArray(comments.bearId, [...bearIds]))
      .orderBy(asc(comments.createdAt));
    return rows.map(toComment);
  }

  public async create(bearId: string, input: NewComment): Promise<Comment> {
    const [row] = await this.database
      .insert(comments)
      .values({ bearId, author: input.author, text: input.text })
      .returning();
    if (row === undefined) {
      throw new Error('The database did not return the created comment.');
    }
    return toComment(row);
  }

  public async delete(id: string): Promise<boolean> {
    const deleted = await this.database
      .delete(comments)
      .where(eq(comments.id, id))
      .returning({ id: comments.id });
    return deleted.length !== 0;
  }
}
