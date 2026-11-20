import { eq, ilike } from 'drizzle-orm';
import type { AppDatabase } from '../database.js';
import { bears } from '../db/schema.js';
import type { Bear, BearRepository } from './bear.js';

const bearColumns = {
  id: bears.id,
  name: bears.name,
  binomial: bears.binomial,
  imageUrl: bears.imageUrl,
  range: bears.range,
};

export class DrizzleBearRepository implements BearRepository {
  public constructor(private readonly database: AppDatabase) {}

  public async getBears(query?: string): Promise<readonly Bear[]> {
    const statement = this.database.select(bearColumns).from(bears);
    return query === undefined || query === ''
      ? await statement.orderBy(bears.name)
      : await statement
          .where(ilike(bears.name, '%' + query + '%'))
          .orderBy(bears.name);
  }

  public async getBear(id: string): Promise<Bear | undefined> {
    const [bear] = await this.database
      .select(bearColumns)
      .from(bears)
      .where(eq(bears.id, id))
      .limit(1);
    return bear;
  }
}
