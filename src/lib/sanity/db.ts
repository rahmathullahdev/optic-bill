import { seriesPrefix } from './prefix';
import { randomUUID } from 'crypto';
import type { Patch, Transaction } from '@sanity/client';
import { sanityClient } from './client';
import { noteWrite } from '@/lib/server/write-signal';
import { remember } from '@/lib/server/memo';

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

    // The document id first: an indexed lookup, a fraction of the time of the natural-key search below.
    const byId = await sanityClient.fetch(`*[_type == "${type}" && _id == $id][0]`, { id: String(id) });
    if (byId) return formatDoc<T>(byId);
    const query = `*[_type == "${type}" && (id == $id || sku == $id || customerCode == $id || invoiceNumber == $id)][0]`;
    const doc = await sanityClient.fetch(query, { id: String(id) });

    return doc ? formatDoc<T>(doc) : null;
  }

  /**
   * `fetchAll` for a read that many requests repeat (reports, summaries, lists joined for names): the answer is
   * kept on this instance for `ttlMs` and dropped after any write here (lib/server/memo). Each caller gets its own
   * copy. Not for a read that decides a write (a duplicate check), which must see the latest data.
   */
  static async fetchAllCached<T = any>(type: string, filterQuery: string = '', params: Record<string, any> = {}, ttlMs = 60_000): Promise<T[]> {
    const key = `all|${type}|${filterQuery}|${JSON.stringify(params)}`;
    const docs = await remember(key, ttlMs, () => SanityStore.fetchAll<T>(type, filterQuery, params));
    return structuredClone(docs);
  }

  /**
   * Several documents by id in one round trip (same natural keys as
   * `fetchOne`). Missing ids are simply absent from the result; the caller
   * decides whether that is an error.
   */
  static async fetchMany<T = any>(type: string, ids: (string | number)[]): Promise<T[]> {
    const keys = Array.from(new Set(ids.map((v) => String(v ?? '').trim()).filter(Boolean)));
    if (!keys.length) return [];
    // Document ids first (indexed); only what is still missing is searched by its natural keys.
    const byId: any[] = await sanityClient.fetch(`*[_type == "${type}" && _id in $ids]`, { ids: keys });
    const found = new Set(byId.map((d) => String(d._id)));
    const rest = keys.filter((k) => !found.has(k));
    const more: any[] = rest.length ? await sanityClient.fetch(`*[_type == "${type}" && (id in $ids || sku in $ids)]`, { ids: rest }) : [];
    return formatDoc<T[]>([...byId, ...more]);
  }

  static async findWhere<T = any>(type: string, filterQuery: string, params: Record<string, any> = {}): Promise<T | null> {
    const query = `*[_type == "${type}" && ${filterQuery}][0]`;
    const doc = await sanityClient.fetch(query, params);
    return doc ? formatDoc<T>(doc) : null;
  }

  /** A document ready to be created, with a fresh `_id` so it can be referenced before it is saved. */
  static newDoc(type: string, data: Record<string, any>): Record<string, any> & { _id: string; _type: string } {
    const now = new Date().toISOString();
    return {
      _id: data._id || randomUUID().replace(/-/g, ''),
      _type: type,
      ...data,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    };
  }

  static async create<T = any>(type: string, data: Record<string, any>): Promise<T> {
    const created = await sanityClient.create(SanityStore.newDoc(type, data));
    noteWrite();
    return formatDoc<T>(created);
  }

  /**
   * Several writes in one atomic request. Every Sanity mutation costs about a
   * second end to end, so a flow that writes many documents (checkout: stock,
   * movements, invoice, lab jobs, customer) should build one transaction with
   * `newDoc` + `tx.create` / `tx.patch` and commit once.
   */
  static transaction() {
    const tx = sanityClient.transaction();
    // Counted as a write once it is committed (lib/server/write-signal).
    const commit = tx.commit.bind(tx) as (...args: unknown[]) => Promise<unknown>;
    (tx as unknown as { commit: (...args: unknown[]) => Promise<unknown> }).commit = async (...args: unknown[]) => {
      try {
        return await commit(...args);
      } finally {
        noteWrite();
      }
    };
    return tx;
  }

  static async update<T = any>(idOrType: string, idOrData: any, maybeData?: any): Promise<T> {
    const type = typeof maybeData !== 'undefined' ? idOrType : undefined;
    let id = typeof maybeData !== 'undefined' ? idOrData : idOrType;
    const data = typeof maybeData !== 'undefined' ? maybeData : idOrData;

    const patchData = {
      ...data,
      updatedAt: new Date().toISOString(),
    };
    const apply = (docId: string) => sanityClient.patch(docId).set(patchData).commit();
    let updated: any;
    try {
      // Ids are document ids nearly everywhere, so the patch goes straight out; only a miss
      // costs the natural-key lookup (sku, customer code, invoice number).
      updated = await apply(id);
    } catch (e: any) {
      if (!type || e?.statusCode !== 404) throw e;
      const existing = await SanityStore.fetchOne(type, id);
      if (!existing?.id || existing.id === id) throw e;
      id = existing.id;
      updated = await apply(id);
    }
    noteWrite();
    return formatDoc<T>(updated);
  }

  static async delete(id: string): Promise<void> {
    await sanityClient.delete(id);
    noteWrite();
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

  // One request: the counter is made if missing and bumped in the same transaction,
  // and the shop's prefix is read meanwhile.
  const [docs, resolvedPrefix] = await Promise.all([
    (sanityClient.transaction()
      .createIfNotExists({ _id: counterId, _type: 'counter', series, seq: start })
      .patch(counterId, (p: Patch) => p.inc({ seq: 1 })) as any)
      .commit({ returnDocuments: true, visibility: 'async' }) as Promise<any[]>,
    seriesPrefix(series, prefix),
  ]);
  prefix = resolvedPrefix;
  const bumped = (docs || []).filter((d) => d?._id === counterId).map((d) => Number(d.seq)).filter(Number.isFinite);
  let seq = bumped.length ? Math.max(...bumped) : NaN;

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

/** Numbers taken from the counters' current values, to be committed with the caller's own transaction. */
export interface ReservedNumbers {
  numbers: string[][];
  /** Adds the counter moves, each guarded by the counter's revision: a 409 means someone else took numbers meanwhile. */
  guard(tx: Transaction): Transaction;
}

/**
 * Reserves numbers without a write of their own: the counters are read, the numbers worked
 * out, and `guard` moves the counters inside the caller's transaction (a revision check on
 * each). Saves one mutation per document that also writes other things. Returns null when a
 * counter is missing or sits below its series start; the caller then uses
 * allocateDocumentNumbers. On a 409 from the commit the caller reserves again and rebuilds.
 */
export async function reserveDocumentNumbers(requests: DocumentNumberRequest[]): Promise<ReservedNumbers | null> {
  const active = requests.filter((r) => r.count > 0);
  if (!active.length) return { numbers: requests.map(() => []), guard: (tx) => tx };
  const ids = active.map((r) => `counter.${r.series}`);
  const [counters, prefixes] = await Promise.all([
    sanityClient.fetch(`*[_type == "counter" && _id in $ids]{ _id, seq, "rev": _rev }`, { ids }) as Promise<{ _id: string; seq: number; rev: string }[]>,
    Promise.all(active.map((r) => seriesPrefix(r.series, r.prefix))),
  ]);
  const moves: { id: string; rev: string; end: number }[] = [];
  const numbers = requests.map((r) => {
    if (r.count <= 0) return [];
    const i = active.indexOf(r);
    const counter = counters.find((c) => c._id === ids[i]);
    const seq = Number(counter?.seq);
    if (!counter || !Number.isFinite(seq) || seq < (r.start ?? 1000)) return null;
    moves.push({ id: counter._id, rev: counter.rev, end: seq + r.count });
    return Array.from({ length: r.count }, (_, k) => `${prefixes[i]}-${String(seq + 1 + k).padStart(r.width ?? 4, '0')}`);
  });
  if (numbers.some((n) => n === null)) return null;
  return {
    numbers: numbers as string[][],
    guard: (tx) => {
      let t = tx;
      for (const m of moves) t = t.patch(m.id, (p: Patch) => p.ifRevisionId(m.rev).set({ seq: m.end }));
      return t;
    },
  };
}

export interface DocumentNumberRequest {
  series: string;
  prefix: string;
  /** How many consecutive numbers to take; 0 returns an empty list. */
  count: number;
  start?: number;
  width?: number;
}

/**
 * Allocates numbers from several series in ONE request (checkout needs an
 * invoice number and one job number per lens line). Each series' counter is
 * bumped by its count atomically and the numbers are derived from the
 * returned sequence. A counter sitting below its series start is fixed by
 * falling back to the one-at-a-time allocator.
 */
export async function allocateDocumentNumbers(requests: DocumentNumberRequest[]): Promise<string[][]> {
  const active = requests.filter((r) => r.count > 0);
  if (!active.length) return requests.map(() => []);

  let tx = sanityClient.transaction();
  for (const r of active) {
    const counterId = `counter.${r.series}`;
    tx = tx
      .createIfNotExists({ _id: counterId, _type: 'counter', series: r.series, seq: r.start ?? 1000 })
      .patch(counterId, (p: Patch) => p.inc({ seq: r.count }));
  }
  // Nobody queries counters, so the commit need not wait for query visibility. The shop's
  // prefixes are read at the same time, not after.
  const [docs, prefixes] = await Promise.all([
    (tx as any).commit({ returnDocuments: true, visibility: 'async' }) as Promise<any[]>,
    Promise.all(active.map((r) => seriesPrefix(r.series, r.prefix))),
  ]);

  return Promise.all(
    requests.map(async (r) => {
      if (r.count <= 0) return [];
      const start = r.start ?? 1000;
      const width = r.width ?? 4;
      // The response may list the counter once per mutation; the highest value is the one after the increment.
      const end = Math.max(...docs.filter((d) => d?._id === `counter.${r.series}`).map((d) => Number(d.seq)));
      const first = end - r.count + 1;
      if (!Number.isFinite(end) || first <= start) {
        const out: string[] = [];
        for (let i = 0; i < r.count; i++) out.push(await nextDocumentNumber(r.series, r.prefix, start, width));
        return out;
      }
      const prefix = prefixes[active.indexOf(r)];
      return Array.from({ length: r.count }, (_, i) => `${prefix}-${String(first + i).padStart(width, '0')}`);
    })
  );
}
