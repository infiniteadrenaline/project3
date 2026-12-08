/**
 * Post-sign-in destination handling.
 *
 * `next` comes from the URL, so it is attacker-controlled. Anything that is not
 * an internal path could be used as an open redirect, so callers must pass the
 * value through `safeNext` rather than trusting it. Prefixes are an allowlist
 * rather than a denylist: a destination we have not explicitly permitted falls
 * back to the caller's default.
 */

/** Paths a worker may be sent to after signing in. */
const STAFF_PREFIXES = ['/staff', '/manager'];

/** Paths an owner may be sent to after signing in. */
const OWNER_PREFIXES = ['/owner'];

/** Paths a customer may be sent to after signing in: any restaurant storefront. */
const CUSTOMER_PREFIXES = ['/r'];

function isSafePath(value: string): boolean {
  // Reject absolute URLs ("https://evil.com"), protocol-relative URLs
  // ("//evil.com") and anything containing a backslash, which some browsers
  // normalise into a path separator and would turn into "//evil.com".
  if (!value.startsWith('/')) return false;
  if (value.startsWith('//')) return false;
  if (value.includes('\\')) return false;
  return true;
}

function matchesPrefix(path: string, prefixes: string[]): boolean {
  const [pathname] = path.split(/[?#]/);
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Returns `next` when it is a safe internal path under one of `prefixes`,
 * otherwise `fallback`. Always returns something safe to pass to `router.replace`.
 */
export function safeNext(next: string | null | undefined, prefixes: string[], fallback: string): string {
  if (!next) return fallback;
  if (!isSafePath(next)) return fallback;
  if (!matchesPrefix(next, prefixes)) return fallback;
  return next;
}

/** Destination after a worker signs in: the page they were blocked from, else their board. */
export function staffNext(next: string | null | undefined, fallback = '/staff'): string {
  return safeNext(next, STAFF_PREFIXES, fallback);
}

/** Destination after an owner signs in. */
export function ownerNext(next: string | null | undefined, fallback = '/owner'): string {
  return safeNext(next, OWNER_PREFIXES, fallback);
}

/** Destination after a customer signs in: the storefront page they were blocked from. */
export function customerNext(next: string | null | undefined, fallback = '/'): string {
  return safeNext(next, CUSTOMER_PREFIXES, fallback);
}
