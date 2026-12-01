import { z } from 'zod';

const defaultCorsOrigins = [
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
].join(',');

const booleanFromEnvironment = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z
    .url()
    .refine(
      (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
      'DATABASE_URL must use the postgresql:// or postgres:// protocol.'
    ),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_CONNECT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60_000)
    .default(2_000),
  CORS_ALLOWED_ORIGINS: z.string().default(defaultCorsOrigins),
  ENABLE_ERROR_TEST_ROUTE: booleanFromEnvironment,
  REPORT_IMPLEMENTATION: z.enum(['naive', 'safe']).default('safe'),
  CACHE_BEAR_LIST: z.enum(['true', 'false']).default('true'),
  REPORT_TEST_API_URL: z.url().default('http://127.0.0.1:3000'),
  WIKIPEDIA_API_URL: z.url().default('https://en.wikipedia.org/w/api.php'),
  WIKIMEDIA_USER_AGENT: z
    .string()
    .min(1)
    .default(
      'WebEngineeringPlayground/1.0 (educational BFF; https://github.com/nzhussup)'
    ),
});

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly host: string;
  readonly port: number;
  readonly databaseUrl: string;
  readonly databasePoolMax: number;
  readonly databaseConnectTimeoutMs: number;
  readonly corsAllowedOrigins: readonly string[];
  readonly enableErrorTestRoute: boolean;
  readonly reportImplementation: 'naive' | 'safe';
  readonly cacheBearList: boolean;
  readonly reportTestApiUrl: string;
  readonly wikipediaApiUrl: string;
  readonly wikimediaUserAgent: string;
}

export function loadConfig(environment: NodeJS.ProcessEnv): AppConfig {
  const parsed = environmentSchema.parse(environment);
  const corsAllowedOrigins = parsed.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')
    .map((origin) =>
      z
        .url()
        .refine((value) => {
          const url = new URL(value);
          return (
            (url.protocol === 'http:' || url.protocol === 'https:') &&
            value === url.origin
          );
        }, 'Expected an exact HTTP(S) origin.')
        .parse(origin)
    );

  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    databasePoolMax: parsed.DB_POOL_MAX,
    databaseConnectTimeoutMs: parsed.DB_CONNECT_TIMEOUT_MS,
    corsAllowedOrigins:
      parsed.NODE_ENV === 'production' &&
      environment.CORS_ALLOWED_ORIGINS === undefined
        ? []
        : corsAllowedOrigins,
    enableErrorTestRoute: parsed.ENABLE_ERROR_TEST_ROUTE,
    reportImplementation: parsed.REPORT_IMPLEMENTATION,
    cacheBearList: parsed.CACHE_BEAR_LIST === 'true',
    reportTestApiUrl: parsed.REPORT_TEST_API_URL,
    wikipediaApiUrl: parsed.WIKIPEDIA_API_URL,
    wikimediaUserAgent: parsed.WIKIMEDIA_USER_AGENT,
  };
}
