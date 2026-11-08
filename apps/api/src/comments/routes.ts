import type { FastifyInstance } from 'fastify';
import type { BearSource } from '../bears/bear.js';
import { NotFoundError, ValidationError } from '../errors.js';
import { createCommentSchema, type CommentStore } from './comment.js';

async function bearExists(source: BearSource, id: string): Promise<boolean> {
  return (await source.getBear(id)) !== undefined;
}

export function registerCommentRoutes(
  app: FastifyInstance,
  bearSource: BearSource,
  comments: CommentStore
): void {
  app.get<{ Params: { id: string } }>(
    '/api/bears/:id/comments',
    async (request) => {
      if (!(await bearExists(bearSource, request.params.id))) {
        throw new NotFoundError('Bear not found.');
      }
      return comments.list(request.params.id);
    }
  );

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/bears/:id/comments',
    async (request, reply) => {
      const parsed = createCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new ValidationError(
          'The comment contains invalid values.',
          parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          }))
        );
      }

      if (!(await bearExists(bearSource, request.params.id))) {
        throw new NotFoundError('Bear not found.');
      }
      const comment = comments.create(request.params.id, parsed.data);
      return await reply
        .code(201)
        .header('location', '/api/comments/' + comment.id)
        .send(comment);
    }
  );

  app.delete<{ Params: { commentId: string } }>(
    '/api/comments/:commentId',
    async (request, reply) => {
      if (!comments.delete(request.params.commentId)) {
        throw new NotFoundError('Comment not found.');
      }
      return await reply.code(204).send();
    }
  );
}
