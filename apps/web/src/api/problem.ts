function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class ApiError extends Error {
  public constructor(
    message: string,
    public readonly status: number,
    public readonly requestId: string | null
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function readJsonResponse(response: Response): Promise<unknown> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError(
        'The server returned an unreadable error response.',
        response.status,
        response.headers.get('x-request-id')
      );
    }
    throw new Error('The API returned invalid JSON.');
  }

  if (!response.ok) {
    const detail =
      isRecord(data) && typeof data.detail === 'string'
        ? data.detail
        : 'The API request failed.';
    throw new ApiError(
      detail,
      response.status,
      response.headers.get('x-request-id')
    );
  }
  return data;
}
