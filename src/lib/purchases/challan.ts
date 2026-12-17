import { tracksInventory } from "@/lib/products/product-type";

/** Goods received on a delivery challan whose tax invoice has not come yet. */
export function isPendingChallan(p: any): boolean {
  const status = String(p.status || "COMPLETED").toUpperCase();
  return Boolean(String(p.challanNumber || "").trim()) && !String(p.billNumber || "").trim() && !["DRAFT", "CANCELLED"].includes(status);
}

export interface ChallanLine { productId: string; name: string; categoryId: string; quantity: number; value: number; sold: number }

const isReceived = (p: any) => !["DRAFT", "CANCELLED"].includes(String(p.status || "COMPLETED").toUpperCase());
const receivedAt = (p: any) => String(p.createdAt || p.purchaseDate || "");
/** Pieces of each product on a bill, or on a return against it; a box counts as the pieces inside it. */
function piecesOf(doc: any, bill: any = doc): Map<string, number> {
  const list = (d: any): any[] => (Array.isArray(d?.items) ? d.items : []);
  const inside = new Map(list(bill).map((i) => [String(i.productId), Number(i.unitFactor) || 1]));
  const out = new Map<string, number>();
  for (const i of list(doc)) out.set(String(i.productId), (out.get(String(i.productId)) || 0) + (Number(i.quantity) || 0) * (inside.get(String(i.productId)) || 1));
  return out;
}

/**
 * The lines of each pending challan, with how many pieces of it are already
 * sold. Goods carry no mark of the challan they came on, so it is worked out
 * from the stock left, taking the oldest goods as sold first.
 */
export function challanLines(challans: any[], all: { purchases: any[]; returns: any[]; products: any[] }): Map<string, ChallanLine[]> {
  const productById = new Map(all.products.map((p) => [String(p.id), p]));
  const billById = new Map(all.purchases.map((p) => [String(p.id), p]));
  const kept = new Map<string, Map<string, number>>();
  for (const p of all.purchases.filter(isReceived)) kept.set(String(p.id), piecesOf(p));
  for (const r of all.returns) {
    const pieces = kept.get(String(r.purchaseId));
    if (pieces) piecesOf(r, billById.get(String(r.purchaseId))).forEach((n, id) => pieces.set(id, Math.max(0, (pieces.get(id) || 0) - n)));
  }
  return new Map(challans.map((c) => {
    const later = all.purchases.filter((p) => kept.has(String(p.id)) && receivedAt(p) > receivedAt(c));
    const mine = kept.get(String(c.id)) || new Map<string, number>();
    const names = new Map<string, any>();
    for (const i of Array.isArray(c.items) ? c.items : []) {
      const id = String(i.productId);
      names.set(id, { name: names.get(id)?.name || i.productName, value: (names.get(id)?.value || 0) + (Number(i.totalCost) || (Number(i.quantity) || 0) * (Number(i.unitCost) || 0)) });
    }
    return [String(c.id), [...names].map(([productId, { name, value }]): ChallanLine => {
      const product = productById.get(productId);
      const quantity = mine.get(productId) || 0;
      const newer = later.reduce((s, p) => s + (kept.get(String(p.id))?.get(productId) || 0), 0);
      const stock = Number(product?.stockQuantity ?? product?.stock ?? 0) || 0;
      const left = Math.min(quantity, Math.max(0, stock - newer));
      return { productId, name: name || product?.name || "Product", categoryId: String(product?.categoryId || ""), quantity, value, sold: product && tracksInventory(product) ? quantity - left : 0 };
    })];
  }));
}
