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

/**
 * Requests are JSON unless the caller supplies a body that carries its own
 * encoding.
 *
 * `FormData` sets its own `Content-Type`, including the multipart boundary; a
 * browser will not add the boundary if we set the header ourselves, so an
 * explicit `application/json` here makes every upload fail. The same applies to
 * blobs, URL-encoded forms and raw strings, so those are passed through rather
 * than serialised.
 */
function encodeBody(body: unknown): { body: BodyInit | undefined; contentType?: string } {
  if (body === undefined) return { body: undefined };
  if (body instanceof FormData) return { body };
  if (body instanceof Blob) return { body };
  if (body instanceof URLSearchParams) return { body };
  if (typeof body === 'string') return { body };
  return { body: JSON.stringify(body), contentType: 'application/json' };
}

/** Thin fetch wrapper that surfaces server validation messages to the UI. */
export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const encoded = encodeBody(body);
  const response = await fetch(path, {
    ...rest,
    headers: {
      ...(encoded.contentType ? { 'Content-Type': encoded.contentType } : {}),
      ...headers,
    },
    body: encoded.body,
    credentials: 'same-origin',
  });

  // A proxy or platform error page can return HTML, which would otherwise throw
  // a SyntaxError and hide the real status from the caller.
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = null;
    }
  }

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

/** Extracts the storefront base (`/r/<slug>`) from a pathname, or null. */
export function storefrontBase(pathname: string | null): string | null {
  const match = pathname?.match(/^\/r\/([^/]+)/);
  return match ? `/r/${match[1]}` : null;
}

/**
 * Builds a tenant-scoped customer API URL. These endpoints serve every
 * restaurant from one route and pick the tenant from `?slug=`, so the slug is
 * always part of the URL rather than implied by the path.
 */
export function siteApi(slug: string, path: string, params?: Record<string, string | undefined>): string {
  const search = new URLSearchParams({ slug });
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined) search.set(key, value);
  }
  return `${path}${path.includes('?') ? '&' : '?'}${search.toString()}`;
}
