import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { BearRepository } from '../bears/bear.js';
import { bearParamsSchema } from '../bears/bear.js';
import { NotFoundError, problemDetailsSchema } from '../errors.js';
import {
  commentParamsSchema,
  commentSchema,
  commentsSchema,
  createCommentSchema,
  type CommentRepository,
} from './comment.js';

async function bearExists(bears: BearRepository, id: string): Promise<boolean> {
  return (await bears.getBear(id)) !== undefined;
}

export function registerCommentRoutes(
  app: FastifyInstance,
  bears: BearRepository,
  comments: CommentRepository
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/bears/:id/comments',
    {
      schema: {
        tags: ['comments'],
        summary: "List a bear's comments",
        params: bearParamsSchema,
        response: {
          200: commentsSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
          502: problemDetailsSchema,
          504: problemDetailsSchema,
        },
      },
    },
    async (request) => {
      if (!(await bearExists(bears, request.params.id))) {
        throw new NotFoundError('Bear not found.');
      }
      return [...(await comments.list(request.params.id))];
    }
  );

  typedApp.post(
    '/api/bears/:id/comments',
    {
      schema: {
        tags: ['comments'],
        summary: 'Create a comment',
        params: bearParamsSchema,
        body: createCommentSchema,
        response: {
          201: commentSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
          502: problemDetailsSchema,
          504: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      if (!(await bearExists(bears, request.params.id))) {
        throw new NotFoundError('Bear not found.');
      }
      const comment = await comments.create(request.params.id, request.body);
      return await reply
        .code(201)
        .header('location', '/api/comments/' + comment.id)
        .send(comment);
    }
  );

  typedApp.delete(
    '/api/comments/:commentId',
    {
      schema: {
        tags: ['comments'],
        summary: 'Delete a comment',
        params: commentParamsSchema,
        response: {
          204: z.undefined(),
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      if (!(await comments.delete(request.params.commentId))) {
        throw new NotFoundError('Comment not found.');
      }
      return await reply.code(204).send();
    }
  );
}
