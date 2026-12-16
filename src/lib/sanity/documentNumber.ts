import { sanityClient } from './client';
import { seriesPrefix } from './prefix';

/**
 * Allocates a gapless, collision-free document number.
 *
 * Uses a single counter document per series and Sanity's atomic `inc`, which
 * returns the post-increment value. Deriving the number from a document count
 * (the previous approach) collides after any deletion and races under
 * concurrent checkouts.
 */
export async function nextDocumentNumber(
  series: string,
  prefix: string,
  start = 1000,
  width = 4
): Promise<string> {
  prefix = await seriesPrefix(series, prefix);
  const counterId = `counter.${series}`;

  await sanityClient.createIfNotExists({
    _id: counterId,
    _type: 'counter',
    series,
    seq: start,
  });

  const doc: any = await sanityClient
    .patch(counterId)
    .inc({ seq: 1 })
    .commit();

  let seq = Number(doc?.seq);
  if (!Number.isFinite(seq) || seq <= start) {
    // A legacy counter document (seeded below the series start) would otherwise
    // hand out `start + 1` forever; move it onto the series range once.
    seq = start + 1;
    await sanityClient.patch(counterId).set({ seq, series }).commit();
  }

  return `${prefix}-${String(seq).padStart(width, '0')}`;
}
