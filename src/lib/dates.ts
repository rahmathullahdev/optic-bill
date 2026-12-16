/**
 * Calendar days as the shop sees them. The live server runs in UTC, so using
 * the server's own midnight would put the early hours of a day in the day
 * before and make "today" span two days. India has no daylight saving, so a
 * fixed offset is exact.
 */
const OFFSET = '+05:30';
const OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD of a moment, in shop time. */
export function dayKey(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** YYYY-MM of a moment, in shop time. */
export const monthKey = (date: Date): string => dayKey(date).slice(0, 7);

export function startOfDay(d: Date): Date {
  return new Date(`${dayKey(d)}T00:00:00${OFFSET}`);
}

export function endOfDay(d: Date): Date {
  return new Date(startOfDay(d).getTime() + MS_PER_DAY - 1);
}

/** Reads YYYY-MM-DD as that day in the shop; anything else as a full timestamp. */
export function parseDay(raw: string): Date {
  const text = raw.trim();
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00${OFFSET}` : text);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}
