import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { BearSource } from './bears/bear.js';
import { registerBearRoutes } from './bears/routes.js';
import { createWikipediaBearSource } from './bears/wikipedia.js';
import { InMemoryCommentStore, type CommentStore } from './comments/comment.js';
import { registerCommentRoutes } from './comments/routes.js';
import { registerErrorHandling } from './errors.js';

const apiVersion = '1.0.0';

export function buildApp(
  options: {
    bearSource?: BearSource;
    commentStore?: CommentStore;
    enableErrorTestRoute?: boolean;
  } = {}
): FastifyInstance {
  const app = Fastify({
    logger: true,
    requestIdHeader: 'x-request-id',
  });
  const bearSource = options.bearSource ?? createWikipediaBearSource();
  const commentStore = options.commentStore ?? new InMemoryCommentStore();

  app.addHook('onRequest', (request, reply, done) => {
    void reply.header('x-request-id', request.id);
    done();
  });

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
  registerCommentRoutes(app, bearSource, commentStore);
  const enableErrorTestRoute =
    options.enableErrorTestRoute ??
    process.env.ENABLE_ERROR_TEST_ROUTE === 'true';
  if (enableErrorTestRoute) {
    app.get('/api/testing/unexpected-error', async () => {
      throw new Error('Intentional error-handler test.');
    });
  }
  registerErrorHandling(app);

  return app;
}
