import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

export const validationIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});

export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
  instance: z.string(),
  errors: z.array(validationIssueSchema).optional(),
});

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string;
  readonly errors?: readonly ValidationIssue[];
}

export class HttpError extends Error {
  public constructor(
    message: string,
    public readonly statusCode: number,
    public readonly problemType: string,
    public readonly title: string,
    public readonly errors?: readonly ValidationIssue[]
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export class ValidationError extends HttpError {
  public constructor(message: string, errors: readonly ValidationIssue[]) {
    super(
      message,
      400,
      'urn:problem:validation-error',
      'Invalid request',
      errors
    );
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends HttpError {
  public constructor(message: string) {
    super(message, 404, 'urn:problem:not-found', 'Resource not found');
    this.name = 'NotFoundError';
  }
}

export class UpstreamError extends HttpError {
  public constructor(message: string, statusCode: 502 | 504) {
    super(
      message,
      statusCode,
      statusCode === 504
        ? 'urn:problem:upstream-timeout'
        : 'urn:problem:upstream-failure',
      statusCode === 504 ? 'Upstream timeout' : 'Upstream service failure'
    );
    this.name = 'UpstreamError';
  }
}

export class ServiceUnavailableError extends HttpError {
  public constructor(message: string) {
    super(
      message,
      503,
      'urn:problem:service-unavailable',
      'Service unavailable'
    );
    this.name = 'ServiceUnavailableError';
  }
}

function requestInstance(requestId: string): string {
  return 'urn:request:' + encodeURIComponent(requestId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function fastifyValidationIssues(
  validation: readonly unknown[]
): ValidationIssue[] {
  return validation.map((issue) => {
    const record = isRecord(issue) ? issue : {};
    const path =
      typeof record.instancePath === 'string'
        ? record.instancePath.replace(/^\//, '').replaceAll('/', '.')
        : '';
    return {
      path: path === '' ? 'request' : path,
      message:
        typeof record.message === 'string'
          ? record.message
          : 'The value is invalid.',
    };
  });
}

function problemFromError(error: unknown, requestId: string): ProblemDetails {
  const instance = requestInstance(requestId);

  if (error instanceof HttpError) {
    return {
      type: error.problemType,
      title: error.title,
      status: error.statusCode,
      detail: error.message,
      instance,
      ...(error.errors === undefined ? {} : { errors: error.errors }),
    };
  }

  const errorRecord = isRecord(error) ? error : {};
  if (errorRecord.statusCode === 413 || errorRecord.statusCode === 415) {
    const status = errorRecord.statusCode;
    const title =
      status === 413 ? 'Payload too large' : 'Unsupported media type';
    return { type: 'about:blank', title, status, detail: title, instance };
  }
  if (Array.isArray(errorRecord.validation)) {
    return {
      type: 'urn:problem:validation-error',
      title: 'Invalid request',
      status: 400,
      detail: 'The request contains invalid values.',
      instance,
      errors: fastifyValidationIssues(errorRecord.validation),
    };
  }

  if (errorRecord.code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
    return {
      type: 'urn:problem:validation-error',
      title: 'Invalid request',
      status: 400,
      detail: 'The request body is not valid JSON.',
      instance,
      errors: [{ path: 'body', message: 'Enter valid JSON.' }],
    };
  }

  return {
    type: 'urn:problem:internal-error',
    title: 'Internal server error',
    status: 500,
    detail: 'An unexpected server error occurred.',
    instance,
  };
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler(async () => {
    throw new NotFoundError('The requested route does not exist.');
  });

  app.setErrorHandler(async (error, request, reply) => {
    const problem = problemFromError(error, request.id);
    if (problem.status >= 500) {
      request.log.error({ err: error }, problem.title);
    } else {
      request.log.warn({ err: error }, problem.title);
    }
    return await reply
      .code(problem.status)
      .type('application/problem+json')
      .send(problem);
  });
}
