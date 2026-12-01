import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CommentEvents } from './events.js';
import { unauthorized, type ResolveSession } from '../auth/routes.js';
import type { BearRepository } from '../bears/bear.js';
import { bearParamsSchema } from '../bears/bear.js';
import {
  HttpError,
  NotFoundError,
  problemDetailsSchema,
  ValidationError,
} from '../errors.js';
import {
  commentListQuerySchema,
  commentPageSchema,
  commentParamsSchema,
  commentSchema,
  createCommentSchema,
  decodeCommentCursor,
  encodeCommentCursor,
  type CommentRepository,
} from './comment.js';
import {
  commentReportResultSchema,
  type CommentReportService,
} from './report.js';

async function bearExists(bears: BearRepository, id: string): Promise<boolean> {
  return (await bears.getBear(id)) !== undefined;
}

export function registerCommentRoutes(
  app: FastifyInstance,
  bears: BearRepository,
  comments: CommentRepository,
  reports: CommentReportService,
  resolveSession: ResolveSession
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const events = new CommentEvents();
  app.addHook('preClose', (done) => {
    events.close();
    done();
  });

  typedApp.get(
    '/api/bears/:id/comments/stream',
    {
      exposeHeadRoute: false,
      schema: {
        tags: ['comments'],
        summary: 'Stream comment changes',
        params: bearParamsSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      if (!(await bearExists(bears, id)))
        throw new NotFoundError('Bear not found.');
      const lastId = request.headers['last-event-id'];
      return await reply
        .type('text/event-stream; charset=utf-8')
        .header('X-Accel-Buffering', 'no')
        .send(
          events.subscribe(id, typeof lastId === 'string' ? lastId : undefined)
        );
    }
  );

  typedApp.get(
    '/api/bears/:id/comments',
    {
      schema: {
        tags: ['comments'],
        summary: "List a bear's comments",
        params: bearParamsSchema,
        querystring: commentListQuerySchema,
        response: {
          200: commentPageSchema,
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
      const cursor =
        request.query.cursor === undefined
          ? undefined
          : decodeCommentCursor(request.query.cursor);
      if (request.query.cursor !== undefined && cursor === undefined) {
        throw new ValidationError('The comment cursor is invalid.', [
          { path: 'cursor', message: 'Use a cursor returned by this API.' },
        ]);
      }
      const page = await comments.list(
        request.params.id,
        request.query.limit,
        cursor
      );
      return {
        comments: [...page.comments],
        nextCursor:
          page.nextCursor === null
            ? null
            : encodeCommentCursor(page.nextCursor),
      };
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
          401: problemDetailsSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
          502: problemDetailsSchema,
          504: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const user = await resolveSession(request.headers.cookie);
      if (user === undefined) throw unauthorized();
      if (!(await bearExists(bears, request.params.id))) {
        throw new NotFoundError('Bear not found.');
      }
      const comment = await comments.create(
        request.params.id,
        request.body,
        user.id
      );
      events.publish(comment.bearId, 'comment.created', comment.id);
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
          401: problemDetailsSchema,
          403: problemDetailsSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const user = await resolveSession(request.headers.cookie);
      if (user === undefined) throw unauthorized();
      const target = await comments.findTarget(request.params.commentId);
      if (target === undefined) throw new NotFoundError('Comment not found.');
      if (user.role !== 'moderator' && target.authorId !== user.id) {
        throw new HttpError(
          'You cannot delete this comment.',
          403,
          'urn:problem:forbidden',
          'Forbidden'
        );
      }
      if (!(await comments.delete(request.params.commentId))) {
        throw new NotFoundError('Comment not found.');
      }
      events.publish(
        target.bearId,
        'comment.deleted',
        request.params.commentId
      );
      return await reply.code(204).send();
    }
  );

  typedApp.post(
    '/api/comments/:commentId/report',
    {
      schema: {
        tags: ['comments'],
        summary: 'Report a comment',
        params: commentParamsSchema,
        response: {
          200: commentReportResultSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
        },
      },
    },
    async (request) => {
      const result = await reports.report(request.params.commentId);
      if (result === undefined) {
        throw new NotFoundError('Comment not found.');
      }
      if (result.reportCount === 3 && result.hidden) {
        const target = await comments.findTarget(request.params.commentId);
        if (target !== undefined) {
          events.publish(
            target.bearId,
            'comment.deleted',
            request.params.commentId
          );
        }
      }
      return result;
    }
  );
}
