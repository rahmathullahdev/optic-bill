const DAY = 86_400_000;

/** A stored birthday or anniversary as month and day; dates are saved at midnight UTC. */
function monthDay(value: unknown): [number, number] | null {
  const d = new Date(String(value || ''));
  return value && !Number.isNaN(d.getTime()) ? [d.getUTCMonth(), d.getUTCDate()] : null;
}

/**
 * Customers whose date falls in a month (`?month=1-12`) or between two days
 * (`?from=YYYY-MM-DD&to=YYYY-MM-DD`, at most a year, may cross new year).
 */
export function celebrating<T>(customers: T[], read: (c: T) => unknown, params: URLSearchParams): T[] {
  const from = params.get('from');
  const to = params.get('to') || from;
  if (from && to) {
    const start = Date.parse(`${from}T00:00:00Z`);
    const end = Math.min(Date.parse(`${to}T00:00:00Z`), start + 365 * DAY);
    if (Number.isNaN(start) || Number.isNaN(end)) return [];
    const days = new Set<string>();
    for (let t = start; t <= end; t += DAY) { const d = new Date(t); days.add(`${d.getUTCMonth()}-${d.getUTCDate()}`); }
    return customers.filter((c) => { const md = monthDay(read(c)); return !!md && days.has(md.join('-')); });
  }
  const month = parseInt(params.get('month') || '', 10) || new Date().getMonth() + 1;
  return customers.filter((c) => monthDay(read(c))?.[0] === month - 1);
}
