import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../app.js';
import {
  commentSchema,
  InMemoryCommentRepository,
} from '../comments/comment.js';
import { InMemoryBearRepository } from '../bears/in-memory.js';
import type { Database } from '../database.js';

void test('auth limits, security headers and CORS', async (context) => {
  const database = {
    orm: {
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => [] }) }),
      }),
    },
    close: async () => {},
  } as unknown as Database;
  const app = buildApp({
    database,
    bearRepository: new InMemoryBearRepository([]),
    commentRepository: new InMemoryCommentRepository(),
    logger: false,
    corsAllowedOrigins: ['https://app.example.test'],
  });
  context.after(async () => {
    await app.close();
  });

  for (let attempt = 1; attempt <= 6; attempt++) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: 'missing@example.test',
        password: 'fixed test password',
      },
    });
    assert.equal(response.statusCode, attempt === 6 ? 429 : 401);
    if (attempt === 6) {
      assert.ok(Number(response.headers['retry-after']) > 0);
      assert.match(
        String(response.headers['content-type']),
        /application\/problem\+json/
      );
    }
  }

  const oversized = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email: 'test@example.test', password: 'x'.repeat(9000) },
  });
  assert.equal(oversized.statusCode, 413);

  const allowed = await app.inject({
    method: 'HEAD',
    url: '/health',
    headers: { origin: 'https://app.example.test' },
  });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.headers['x-content-type-options'], 'nosniff');
  assert.equal(
    allowed.headers['access-control-allow-origin'],
    'https://app.example.test'
  );
  assert.equal(allowed.headers['access-control-allow-credentials'], 'true');

  const denied = await app.inject({
    url: '/health',
    headers: { origin: 'https://other.example.test' },
  });
  assert.equal(denied.headers['access-control-allow-origin'], undefined);
});

const brownBear = {
  id: 'u-arctos',
  name: 'Brown bear',
  binomial: 'U. arctos',
  imageUrl: null,
  range: 'Northern North America, Europe, and Asia',
};
const polarBear = {
  id: 'u-maritimus',
  name: 'Polar bear',
  binomial: 'U. maritimus',
  imageUrl: null,
  range: 'Arctic',
};

void test('routes work with in-memory repositories and no database', async () => {
  const comments = new InMemoryCommentRepository();
  const app = buildApp({
    bearRepository: new InMemoryBearRepository([brownBear, polarBear]),
    commentRepository: comments,
    logger: false,
    resolveSession: async (cookie) =>
      cookie === undefined
        ? undefined
        : {
            id:
              cookie === 'author'
                ? 'ae017534-6a8d-43e3-ad21-07ef678f37d9'
                : 'b66daf2e-febc-45bf-a4dd-45091bed2d84',
            email: 'test@example.test',
            role: cookie === 'moderator' ? 'moderator' : 'user',
          },
  });

  const anonymousCreate = await app.inject({
    method: 'POST',
    url: '/api/bears/u-arctos/comments',
    payload: { author: 'Ada', text: 'A useful comment.' },
  });
  assert.equal(anonymousCreate.statusCode, 401);

  const createdResponse = await app.inject({
    method: 'POST',
    headers: { cookie: 'author' },
    url: '/api/bears/u-arctos/comments',
    payload: { author: 'Ada', text: 'A useful comment.' },
  });
  assert.equal(createdResponse.statusCode, 201);
  const created = commentSchema.parse(createdResponse.json());
  assert.equal(createdResponse.headers.location, '/api/comments/' + created.id);
  const second = await comments.create('u-arctos', {
    author: 'Grace',
    text: 'Another comment.',
  });

  const listedResponse = await app.inject({
    method: 'GET',
    url: '/api/bears/u-arctos/comments?limit=1',
  });
  assert.equal(listedResponse.statusCode, 200);
  const firstPage = listedResponse.json<{
    comments: unknown[];
    nextCursor: string | null;
  }>();
  assert.equal(firstPage.comments.length, 1);
  assert.equal(typeof firstPage.nextCursor, 'string');
  const secondPageResponse = await app.inject({
    method: 'GET',
    url:
      '/api/bears/u-arctos/comments?limit=1&cursor=' +
      encodeURIComponent(firstPage.nextCursor ?? ''),
  });
  const secondPage = secondPageResponse.json<{
    comments: unknown[];
    nextCursor: string | null;
  }>();
  assert.equal(secondPage.comments.length, 1);
  assert.equal(secondPage.nextCursor, null);
  assert.deepEqual(
    new Set(
      [...firstPage.comments, ...secondPage.comments]
        .map((value) => commentSchema.parse(value))
        .map((comment) => comment.id)
    ),
    new Set([created.id, second.id])
  );
  assert.equal((await comments.listForBears(['u-arctos'])).length, 2);

  for (const expectedCount of [1, 2, 3]) {
    const reportResponse = await app.inject({
      method: 'POST',
      url: '/api/comments/' + created.id + '/report',
    });
    assert.equal(reportResponse.statusCode, 200);
    assert.deepEqual(reportResponse.json(), {
      reportCount: expectedCount,
      hidden: expectedCount >= 3,
    });
  }
  const visibleAfterReports = await comments.list('u-arctos', 20);
  assert.deepEqual(
    visibleAfterReports.comments.map((comment) => comment.id),
    [second.id]
  );

  const filteredBears = await app.inject({
    method: 'GET',
    url: '/api/bears?q=polar',
  });
  assert.deepEqual(filteredBears.json(), [polarBear]);

  const invalidCursor = await app.inject({
    method: 'GET',
    url: '/api/bears/u-arctos/comments?cursor=invalid',
  });
  assert.equal(invalidCursor.statusCode, 400);

  for (const [cookie, id, status] of [
    [undefined, created.id, 401],
    ['other', created.id, 403],
    ['author', created.id, 204],
    ['moderator', second.id, 204],
  ] as const) {
    const response = await app.inject({
      method: 'DELETE',
      url: '/api/comments/' + id,
      headers: cookie === undefined ? {} : { cookie },
    });
    assert.equal(response.statusCode, status);
  }

  const emptyResponse = await app.inject({
    method: 'GET',
    url: '/api/bears/u-arctos/comments',
  });
  assert.deepEqual(emptyResponse.json(), { comments: [], nextCursor: null });

  await app.close();
});
