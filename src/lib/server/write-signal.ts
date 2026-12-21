/**
 * Counts the writes this server instance has made to the database, so a server-side cache (lib/accounts/books
 * loadBooks) can tell whether what it holds predates a write. Every write goes through lib/sanity/db, which calls
 * noteWrite(). Another instance's writes are not seen here: caches that use this must also expire by time.
 */
let version = 0;

export function noteWrite(): void {
  version++;
}

export function writeVersion(): number {
  return version;
}
