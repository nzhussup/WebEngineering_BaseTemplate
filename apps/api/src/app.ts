import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { BearSource } from './bears/bear.js';
import { registerBearRoutes } from './bears/routes.js';
import { createWikipediaBearSource } from './bears/wikipedia.js';
import { InMemoryCommentStore, type CommentStore } from './comments/comment.js';
import { registerCommentRoutes } from './comments/routes.js';
import { registerErrorHandling } from './errors.js';

const apiVersion = '1.0.0';
const healthSchema = z.object({
  status: z.literal('ok'),
  version: z.string(),
  uptime: z.number().nonnegative(),
});

function defaultCorsOrigins(): string[] {
  const configured = process.env.CORS_ALLOWED_ORIGINS;
  if (configured !== undefined) {
    return configured
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== '');
  }
  return [
    'http://localhost:4173',
    'http://127.0.0.1:4173',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
}

export function buildApp(
  options: {
    bearSource?: BearSource;
    commentStore?: CommentStore;
    enableErrorTestRoute?: boolean;
    corsAllowedOrigins?: readonly string[];
  } = {}
): FastifyInstance {
  const app = Fastify({
    logger: true,
    requestIdHeader: 'x-request-id',
  });
  const bearSource = options.bearSource ?? createWikipediaBearSource();
  const commentStore = options.commentStore ?? new InMemoryCommentStore();
  const corsAllowedOrigins = options.corsAllowedOrigins ?? defaultCorsOrigins();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  void app.register(cors, {
    origin: [...corsAllowedOrigins],
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-request-id'],
    exposedHeaders: ['location', 'x-request-id'],
    credentials: true,
  });
  void app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Wildlife BFF API',
        description: 'Bear and comment API for the wildlife frontend.',
        version: apiVersion,
      },
    },
    transform: jsonSchemaTransform,
  });
  void app.register(swaggerUi, {
    routePrefix: '/api/docs',
    staticCSP: true,
  });

  app.addHook('onRequest', (request, reply, done) => {
    void reply.header('x-request-id', request.id);
    done();
  });

  app.after(() => {
    app.withTypeProvider<ZodTypeProvider>().get(
      '/health',
      {
        schema: {
          tags: ['system'],
          summary: 'Check API liveness',
          response: {
            200: healthSchema,
          },
        },
      },
      async () => ({
        status: 'ok' as const,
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
  });

  return app;
}
