import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export const createCommentSchema = z
  .object({
    author: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(1000),
  })
  .strict();

export const commentSchema = createCommentSchema.extend({
  id: z.string().uuid(),
  bearId: z.string().min(1),
  createdAt: z.string().datetime(),
});
export const commentsSchema = z.array(commentSchema);
export const commentParamsSchema = z.object({
  commentId: z.string().uuid(),
});

export type Comment = z.infer<typeof commentSchema>;
export type NewComment = z.infer<typeof createCommentSchema>;

export interface CommentRepository {
  list: (bearId: string) => Promise<readonly Comment[]>;
  listForBears: (bearIds: readonly string[]) => Promise<readonly Comment[]>;
  create: (bearId: string, input: NewComment) => Promise<Comment>;
  delete: (id: string) => Promise<boolean>;
}

export class InMemoryCommentRepository implements CommentRepository {
  private readonly comments = new Map<string, Comment>();

  public async list(bearId: string): Promise<readonly Comment[]> {
    return [...this.comments.values()].filter(
      (comment) => comment.bearId === bearId
    );
  }

  public async listForBears(
    bearIds: readonly string[]
  ): Promise<readonly Comment[]> {
    const selectedBearIds = new Set(bearIds);
    return [...this.comments.values()].filter((comment) =>
      selectedBearIds.has(comment.bearId)
    );
  }

  public async create(bearId: string, input: NewComment): Promise<Comment> {
    const comment = commentSchema.parse({
      id: randomUUID(),
      bearId,
      author: input.author,
      text: input.text,
      createdAt: new Date().toISOString(),
    });
    this.comments.set(comment.id, comment);
    return comment;
  }

  public async delete(id: string): Promise<boolean> {
    return this.comments.delete(id);
  }
}
