import { z } from 'zod';
import {
  bearsSchema,
  createBearId,
  type Bear,
  type BearSource,
} from './bear.js';
import { parseBears } from './parser.js';

const wikitextResponseSchema = z.object({
  parse: z.object({
    wikitext: z.object({ '*': z.string().trim().min(1) }),
  }),
});

const imageResponseSchema = z.object({
  query: z.object({
    pages: z.record(
      z.string(),
      z.object({
        title: z.string(),
        missing: z.string().optional(),
        imageinfo: z.array(z.object({ url: z.string().url() })).optional(),
      })
    ),
  }),
});

export class UpstreamError extends Error {
  public constructor(
    message: string,
    public readonly statusCode: 502 | 504
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

interface WikipediaOptions {
  readonly apiUrl?: string;
  readonly userAgent?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export function createWikipediaBearSource(
  options: WikipediaOptions = {}
): BearSource {
  const apiUrl =
    options.apiUrl ??
    process.env.WIKIPEDIA_API_URL ??
    'https://en.wikipedia.org/w/api.php';
  const userAgent =
    options.userAgent ??
    process.env.WIKIMEDIA_USER_AGENT ??
    'WebEngineeringPlayground/1.0 (educational BFF; https://github.com/nzhussup)';
  const timeoutMs = options.timeoutMs ?? 10_000;
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request(params: Record<string, string>): Promise<unknown> {
    const url =
      apiUrl +
      '?' +
      new URLSearchParams({ format: 'json', ...params }).toString();
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchImpl(url, {
        headers: {
          accept: 'application/json',
          'user-agent': userAgent,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new UpstreamError(
          'Wikipedia returned HTTP ' + response.status + '.',
          502
        );
      }
      return await response.json();
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      if (controller.signal.aborted) {
        throw new UpstreamError('Wikipedia request timed out.', 504);
      }
      throw new UpstreamError('Wikipedia request failed.', 502);
    } finally {
      clearTimeout(timer);
    }
  }

  function imageKey(title: string): string {
    return title
      .replace(/^File:/i, '')
      .trim()
      .toLowerCase();
  }

  async function fetchImageUrls(
    fileNames: readonly string[]
  ): Promise<ReadonlyMap<string, string | null>> {
    const requested = fileNames.filter((fileName) => fileName !== '');
    const imageUrls = new Map<string, string | null>();
    if (requested.length === 0) return imageUrls;

    const raw = await request({
      action: 'query',
      titles: requested.map((fileName) => 'File:' + fileName).join('|'),
      prop: 'imageinfo',
      iiprop: 'url',
      redirects: '1',
    });

    const result = imageResponseSchema.safeParse(raw);
    if (!result.success) {
      throw new UpstreamError('Wikipedia returned invalid image data.', 502);
    }
    const pages = Object.values(result.data.query.pages);
    for (const page of pages) {
      const key = imageKey(page.title);
      if (page.missing === '') {
        imageUrls.set(key, null);
        continue;
      }
      const imageUrl = page.imageinfo?.[0]?.url;
      if (imageUrl === undefined) {
        throw new UpstreamError('Wikipedia returned invalid image data.', 502);
      }
      imageUrls.set(key, imageUrl);
    }
    return imageUrls;
  }

  async function getBears(): Promise<readonly Bear[]> {
    const raw = await request({
      action: 'parse',
      page: 'List_of_ursids',
      prop: 'wikitext',
    });
    const result = wikitextResponseSchema.safeParse(raw);
    if (!result.success) {
      throw new UpstreamError('Wikipedia returned invalid bear data.', 502);
    }

    try {
      const parsed = parseBears(result.data.parse.wikitext['*']);
      const imageUrls = await fetchImageUrls(
        parsed.map((bear) => bear.fileName)
      );
      const bears = parsed.map((bear) => ({
        id: createBearId(bear.binomial),
        name: bear.name,
        binomial: bear.binomial,
        imageUrl:
          bear.fileName === ''
            ? null
            : (imageUrls.get(imageKey(bear.fileName)) ?? null),
        range: bear.range,
      }));
      return bearsSchema.parse(bears);
    } catch (error) {
      if (error instanceof UpstreamError) throw error;
      throw new UpstreamError('Wikipedia returned invalid bear data.', 502);
    }
  }

  async function getBear(id: string): Promise<Bear | undefined> {
    const bears = await getBears();
    return bears.find((bear) => bear.id === id);
  }

  return { getBears, getBear };
}
