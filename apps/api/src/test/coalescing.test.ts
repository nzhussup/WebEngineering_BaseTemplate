import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { buildApp } from '../app.js';
import { createWikipediaBearSource } from '../bears/wikipedia.js';
import { InMemoryCommentRepository } from '../comments/comment.js';

void test('50 cold requests share one Wikipedia load', async (context) => {
  let upstreamCalls = 0;
  const source = createWikipediaBearSource({
    fetchImpl: async () => {
      upstreamCalls++;
      await setTimeout(50);
      return Response.json({
        parse: {
          wikitext: {
            '*': '{{Species table/row|name=Brown bear|binomial=U. arctos|range=North America',
          },
        },
      });
    },
  });
  const app = buildApp({
    bearRepository: source,
    commentRepository: new InMemoryCommentRepository(),
    logger: false,
  });
  context.after(async () => {
    await app.close();
  });
  await app.ready();
  const requests = await Promise.all(
    Array.from({ length: 50 }, async () => await app.inject('/api/bears'))
  );
  assert.ok(requests.every((response) => response.statusCode === 200));
  assert.equal(upstreamCalls, 1);
  await app.inject('/api/bears');
  const metrics = await app.inject('/metrics');
  assert.deepEqual(metrics.json(), {
    bearListCache: { hits: 1, misses: 50, loads: 1, coalesced: 49 },
  });
});
