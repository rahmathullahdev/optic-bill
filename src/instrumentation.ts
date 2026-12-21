/**
 * Runs once when the server starts, before it handles any request.
 *
 * Pages are now rendered on the server, and the screens format dates and times in the local time zone (172 places,
 * plus date-fns). The live server runs in UTC, so a bill made at 1 am IST would show yesterday's date in the HTML and
 * then change when the browser took over (a hydration error). Running the server on the shop's time zone makes both
 * agree. Server code that computes calendar days already uses a fixed +05:30 (lib/dates.ts), so it is unaffected.
 * Node picks up a change to process.env.TZ at once, Intl included.
 */
export function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    process.env.TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  }
}
