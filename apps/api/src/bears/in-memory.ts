import type { Bear, BearRepository } from './bear.js';

export class InMemoryBearRepository implements BearRepository {
  private readonly bears: ReadonlyMap<string, Bear>;

  public constructor(bears: readonly Bear[]) {
    this.bears = new Map(bears.map((bear) => [bear.id, bear]));
  }

  public async getBears(): Promise<readonly Bear[]> {
    return [...this.bears.values()];
  }

  public async getBear(id: string): Promise<Bear | undefined> {
    return this.bears.get(id);
  }
}
