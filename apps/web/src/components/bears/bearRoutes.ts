import type { Bear } from '../../types.ts';

export function getBearId(bear: Pick<Bear, 'id'>): string {
  return bear.id;
}
