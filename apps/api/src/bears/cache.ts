import type { Bear, BearRepository } from './bear.js';

export class AsyncCache<T> {
  private readonly entries = new Map<string, { value: T; expires: number }>();
  private readonly pending = new Map<string, Promise<T>>();
  private hits = 0;
  private misses = 0;
  private loads = 0;
  private coalesced = 0;

  public constructor(
    private readonly ttl = 30_000,
    private readonly max = 100
  ) {}

  public metrics(): Record<string, number> {
    return {
      hits: this.hits,
      misses: this.misses,
      loads: this.loads,
      coalesced: this.coalesced,
    };
  }

  public clear(): void {
    this.entries.clear();
    this.pending.clear();
  }

  public async get(key: string, load: () => Promise<T>): Promise<T> {
    const entry = this.entries.get(key);
    this.entries.delete(key);
    if (entry !== undefined && entry.expires > Date.now()) {
      this.hits++;
      this.entries.set(key, entry);
      return entry.value;
    }
    this.misses++;
    const existing = this.pending.get(key);
    if (existing !== undefined) {
      this.coalesced++;
      return await existing;
    }
    this.loads++;
    const work = Promise.resolve().then(load);
    this.pending.set(key, work);
    try {
      const value = await work;
      if (this.pending.get(key) === work) {
        this.entries.set(key, { value, expires: Date.now() + this.ttl });
        const oldest = this.entries.keys().next();
        if (this.entries.size > this.max && oldest.done !== true)
          this.entries.delete(oldest.value);
      }
      return value;
    } finally {
      if (this.pending.get(key) === work) this.pending.delete(key);
    }
  }
}

export class CachedBearRepository implements BearRepository {
  private readonly lists = new AsyncCache<readonly Bear[]>();

  public constructor(private readonly source: BearRepository) {}

  public async getBears(query?: string): Promise<readonly Bear[]> {
    return await this.lists.get(
      query ?? '',
      async () => await this.source.getBears(query)
    );
  }

  public async getBear(id: string): Promise<Bear | undefined> {
    return await this.source.getBear(id);
  }

  public invalidate(): void {
    this.lists.clear();
  }

  public metrics(): Record<string, number> {
    return this.lists.metrics();
  }
}
