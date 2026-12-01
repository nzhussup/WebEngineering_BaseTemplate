import { createHash } from 'node:crypto';
import type { FastifyInstance, onSendHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { NotFoundError, problemDetailsSchema } from '../errors.js';
import {
  bearParamsSchema,
  bearListQuerySchema,
  bearSchema,
  bearsSchema,
  type BearRepository,
} from './bear.js';

const cacheBearResponse: onSendHookHandler = (
  request,
  reply,
  payload,
  done
) => {
  if (reply.statusCode !== 200 || typeof payload !== 'string') {
    done(null, payload);
    return;
  }
  const tag = '"' + createHash('sha256').update(payload).digest('hex') + '"';
  void reply.header('ETag', 'W/' + tag);
  void reply.header(
    'Cache-Control',
    'public, max-age=60, stale-while-revalidate=300'
  );

  const condition = request.headers['if-none-match']?.trim();
  const candidates = condition?.match(/"[^"]*"/g);
  if (condition === '*' || candidates?.includes(tag) === true) {
    void reply.code(304);
    done(null, null);
    return;
  }
  done(null, payload);
};

export function registerBearRoutes(
  app: FastifyInstance,
  bears: BearRepository
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/bears',
    {
      onSend: cacheBearResponse,
      schema: {
        tags: ['bears'],
        summary: 'List all bears',
        querystring: bearListQuerySchema,
        response: {
          200: bearsSchema,
          500: problemDetailsSchema,
          502: problemDetailsSchema,
          504: problemDetailsSchema,
        },
      },
    },
    async (request) => [...(await bears.getBears(request.query.q))]
  );

  typedApp.get(
    '/api/bears/:id',
    {
      onSend: cacheBearResponse,
      schema: {
        tags: ['bears'],
        summary: 'Get one bear',
        params: bearParamsSchema,
        response: {
          200: bearSchema,
          400: problemDetailsSchema,
          404: problemDetailsSchema,
          500: problemDetailsSchema,
          502: problemDetailsSchema,
          504: problemDetailsSchema,
        },
      },
    },
    async (request) => {
      const bear = await bears.getBear(request.params.id);
      if (bear === undefined) {
        throw new NotFoundError('Bear not found.');
      }
      return bear;
    }
  );
}
