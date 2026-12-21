/** Cookies the browser writes for the server to read while rendering a page (see lib/server/session). Browser only. */

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
}

/** Writes the cookie for a year; an empty value removes it. Session-only cookies pass `session: true`. */
export function writeCookie(name: string, value: string | null, opts: { session?: boolean } = {}): void {
  if (typeof document === "undefined") return;
  if (!value) {
    document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
    return;
  }
  const age = opts.session ? "" : "; max-age=31536000";
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/${age}; samesite=lax`;
}
