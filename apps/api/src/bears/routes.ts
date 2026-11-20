import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { NotFoundError, problemDetailsSchema } from '../errors.js';
import {
  bearParamsSchema,
  bearListQuerySchema,
  bearSchema,
  bearsSchema,
  type BearRepository,
} from './bear.js';

export function registerBearRoutes(
  app: FastifyInstance,
  bears: BearRepository
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/bears',
    {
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
