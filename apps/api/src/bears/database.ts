import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../database.js';
import { bears } from '../db/schema.js';
import type { BearSource } from './bear.js';

const bearColumns = {
  id: bears.id,
  name: bears.name,
  binomial: bears.binomial,
  imageUrl: bears.imageUrl,
  range: bears.range,
};

export function createDatabaseBearSource(database: AppDatabase): BearSource {
  return {
    async getBears() {
      return await database.select(bearColumns).from(bears).orderBy(bears.name);
    },
    async getBear(id) {
      const [bear] = await database
        .select(bearColumns)
        .from(bears)
        .where(eq(bears.id, id))
        .limit(1);
      return bear;
    },
  };
}
