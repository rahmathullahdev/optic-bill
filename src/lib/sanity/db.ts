import { sanityClient } from './client';

// Helper to normalize Sanity documents so `_id` is exposed as `id`
export function formatDoc<T = any>(doc: any): T {
  if (!doc) return doc;
  if (Array.isArray(doc)) {
    return doc.map(formatDoc) as any;
  }
  const { _id, _type, _createdAt, _updatedAt, _rev, ...rest } = doc;
  const resolvedId = _id || rest.id;
  return {
    ...rest,
    _id: resolvedId,
    id: resolvedId,
    createdAt: _createdAt || rest.createdAt || new Date().toISOString(),
    updatedAt: _updatedAt || rest.updatedAt || new Date().toISOString(),
  };
}

export class SanityStore {
  static async fetchAll<T = any>(type: string, filterQuery: string = '', params: Record<string, any> = {}): Promise<T[]> {
    const query = `*[_type == "${type}" ${filterQuery ? '&& ' + filterQuery : ''}] | order(_createdAt desc)`;
    const docs = await sanityClient.fetch(query, params);
    return formatDoc<T[]>(docs);
  }

  /**
   * One round trip for a page of documents plus the total count of the
   * filtered set. `orderClause` is a full GROQ `order(...)` expression and
   * `slice` a `[from...to]` range (empty = everything). Optional `projection`
   * limits the returned fields (e.g. `{name, stockQuantity}`).
   */
  static async fetchPaged<T = any>(
    type: string,
    filterQuery: string,
    params: Record<string, any>,
    orderClause: string,
    slice: string,
    projection = ''
  ): Promise<{ data: T[]; total: number }> {
    const base = `*[_type == "${type}" ${filterQuery ? '&& ' + filterQuery : ''}]`;
    const query = `{ "total": count(${base}), "data": ${base} | ${orderClause} ${slice} ${projection} }`;
    const result = await sanityClient.fetch(query, params);
    return { data: formatDoc<T[]>(result?.data || []), total: Number(result?.total) || 0 };
  }

  /**
   * Looks a document up by one of its natural keys.
   *
   * Returns `null` when there is no match. It must NOT fall back to "some other
   * document": a miss has to surface as a 404, otherwise a mistyped or guessed
   * id silently renders another customer's address, another patient's eye
   * prescription, or voids/patches the wrong invoice.
   */
  static async fetchOne<T = any>(type: string, id: string): Promise<T | null> {
    if (id === null || id === undefined || String(id).trim() === '') return null;

    const query = `*[_type == "${type}" && (_id == $id || id == $id || sku == $id || customerCode == $id || invoiceNumber == $id)][0]`;
    const doc = await sanityClient.fetch(query, { id: String(id) });

    return doc ? formatDoc<T>(doc) : null;
  }

  static async findWhere<T = any>(type: string, filterQuery: string, params: Record<string, any> = {}): Promise<T | null> {
    const query = `*[_type == "${type}" && ${filterQuery}][0]`;
    const doc = await sanityClient.fetch(query, params);
    return doc ? formatDoc<T>(doc) : null;
  }

  static async create<T = any>(type: string, data: Record<string, any>): Promise<T> {
    const doc = {
      _type: type,
      ...data,
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: data.updatedAt || new Date().toISOString(),
    };
    const created = await sanityClient.create(doc);
    return formatDoc<T>(created);
  }

  static async update<T = any>(idOrType: string, idOrData: any, maybeData?: any): Promise<T> {
    const type = typeof maybeData !== 'undefined' ? idOrType : undefined;
    let id = typeof maybeData !== 'undefined' ? idOrData : idOrType;
    const data = typeof maybeData !== 'undefined' ? maybeData : idOrData;

    if (type && id) {
      const existing = await SanityStore.fetchOne(type, id);
      if (existing?.id) {
        id = existing.id;
      }
    }

    const patchData = {
      ...data,
      updatedAt: new Date().toISOString(),
    };
    const updated = await sanityClient.patch(id).set(patchData).commit();
    return formatDoc<T>(updated);
  }

  static async delete(id: string): Promise<void> {
    await sanityClient.delete(id);
  }
}

/**
 * Allocates a gapless, collision-free document number.
 *
 * Uses a single counter document per series and Sanity's atomic `inc`.
 * `createIfNotExists` ensures the counter exists; patching a non-existent
 * document would fail in Sanity.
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

  let seq = Number(doc?.seq);

  // A counter can sit below the series start (e.g. seeded with a small
  // value, or the start was raised later). Falling back to `start + 1`
  // without moving the counter would hand out the same number on every
  // call, so bring the counter up to the start and continue from there.
  if (!Number.isFinite(seq) || seq <= start) {
    const fixed: any = await sanityClient
      .patch(counterId)
      .set({ seq: start + 1 })
      .commit();
    seq = Number(fixed?.seq);
    if (!Number.isFinite(seq) || seq <= start) seq = start + 1;
  }

  return `${prefix}-${String(seq).padStart(width, '0')}`;
}
