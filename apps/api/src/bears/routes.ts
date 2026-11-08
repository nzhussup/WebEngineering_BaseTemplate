import type { FastifyInstance } from 'fastify';
import { NotFoundError } from '../errors.js';
import type { BearSource } from './bear.js';

export function registerBearRoutes(
  app: FastifyInstance,
  source: BearSource
): void {
  app.get('/api/bears', async () => {
    return await source.getBears();
  });

  app.get<{ Params: { id: string } }>('/api/bears/:id', async (request) => {
    const bear = await source.getBear(request.params.id);
    if (bear === undefined) {
      throw new NotFoundError('Bear not found.');
    }
    return bear;
  });
}
