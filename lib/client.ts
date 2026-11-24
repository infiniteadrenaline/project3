export class ApiError extends Error {
  status: number;
  code: string;
  issues?: { path: string; message: string }[];
  /** Extra payload a specific error code may return, e.g. restaurant choices. */
  detail?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    code = 'error',
    issues?: { path: string; message: string }[],
    detail?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.detail = detail;
  }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown };

/** Thin fetch wrapper that surfaces server validation messages to the UI. */
export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const response = await fetch(path, {
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });

  const text = await response.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const { message, code, issues, ...detail } =
      (data as {
        error?: { message?: string; code?: string; issues?: { path: string; message: string }[] } & Record<string, unknown>;
      })?.error ?? {};
    throw new ApiError(
      response.status,
      message ?? 'Something went wrong. Please try again.',
      code ?? 'error',
      issues,
      detail,
    );
  }

  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
