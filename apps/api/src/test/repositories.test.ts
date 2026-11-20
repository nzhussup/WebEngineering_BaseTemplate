import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../app.js';
import {
  commentSchema,
  InMemoryCommentRepository,
} from '../comments/comment.js';
import { InMemoryBearRepository } from '../bears/in-memory.js';

const brownBear = {
  id: 'u-arctos',
  name: 'Brown bear',
  binomial: 'U. arctos',
  imageUrl: null,
  range: 'Northern North America, Europe, and Asia',
};

void test('routes work with in-memory repositories and no database', async () => {
  const comments = new InMemoryCommentRepository();
  const app = buildApp({
    bearRepository: new InMemoryBearRepository([brownBear]),
    commentRepository: comments,
    logger: false,
  });

  const createdResponse = await app.inject({
    method: 'POST',
    url: '/api/bears/u-arctos/comments',
    payload: { author: 'Ada', text: 'A useful comment.' },
  });
  assert.equal(createdResponse.statusCode, 201);
  const created = commentSchema.parse(createdResponse.json());
  assert.equal(createdResponse.headers.location, '/api/comments/' + created.id);

  const listedResponse = await app.inject({
    method: 'GET',
    url: '/api/bears/u-arctos/comments',
  });
  assert.equal(listedResponse.statusCode, 200);
  assert.deepEqual(listedResponse.json(), [created]);
  assert.deepEqual(await comments.listForBears(['u-arctos']), [created]);

  const deletedResponse = await app.inject({
    method: 'DELETE',
    url: '/api/comments/' + created.id,
  });
  assert.equal(deletedResponse.statusCode, 204);

  const emptyResponse = await app.inject({
    method: 'GET',
    url: '/api/bears/u-arctos/comments',
  });
  assert.deepEqual(emptyResponse.json(), []);

  await app.close();
});
