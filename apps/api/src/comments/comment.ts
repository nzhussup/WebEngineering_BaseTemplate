import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { CommentReportRepository, CommentReportState } from './report.js';

export const createCommentSchema = z
  .object({
    author: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(1000),
  })
  .strict();

export const commentSchema = createCommentSchema.extend({
  authorId: z.uuid().nullable(),
  id: z.string().uuid(),
  bearId: z.string().min(1),
  createdAt: z.string().datetime(),
});
export const commentsSchema = z.array(commentSchema);
export const commentParamsSchema = z.strictObject({
  commentId: z.uuid(),
});
export const commentListQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(256).optional(),
});
export const commentPageSchema = z.object({
  comments: commentsSchema,
  nextCursor: z.string().nullable(),
});

export type Comment = z.infer<typeof commentSchema>;
export type NewComment = z.infer<typeof createCommentSchema>;
export interface CommentCursor {
  readonly createdAt: string;
  readonly id: string;
}
export interface CommentPage {
  readonly comments: readonly Comment[];
  readonly nextCursor: CommentCursor | null;
}

const cursorSchema = z.object({
  createdAt: z.iso.datetime(),
  id: z.uuid(),
});

export function encodeCommentCursor(cursor: CommentCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCommentCursor(value: string): CommentCursor | undefined {
  try {
    return cursorSchema.parse(
      JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    );
  } catch {
    return undefined;
  }
}

export interface CommentRepository extends CommentReportRepository {
  list: (
    bearId: string,
    limit: number,
    cursor?: CommentCursor
  ) => Promise<CommentPage>;
  listForBears: (bearIds: readonly string[]) => Promise<readonly Comment[]>;
  create: (
    bearId: string,
    input: NewComment,
    authorId?: string
  ) => Promise<Comment>;
  createIdempotent: (
    bearId: string,
    input: NewComment,
    authorId: string,
    key: string
  ) => Promise<IdempotentComment>;
  findTarget: (
    id: string
  ) => Promise<Pick<Comment, 'authorId' | 'bearId'> | undefined>;
  delete: (id: string) => Promise<boolean>;
}

export type IdempotentComment =
  | { readonly comment: Comment; readonly replayed: boolean }
  | { readonly conflict: true };

export function commentFingerprint(bearId: string, input: NewComment): string {
  return createHash('sha256')
    .update(JSON.stringify([bearId, input.author, input.text]))
    .digest('hex');
}

export class InMemoryCommentRepository implements CommentRepository {
  private readonly comments = new Map<string, Comment>();
  private readonly reportStates = new Map<string, CommentReportState>();
  private readonly requests = new Map<
    string,
    { fingerprint: string; comment: Promise<Comment> }
  >();

  public async createIdempotent(
    bearId: string,
    input: NewComment,
    authorId: string,
    key: string
  ): Promise<IdempotentComment> {
    const scope = JSON.stringify([authorId, key]);
    const fingerprint = commentFingerprint(bearId, input);
    const existing = this.requests.get(scope);
    if (existing !== undefined) {
      if (existing.fingerprint !== fingerprint) return { conflict: true };
      return { comment: await existing.comment, replayed: true };
    }
    const comment = this.create(bearId, input, authorId);
    this.requests.set(scope, { fingerprint, comment });
    try {
      return { comment: await comment, replayed: false };
    } catch (error) {
      this.requests.delete(scope);
      throw error;
    }
  }

  public async list(
    bearId: string,
    limit: number,
    cursor?: CommentCursor
  ): Promise<CommentPage> {
    const ordered = [...this.comments.values()]
      .filter(
        (comment) =>
          comment.bearId === bearId &&
          this.reportStates.get(comment.id)?.hiddenAt === null
      )
      .sort((left, right) =>
        right.createdAt === left.createdAt
          ? right.id.localeCompare(left.id)
          : right.createdAt.localeCompare(left.createdAt)
      )
      .filter(
        (comment) =>
          cursor === undefined ||
          comment.createdAt < cursor.createdAt ||
          (comment.createdAt === cursor.createdAt && comment.id < cursor.id)
      );
    const page = ordered.slice(0, limit + 1);
    const hasNextPage = page.length > limit;
    const selected = page.slice(0, limit);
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
    const selectedBearIds = new Set(bearIds);
    return [...this.comments.values()].filter(
      (comment) =>
        selectedBearIds.has(comment.bearId) &&
        this.reportStates.get(comment.id)?.hiddenAt === null
    );
  }

  public async findTarget(
    id: string
  ): Promise<Pick<Comment, 'authorId' | 'bearId'> | undefined> {
    return this.comments.get(id);
  }

  public async create(
    bearId: string,
    input: NewComment,
    authorId?: string
  ): Promise<Comment> {
    const comment = commentSchema.parse({
      id: randomUUID(),
      bearId,
      author: input.author,
      authorId: authorId ?? null,
      text: input.text,
      createdAt: new Date().toISOString(),
    });
    this.comments.set(comment.id, comment);
    this.reportStates.set(comment.id, {
      id: comment.id,
      reportCount: 0,
      hiddenAt: null,
    });
    return comment;
  }

  public async delete(id: string): Promise<boolean> {
    this.reportStates.delete(id);
    return this.comments.delete(id);
  }

  public async getReportState(
    id: string
  ): Promise<CommentReportState | undefined> {
    return this.reportStates.get(id);
  }

  public async updateReportState(
    id: string,
    reportCount: number,
    hiddenAt: Date | null
  ): Promise<void> {
    if (!this.reportStates.has(id)) return;
    this.reportStates.set(id, { id, reportCount, hiddenAt });
  }
}
