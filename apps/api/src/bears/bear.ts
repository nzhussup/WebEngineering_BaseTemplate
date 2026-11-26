import { z } from 'zod';

export const bearSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    name: z.string().trim().min(1),
    binomial: z.string().trim().min(1),
    imageUrl: z.url().nullable(),
    range: z.string().trim().min(1),
  })
  .strict();

export const bearsSchema = z.array(bearSchema);
export const bearParamsSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});
export const bearListQuerySchema = z.strictObject({
  q: z.string().trim().max(100).optional(),
});

export type Bear = z.infer<typeof bearSchema>;

export interface BearRepository {
  getBears: (query?: string) => Promise<readonly Bear[]>;
  getBear: (id: string) => Promise<Bear | undefined>;
}

export function createBearId(binomial: string): string {
  return binomial
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
