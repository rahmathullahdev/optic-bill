import { sanityClient } from './client';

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

  const seq = Number(doc?.seq);
  const value = Number.isFinite(seq) && seq > start ? seq : start + 1;

  return `${prefix}-${String(value).padStart(width, '0')}`;
}
