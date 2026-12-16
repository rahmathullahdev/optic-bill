/** Goods received on a delivery challan whose tax invoice has not come yet. */
export function isPendingChallan(p: any): boolean {
  const status = String(p.status || "COMPLETED").toUpperCase();
  return Boolean(String(p.challanNumber || "").trim()) && !String(p.billNumber || "").trim() && !["DRAFT", "CANCELLED"].includes(status);
}
