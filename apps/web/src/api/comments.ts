import { apiUrl } from './config.ts';
import { readJsonResponse } from './problem.ts';

export interface Comment {
  readonly id: string;
  readonly bearId: string;
  readonly author: string;
  readonly authorId: string | null;
  readonly text: string;
  readonly createdAt: string;
}

export interface CommentPage {
  readonly comments: readonly Comment[];
  readonly nextCursor: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isComment(value: unknown): value is Comment {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.bearId === 'string' &&
    typeof value.author === 'string' &&
    (typeof value.authorId === 'string' || value.authorId === null) &&
    typeof value.text === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isCommentPage(value: unknown): value is CommentPage {
  return (
    isRecord(value) &&
    Array.isArray(value.comments) &&
    value.comments.every(isComment) &&
    (typeof value.nextCursor === 'string' || value.nextCursor === null)
  );
}

export async function fetchComments(
  bearId: string,
  signal: AbortSignal,
  limit = 20,
  cursor?: string
): Promise<CommentPage> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor !== undefined) query.set('cursor', cursor);
  const response = await fetch(
    apiUrl(
      '/api/bears/' +
        encodeURIComponent(bearId) +
        '/comments?' +
        query.toString()
    ),
    { headers: { accept: 'application/json' }, signal }
  );
  const data = await readJsonResponse(response);
  if (!isCommentPage(data)) {
    throw new Error('The comments API returned invalid data.');
  }
  return data;
}

export async function createComment(
  bearId: string,
  author: string,
  text: string
): Promise<Comment> {
  const response = await fetch(
    apiUrl('/api/bears/' + encodeURIComponent(bearId) + '/comments'),
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ author, text }),
    }
  );
  const data = await readJsonResponse(response);
  if (!isComment(data)) {
    throw new Error('The comments API returned invalid data.');
  }
  return data;
}

export async function deleteComment(id: string): Promise<void> {
  const response = await fetch(
    apiUrl('/api/comments/' + encodeURIComponent(id)),
    {
      method: 'DELETE',
      credentials: 'include',
    }
  );
  if (response.status === 204) return;
  await readJsonResponse(response);
}
