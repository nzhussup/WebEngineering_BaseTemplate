import type { FastifyInstance, FastifyReply } from 'fastify';
import type { BearSource } from './bear.js';
import { UpstreamError } from './wikipedia.js';

function handleUpstreamError(
  reply: FastifyReply,
  error: unknown
): FastifyReply {
  if (error instanceof UpstreamError) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  throw error;
}

export function registerBearRoutes(
  app: FastifyInstance,
  source: BearSource
): void {
  app.get('/api/bears', async (_request, reply) => {
    try {
      return await source.getBears();
    } catch (error) {
      return await handleUpstreamError(reply, error);
    }
  });

  app.get<{ Params: { id: string } }>(
    '/api/bears/:id',
    async (request, reply) => {
      try {
        const bear = await source.getBear(request.params.id);
        if (bear === undefined) {
          return await reply.code(404).send({ error: 'Bear not found.' });
        }
        return bear;
      } catch (error) {
        return await handleUpstreamError(reply, error);
      }
    }
  );
}
