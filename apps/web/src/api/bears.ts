import type { Bear } from '../types.ts';
import { apiUrl } from './config.ts';
import { readJsonResponse } from './problem.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBear(value: unknown): value is Bear {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.binomial === 'string' &&
    (typeof value.imageUrl === 'string' || value.imageUrl === null) &&
    typeof value.range === 'string'
  );
}

async function request(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(apiUrl(path), {
    headers: { accept: 'application/json' },
    signal,
  });
  return await readJsonResponse(response);
}

export async function fetchBears(
  signal: AbortSignal,
  query?: string
): Promise<readonly Bear[]> {
  const params = new URLSearchParams();
  if (query !== undefined && query.trim() !== '') {
    params.set('q', query.trim());
  }
  const suffix = params.size === 0 ? '' : '?' + params.toString();
  const data = await request('/api/bears' + suffix, signal);
  if (!Array.isArray(data) || !data.every(isBear)) {
    throw new Error('The bear API returned invalid data.');
  }
  return data;
}

export async function fetchBear(
  id: string,
  signal: AbortSignal
): Promise<Bear> {
  const data = await request('/api/bears/' + encodeURIComponent(id), signal);
  if (!isBear(data)) {
    throw new Error('The bear API returned invalid data.');
  }
  return data;
}
