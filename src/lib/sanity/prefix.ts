import { sanityClient } from './client';
import { NUMBER_SERIES } from '@/lib/settings/shop';

/** The shop's own prefix for a number series, or the built-in one. */
export async function seriesPrefix(series: string, fallback: string): Promise<string> {
  const known = NUMBER_SERIES.find((s) => s.series === series);
  if (!known) return fallback;
  const prefixes: Record<string, string> | null = await sanityClient.fetch('*[_type == "settings"][0].numberPrefixes');
  return prefixes?.[known.key] || fallback;
}
