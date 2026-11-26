import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { expect, test } from 'vitest';
import { buildApp } from '../app.js';
import { DrizzleBearRepository } from '../bears/database.js';
import { InMemoryCommentRepository } from '../comments/comment.js';
import * as schema from '../db/schema.js';

test('bear search binds punctuation in the search term as a SQL value', async () => {
  const queries: Array<{ text: string; values: readonly unknown[] }> = [];
  const client = {
    async query(query: { text: string }, values: readonly unknown[]) {
      queries.push({ text: query.text, values });
      return { rows: [] };
    },
  } as unknown as Pool;
  const database = drizzle({ client, schema });
  const app = buildApp({
    bearRepository: new DrizzleBearRepository(database),
    commentRepository: new InMemoryCommentRepository(),
    logger: false,
  });

  try {
    const term = "Miller's bear";
    const response = await app.inject({
      method: 'GET',
      url: '/api/bears?' + new URLSearchParams({ q: term }).toString(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.text).toMatch(/ilike \$1/i);
    expect(queries[0]?.text).not.toContain(term);
    expect(queries[0]?.values).toEqual(["%Miller's bear%"]);
  } finally {
    await app.close();
  }
});
