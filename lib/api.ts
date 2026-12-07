import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { HttpError } from './auth';

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(status: number, message: string, code = 'error', extra?: Record<string, unknown>) {
  return NextResponse.json({ error: { message, code, ...extra } }, { status });
}

/**
 * Postgres error codes that mean the database is older than the code, not that
 * the request was wrong.
 *
 * Without this, a missing column surfaces as the generic "something went wrong"
 * 500, and the only clue is a Vercel function log most operators cannot read.
 * Naming the problem turns a mystery into a `npm run db:migrate`. The column
 * name is deliberately withheld: it is schema, not customer data, but there is
 * no reason to describe the database to whoever is calling.
 */
const SCHEMA_OUT_OF_DATE = new Set([
  '42703', // undefined_column
  '42P01', // undefined_table
  '42883', // undefined_function
]);

function isSchemaError(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' && SCHEMA_OUT_OF_DATE.has(code);
}

/** Converts thrown errors into safe JSON responses without leaking internals. */
export function handleError(error: unknown) {
  if (error instanceof HttpError) {
    return fail(error.status, error.message, error.code);
  }
  if (error instanceof ZodError) {
    return fail(422, 'Please check the highlighted fields.', 'validation_error', {
      issues: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  if (isSchemaError(error)) {
    // Logged in full server-side so the deployment log still shows the column.
    console.error('[api] database schema is behind the code', error);
    return fail(
      500,
      'This deployment is newer than its database. Run the pending migrations, then reload.',
      'schema_outdated',
    );
  }
  console.error('[api] unhandled error', error);
  return fail(500, 'Something went wrong on our side. Please try again.', 'internal_error');
}

type RouteHandler<Ctx> = (req: Request, ctx: Ctx) => Promise<Response>;

/** Wraps a route handler with consistent error handling. */
export function route(handler: (req: Request) => Promise<Response>): (req: Request) => Promise<Response>;
export function route<Ctx>(handler: RouteHandler<Ctx>): RouteHandler<Ctx>;
export function route<Ctx>(handler: RouteHandler<Ctx>): RouteHandler<Ctx> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (error) {
      return handleError(error);
    }
  };
}

export async function readJson<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.', 'invalid_json');
  }
}

/** Simple in-memory sliding-window rate limiter for public endpoints. */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): void {
  if (process.env.RATE_LIMIT_DISABLED === '1') return;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    throw new HttpError(429, 'Too many requests. Please wait a moment and try again.', 'rate_limited');
  }
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
}

/** Checks a bucket without consuming budget, so successful sign-ins stay unpenalised. */
export function assertWithinRateLimit(key: string, limit: number, windowMs: number): void {
  if (process.env.RATE_LIMIT_DISABLED === '1') return;
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= Date.now()) return;
  if (bucket.count > limit) {
    throw new HttpError(429, 'Too many requests. Please wait a moment and try again.', 'rate_limited');
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}
