import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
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
import type { BearRepository } from './bears/bear.js';
import { DrizzleBearRepository } from './bears/database.js';
import { CachedBearRepository } from './bears/cache.js';
import { registerBearRoutes } from './bears/routes.js';
import {
  createSessionResolver,
  registerAuthRoutes,
  type ResolveSession,
} from './auth/routes.js';
import type { CommentRepository } from './comments/comment.js';
import { DrizzleCommentRepository } from './comments/database.js';
import {
  createDrizzleTransactionManager,
  DrizzleCommentReportRepository,
} from './comments/report-database.js';
import {
  createInMemoryTransactionManager,
  NaiveCommentReportService,
  TransactionalCommentReportService,
  type CommentReportService,
} from './comments/report.js';
import { registerCommentRoutes } from './comments/routes.js';
import type { Database } from './database.js';
import {
  HttpError,
  problemDetailsSchema,
  registerErrorHandling,
  ServiceUnavailableError,
} from './errors.js';

const apiVersion = '1.0.0';
const healthSchema = z.object({
  status: z.literal('ok'),
  version: z.string(),
  uptime: z.number().nonnegative(),
});
const readinessSchema = z.object({ status: z.literal('ready') });
const developmentCorsOrigins = [
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

export function buildApp(
  options: {
    bearRepository?: BearRepository;
    commentRepository?: CommentRepository;
    enableErrorTestRoute?: boolean;
    corsAllowedOrigins?: readonly string[];
    database?: Database;
    logger?: boolean;
    cacheBears?: boolean;
    secureSessionCookie?: boolean;
    resolveSession?: ResolveSession;
    reportImplementation?: 'naive' | 'safe';
    reportService?: CommentReportService;
  } = {}
): FastifyInstance {
  const app = Fastify({
    bodyLimit: 16 * 1024,
    logger: options.logger ?? true,
    requestIdHeader: 'x-request-id',
  });
  const bearRepository =
    options.bearRepository ??
    (options.database === undefined
      ? undefined
      : new DrizzleBearRepository(options.database.orm));
  const commentRepository =
    options.commentRepository ??
    (options.database === undefined
      ? undefined
      : new DrizzleCommentRepository(options.database.orm));
  if (bearRepository === undefined || commentRepository === undefined) {
    throw new Error('A database or both repositories are required.');
  }
  const cachedBears =
    options.cacheBears === false
      ? undefined
      : new CachedBearRepository(bearRepository);
  const listen = options.database?.listenForBearChanges;
  if (cachedBears !== undefined && listen !== undefined) {
    app.addHook('onReady', async () => {
      try {
        await listen(
          () => {
            cachedBears.invalidate();
          },
          (error) => {
            app.log.warn(
              { err: error },
              'Bear cache notifications disconnected'
            );
          }
        );
      } catch (error) {
        app.log.warn({ err: error }, 'Bear cache notifications unavailable');
      }
    });
  }
  const reportService =
    options.reportService ??
    (options.reportImplementation === 'naive'
      ? new NaiveCommentReportService(
          options.database === undefined
            ? commentRepository
            : new DrizzleCommentReportRepository(options.database.orm)
        )
      : new TransactionalCommentReportService(
          options.database === undefined
            ? createInMemoryTransactionManager(commentRepository)
            : createDrizzleTransactionManager(options.database.orm)
        ));
  const corsAllowedOrigins =
    options.corsAllowedOrigins ?? developmentCorsOrigins;

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  void app.register(helmet);
  void app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () =>
      new HttpError(
        'Try again after the retry interval.',
        429,
        'urn:problem:rate-limit',
        'Too many requests'
      ),
  });

  void app.register(cors, {
    origin: [...corsAllowedOrigins],
    methods: ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'],
    strictPreflight: true,
    allowedHeaders: [
      'content-type',
      'x-request-id',
      'if-none-match',
      'last-event-id',
      'idempotency-key',
    ],
    exposedHeaders: ['location', 'x-request-id', 'retry-after', 'etag'],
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
    void reply.header('Cache-Control', 'private, no-store');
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

    app.withTypeProvider<ZodTypeProvider>().get(
      '/health/ready',
      {
        schema: {
          tags: ['system'],
          summary: 'Check API readiness',
          response: {
            200: readinessSchema,
            503: problemDetailsSchema,
          },
        },
      },
      async (request) => {
        if (options.database === undefined) {
          throw new ServiceUnavailableError('The database is not ready.');
        }
        try {
          await options.database.ping();
        } catch (error) {
          request.log.error({ err: error }, 'Database readiness check failed');
          throw new ServiceUnavailableError('The database is not ready.');
        }
        return { status: 'ready' as const };
      }
    );

    app.get('/metrics', async () => ({
      bearListCache: cachedBears?.metrics() ?? null,
    }));
    registerBearRoutes(app, cachedBears ?? bearRepository);
    if (options.database !== undefined) {
      registerAuthRoutes(
        app,
        options.database.orm,
        options.secureSessionCookie ?? false
      );
    }
    registerCommentRoutes(
      app,
      bearRepository,
      commentRepository,
      reportService,
      options.resolveSession ??
        (options.database === undefined
          ? async () => undefined
          : createSessionResolver(options.database.orm))
    );
    const enableErrorTestRoute = options.enableErrorTestRoute ?? false;
    if (enableErrorTestRoute) {
      app.get('/api/testing/unexpected-error', async () => {
        throw new Error('Intentional error-handler test.');
      });
    }
    registerErrorHandling(app);
  });

  if (options.database !== undefined) {
    app.addHook('onClose', async () => {
      await options.database?.close();
    });
  }

  return app;
}
