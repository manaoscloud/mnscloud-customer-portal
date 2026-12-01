const INTERNAL_ORIGIN = 'https://portal.invalid';
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const LOGIN_ROUTE = /^\/auth\/login(?:\/|$)/i;

export const DEFAULT_RETURN_URL = '/dashboard';

/**
 * Accepts only internal Angular router URLs (leading `/`), rejecting external origins,
 * protocol-relative or backslash forms, control characters, and `/auth/login` loops.
 * Returns the original string verbatim so opaque query values are neither decoded nor re-encoded.
 */
export function sanitizeReturnUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || !value) return null;
  if (value !== value.trim() || CONTROL_CHARS.test(value)) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;

  let parsed: URL;
  try {
    parsed = new URL(value, INTERNAL_ORIGIN);
  } catch {
    return null;
  }

  if (parsed.origin !== INTERNAL_ORIGIN || parsed.username || parsed.password) return null;
  if (LOGIN_ROUTE.test(parsed.pathname)) return null;

  return value;
}

/** Resolves a return URL to a safe internal route, falling back to `/dashboard`. */
export function resolveReturnUrl(
  value: string | null | undefined,
  fallback = DEFAULT_RETURN_URL,
): string {
  return sanitizeReturnUrl(value) ?? fallback;
}

/**
 * Extracts the internal router URL relative to `baseUri` (supporting root `/` and subpath
 * base hrefs such as `/customer-portal/`) and validates it for use as a login `returnUrl`.
 */
export function extractInternalReturnUrl(baseUri: string, currentHref: string): string | null {
  let base: URL;
  let current: URL;
  try {
    base = new URL(baseUri);
    current = new URL(currentHref, base);
  } catch {
    return null;
  }

  if (current.origin !== base.origin) return null;

  const basePath = base.pathname.replace(/\/+$/, '');
  let internalPath: string;
  if (!basePath) {
    internalPath = current.pathname || '/';
  } else if (current.pathname === basePath) {
    internalPath = '/';
  } else if (current.pathname.startsWith(`${basePath}/`)) {
    internalPath = current.pathname.slice(basePath.length);
  } else {
    return null;
  }

  return sanitizeReturnUrl(`${internalPath}${current.search}${current.hash}`);
}

/** Builds a full login URL relative to `baseUri`, attaching a validated `returnUrl` when present. */
export function buildLoginRedirectUrl(baseUri: string, currentHref: string): string {
  const loginUrl = new URL('auth/login', baseUri);
  const returnUrl = extractInternalReturnUrl(baseUri, currentHref);
  if (returnUrl) {
    loginUrl.searchParams.set('returnUrl', returnUrl);
  }
  return loginUrl.toString();
}
