import type { FastifyInstance, FastifyReply } from 'fastify';
import type { BearSource } from '../bears/bear.js';
import { UpstreamError } from '../bears/wikipedia.js';
import { createCommentSchema, type CommentStore } from './comment.js';

function sendUpstreamError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof UpstreamError) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  throw error;
}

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
    async (request, reply) => {
      try {
        if (!(await bearExists(bearSource, request.params.id))) {
          return await reply.code(404).send({ error: 'Bear not found.' });
        }
        return comments.list(request.params.id);
      } catch (error) {
        return await sendUpstreamError(reply, error);
      }
    }
  );

  app.post<{ Params: { id: string }; Body: unknown }>(
    '/api/bears/:id/comments',
    async (request, reply) => {
      const parsed = createCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        return await reply.code(400).send({
          error: 'Invalid comment.',
          errors: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        });
      }

      try {
        if (!(await bearExists(bearSource, request.params.id))) {
          return await reply.code(404).send({ error: 'Bear not found.' });
        }
        const comment = comments.create(request.params.id, parsed.data);
        return await reply
          .code(201)
          .header('location', '/api/comments/' + comment.id)
          .send(comment);
      } catch (error) {
        return await sendUpstreamError(reply, error);
      }
    }
  );

  app.delete<{ Params: { commentId: string } }>(
    '/api/comments/:commentId',
    async (request, reply) => {
      if (!comments.delete(request.params.commentId)) {
        return await reply.code(404).send({ error: 'Comment not found.' });
      }
      return await reply.code(204).send();
    }
  );
}
