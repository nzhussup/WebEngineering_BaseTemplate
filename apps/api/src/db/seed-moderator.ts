import { argon2id, hash } from 'argon2';
import { z } from 'zod';
import { loadConfig } from '../config.js';
import { createDatabase } from '../database.js';
import { users } from './schema.js';

const config = loadConfig(process.env);
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .parse(process.env.MODERATOR_EMAIL);
const password = z
  .string()
  .min(12)
  .max(1024)
  .parse(process.env.MODERATOR_PASSWORD);
const database = createDatabase({
  connectionString: config.databaseUrl,
  maxConnections: config.databasePoolMax,
  connectionTimeoutMillis: config.databaseConnectTimeoutMs,
});

try {
  const inserted = await database.orm
    .insert(users)
    .values({
      email,
      passwordHash: await hash(password, { type: argon2id }),
      role: 'moderator',
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (inserted.length === 0) {
    throw new Error('Email already exists. Choose a new moderator email.');
  }
  console.log('Moderator account created.');
} finally {
  await database.close();
}
