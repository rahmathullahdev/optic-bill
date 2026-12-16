/** Reading stock per branch. No server code here, so screens can use it too. */
export const IN_TRANSIT = 'in_transit';

export interface StockPlace { id: string; stockKey: string | null }

export const stockOf = (product: any): number => Number(product?.stockQuantity ?? product?.stock ?? 0) || 0;
export const branchShare = (product: any, key: string) => Number(product?.branchStock?.[key]) || 0;
export const inTransit = (product: any) => branchShare(product, IN_TRANSIT);

/** Stock at one branch; the whole shop's when there are no branches. The main branch has whatever the others do not. */
export function stockAt(product: any, { branch, all }: { branch: StockPlace | null; all: StockPlace[] }): number {
  if (!branch) return stockOf(product);
  if (branch.stockKey) return branchShare(product, branch.stockKey);
  return stockOf(product) - all.reduce((s, b) => s + (b.stockKey ? branchShare(product, b.stockKey) : 0), 0) - inTransit(product);
}
