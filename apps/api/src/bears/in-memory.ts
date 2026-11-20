import type { Bear, BearRepository } from './bear.js';

export class InMemoryBearRepository implements BearRepository {
  private readonly bears: ReadonlyMap<string, Bear>;

  public constructor(bears: readonly Bear[]) {
    this.bears = new Map(bears.map((bear) => [bear.id, bear]));
  }

  public async getBears(query?: string): Promise<readonly Bear[]> {
    const normalizedQuery = query?.toLocaleLowerCase();
    return [...this.bears.values()].filter(
      (bear) =>
        normalizedQuery === undefined ||
        bear.name.toLocaleLowerCase().includes(normalizedQuery)
    );
  }

  public async getBear(id: string): Promise<Bear | undefined> {
    return this.bears.get(id);
  }
}
