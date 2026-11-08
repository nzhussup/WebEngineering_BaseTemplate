import { apiUrl } from './config.ts';
import { readJsonResponse } from './problem.ts';

export interface Comment {
  readonly id: string;
  readonly bearId: string;
  readonly author: string;
  readonly text: string;
  readonly createdAt: string;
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
    typeof value.text === 'string' &&
    typeof value.createdAt === 'string'
  );
}

export async function fetchComments(
  bearId: string,
  signal: AbortSignal
): Promise<readonly Comment[]> {
  const response = await fetch(
    apiUrl('/api/bears/' + encodeURIComponent(bearId) + '/comments'),
    { headers: { accept: 'application/json' }, signal }
  );
  const data = await readJsonResponse(response);
  if (!Array.isArray(data) || !data.every(isComment)) {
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
    }
  );
  if (response.status === 204) return;
  await readJsonResponse(response);
}
