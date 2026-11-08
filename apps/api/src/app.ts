import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { BearSource } from './bears/bear.js';
import { registerBearRoutes } from './bears/routes.js';
import { createWikipediaBearSource } from './bears/wikipedia.js';

const apiVersion = '1.0.0';

export function buildApp(
  options: { bearSource?: BearSource } = {}
): FastifyInstance {
  const app = Fastify({ logger: true });
  const bearSource = options.bearSource ?? createWikipediaBearSource();

  app.get(
    '/health',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            required: ['status', 'version', 'uptime'],
            properties: {
              status: { type: 'string' },
              version: { type: 'string' },
              uptime: { type: 'number' },
            },
          },
        },
      },
    },
    async () => ({
      status: 'ok',
      version: apiVersion,
      uptime: process.uptime(),
    })
  );

  registerBearRoutes(app, bearSource);

  return app;
}
