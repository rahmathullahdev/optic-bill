import { endOfDay, parseDay, startOfDay } from '@/lib/dates';

const cell = (value: unknown) => {
  const s = String(value ?? '');
  // A name starting with = + - @ would run as a formula in Excel; a plain number is left alone.
  const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Paise as plain rupees, so Excel can add them up. */
export const rupees = (paise: unknown) => ((Number(paise) || 0) / 100).toFixed(2);

/** A CSV download. The first characters tell Excel it is UTF-8, so names in any language show properly. */
export function csvResponse(headers: string[], rows: unknown[][], filename: string): Response {
  const body = [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  return new Response(`﻿${body}`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` } });
}

/** Keeps records dated between ?startDate and ?endDate; everything when neither is given. */
export function datedBetween(req: Request): (value: unknown) => boolean {
  const { searchParams } = new URL(req.url);
  const from = searchParams.get('startDate');
  const to = searchParams.get('endDate') || from;
  if (!from && !to) return () => true;
  const start = from ? startOfDay(parseDay(from)).getTime() : -Infinity;
  const end = to ? endOfDay(parseDay(to)).getTime() : Infinity;
  return (value) => { const t = new Date(String(value || '')).getTime(); return t >= start && t <= end; };
}
