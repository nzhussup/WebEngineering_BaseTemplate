import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { NotFoundError, problemDetailsSchema } from '../errors.js';
import {
  bearParamsSchema,
  bearSchema,
  bearsSchema,
  type BearSource,
} from './bear.js';

export function registerBearRoutes(
  app: FastifyInstance,
  source: BearSource
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/bears',
    {
      schema: {
        tags: ['bears'],
        summary: 'List all bears',
        response: {
          200: bearsSchema,
          500: problemDetailsSchema,
          502: problemDetailsSchema,
          504: problemDetailsSchema,
        },
      },
    },
    async () => [...(await source.getBears())]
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
      const bear = await source.getBear(request.params.id);
      if (bear === undefined) {
        throw new NotFoundError('Bear not found.');
      }
      return bear;
    }
  );
}
