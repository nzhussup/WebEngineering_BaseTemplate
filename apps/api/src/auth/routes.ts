import { createHash, randomBytes } from 'node:crypto';
import { argon2id, hash, verify } from 'argon2';
import { and, eq, gt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppDatabase } from '../database.js';
import { sessions, users } from '../db/schema.js';
import { HttpError, problemDetailsSchema } from '../errors.js';

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  role: z.string(),
});
const sessionAge = 60 * 60 * 24;
const authRateLimit = { max: 5, timeWindow: '1 minute' };

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function sessionToken(cookie: string | undefined): string | undefined {
  return cookie?.match(/(?:^|;\s*)wildlife_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

export function unauthorized(): HttpError {
  return new HttpError(
    'Valid credentials are required.',
    401,
    'urn:problem:unauthorized',
    'Unauthorized'
  );
}

export type SessionUser = z.infer<typeof publicUserSchema>;
export type ResolveSession = (
  cookie: string | undefined
) => Promise<SessionUser | undefined>;

export function createSessionResolver(database: AppDatabase): ResolveSession {
  return async (cookie) => {
    const token = sessionToken(cookie);
    if (token === undefined) return undefined;
    const [user] = await database
      .select({ id: users.id, email: users.email, role: users.role })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash(token)),
          gt(sessions.expiresAt, new Date())
        )
      )
      .limit(1);
    return user;
  };
}

const registrationSchema = z.strictObject({
  email: emailSchema,
  password: z
    .string()
    .max(1024)
    .refine(
      (password) => Array.from(password).length >= 12,
      'Use at least 12 characters.'
    ),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  secureCookie: boolean
): void {
  const auth = app.withTypeProvider<ZodTypeProvider>();
  const resolveSession = createSessionResolver(database);
  const cookieFlags =
    'Path=/; HttpOnly; SameSite=Lax' + (secureCookie ? '; Secure' : '');
  const publicColumns = { id: users.id, email: users.email, role: users.role };
  const dummyHash = hash(randomBytes(32), { type: argon2id });

  auth.post(
    '/api/auth/login',
    {
      bodyLimit: 8192,
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        body: z.strictObject({
          email: emailSchema,
          password: z.string().min(1).max(1024),
        }),
        response: {
          200: publicUserSchema,
          400: problemDetailsSchema,
          401: problemDetailsSchema,
          413: problemDetailsSchema,
          429: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const [user] = await database
        .select({
          ...publicColumns,
          passwordHash: users.passwordHash,
        })
        .from(users)
        .where(eq(users.email, request.body.email))
        .limit(1);
      const valid = await verify(
        user?.passwordHash ?? (await dummyHash),
        request.body.password
      );
      if (user === undefined || !valid) throw unauthorized();

      const token = randomBytes(32).toString('hex');
      const previous = sessionToken(request.headers.cookie);
      await database.transaction(async (transaction) => {
        if (previous !== undefined) {
          await transaction
            .delete(sessions)
            .where(eq(sessions.tokenHash, tokenHash(previous)));
        }
        await transaction.insert(sessions).values({
          tokenHash: tokenHash(token),
          userId: user.id,
          expiresAt: new Date(Date.now() + sessionAge * 1000),
        });
      });
      return await reply
        .header('Cache-Control', 'no-store')
        .header(
          'Set-Cookie',
          `wildlife_session=${token}; Max-Age=${sessionAge}; ${cookieFlags}`
        )
        .send({ id: user.id, email: user.email, role: user.role });
    }
  );

  auth.post(
    '/api/auth/logout',
    { schema: { tags: ['auth'], response: { 204: z.undefined() } } },
    async (request, reply) => {
      const token = sessionToken(request.headers.cookie);
      if (token !== undefined) {
        await database
          .delete(sessions)
          .where(eq(sessions.tokenHash, tokenHash(token)));
      }
      return await reply
        .header('Set-Cookie', `wildlife_session=; Max-Age=0; ${cookieFlags}`)
        .code(204)
        .send();
    }
  );

  auth.get(
    '/api/auth/me',
    {
      schema: {
        tags: ['auth'],
        response: { 200: publicUserSchema, 401: problemDetailsSchema },
      },
    },
    async (request, reply) => {
      void reply.header('Cache-Control', 'no-store');
      const user = await resolveSession(request.headers.cookie);
      if (user === undefined) throw unauthorized();
      return user;
    }
  );

  app.withTypeProvider<ZodTypeProvider>().post(
    '/api/auth/register',
    {
      bodyLimit: 8192,
      config: { rateLimit: authRateLimit },
      schema: {
        tags: ['auth'],
        summary: 'Register an account',
        body: registrationSchema,
        response: {
          201: z.object({ id: z.uuid(), email: z.email(), role: z.string() }),
          400: problemDetailsSchema,
          409: problemDetailsSchema,
          413: problemDetailsSchema,
          429: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const passwordHash = await hash(password, { type: argon2id });
      const [user] = await database
        .insert(users)
        .values({ email, passwordHash })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id, email: users.email, role: users.role });
      if (user === undefined) {
        throw new HttpError(
          'This email is already registered.',
          409,
          'urn:problem:email-conflict',
          'Email already registered'
        );
      }
      return await reply.code(201).send(user);
    }
  );
}
