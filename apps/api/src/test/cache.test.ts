import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../app.js';
import { InMemoryBearRepository } from '../bears/in-memory.js';
import { InMemoryCommentRepository } from '../comments/comment.js';

void test('bear ETags track representations and comments stay private', async (context) => {
  const bear = {
    id: 'u-arctos',
    name: 'Brown bear',
    binomial: 'U. arctos',
    range: 'North America',
    imageUrl: null,
  };
  const app = buildApp({
    bearRepository: new InMemoryBearRepository([bear]),
    commentRepository: new InMemoryCommentRepository(),
    logger: false,
    cacheBears: false,
  });
  context.after(async () => {
    await app.close();
  });

  for (const url of ['/api/bears', '/api/bears/u-arctos']) {
    const first = await app.inject(url);
    assert.equal(first.statusCode, 200);
    assert.equal(
      first.headers['cache-control'],
      'public, max-age=60, stale-while-revalidate=300'
    );
    const tag = first.headers.etag;
    assert.equal(typeof tag, 'string');
    for (const condition of [tag, '"other,tag", ' + tag, '*']) {
      const cached = await app.inject({
        url,
        headers: { 'if-none-match': condition },
      });
      assert.equal(cached.statusCode, 304);
      assert.equal(cached.body, '');
      assert.equal(cached.headers.etag, tag);
      assert.equal(
        cached.headers['cache-control'],
        first.headers['cache-control']
      );
    }

    bear.range += ' and Europe';
    const updated = await app.inject({
      url,
      headers: { 'if-none-match': tag },
    });
    assert.equal(updated.statusCode, 200);
    assert.notEqual(updated.headers.etag, tag);
  }

  const comments = await app.inject('/api/bears/u-arctos/comments');
  assert.equal(comments.statusCode, 200);
  assert.equal(comments.headers['cache-control'], 'private, no-store');
  assert.equal(comments.headers.etag, undefined);
});
