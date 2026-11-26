import { argon2id, hash } from 'argon2';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppDatabase } from '../database.js';
import { users } from '../db/schema.js';
import { HttpError, problemDetailsSchema } from '../errors.js';

const registrationSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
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
  database: AppDatabase
): void {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/api/auth/register',
    {
      bodyLimit: 8192,
      schema: {
        tags: ['auth'],
        summary: 'Register an account',
        body: registrationSchema,
        response: {
          201: z.object({ id: z.uuid(), email: z.email(), role: z.string() }),
          400: problemDetailsSchema,
          409: problemDetailsSchema,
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
