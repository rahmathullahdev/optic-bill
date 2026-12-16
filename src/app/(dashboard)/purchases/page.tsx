"use client";

import { useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Plus, Download, Grid3X3, ShoppingBag, Pencil } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import Link from "next/link";
import { useFetch } from "@/hooks/useApi";
import { LensGridModal } from "@/components/purchases/LensGridModal";
import { StockPagination } from "@/components/inventory/StockPagination";
import { exportToCSV } from "@/lib/export";
import { toast } from "sonner";

export default function PurchasesHistoryPage() {
  const { data: response, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[] }>("/purchases");
  const { data: vendorsRes } = useFetch<{ success: boolean; data: any[] }>("/vendors");
  const purchases = response?.data || [];
  const vendors = vendorsRes?.data || [];
  const vendorNameMap = Object.fromEntries(vendors.map((v: any) => [String(v.id), v.name || v.companyName || String(v.id)]));

  const [lensGridPurchaseId, setLensGridPurchaseId] = useState<string | number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const totalPages = Math.max(1, Math.ceil(purchases.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPurchases = purchases.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleExport = () => {
    if (purchases.length === 0) {
      toast.info("No purchase bills to export");
      return;
    }
    const rows = purchases.map((p: any) => ({
      billNumber: p.billNumber || p.purchaseOrderNumber || "Draft",
      supplier: p.vendorName || p.supplierName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || p.vendorId || p.supplierId || "—",
      date: new Date(p.purchaseDate || p.createdAt).toLocaleDateString(),
      status: p.status || "COMPLETED",
      netAmountRupees: (Number(p.netAmount ?? p.totalAmount ?? 0) / 100).toFixed(2),
    }));
    exportToCSV(
      rows,
      [
        { header: "Bill / PO No", key: "billNumber" },
        { header: "Supplier", key: "supplier" },
        { header: "Date", key: "date" },
        { header: "Status", key: "status" },
        { header: "Total (INR)", key: "netAmountRupees" },
      ],
      `purchases_export_${new Date().toISOString().split("T")[0]}`
    );
    toast.success("Purchase bills exported");
  };

  const STATUS_STYLE: Record<string, string> = {
    COMPLETED:            "bg-green-500/10 text-green-700 border-green-500/30",
    PENDING_CONFIRMATION: "bg-yellow-500/10 text-yellow-700 border-yellow-500/30",
    DRAFT:                "bg-muted text-muted-foreground border-border",
    CANCELLED:            "bg-destructive/10 text-destructive border-destructive/20",
  };

  return (
    <PageContainer
      title="Purchase Bills"
      description={`Manage incoming stock, challans, and invoices (${purchases.length} record${purchases.length === 1 ? "" : "s"}).`}
      action={
        <>
          <Button variant="outline" onClick={handleExport}>
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
          <Button asChild>
            <Link href="/purchases/new">
              <Plus className="mr-2 h-4 w-4" />
              New Purchase
            </Link>
          </Button>
        </>
      }
    >

      {isLoading ? (
        <div className="text-muted-foreground text-sm py-8 text-center">Loading purchases…</div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">Failed to load purchases.</div>
      ) : purchases.length === 0 ? (
        <EmptyState
          title="No Purchases Found"
          description="You haven't recorded any purchases yet."
          actionLabel="Create Purchase"
          actionHref="/purchases/new"
          icon={Plus}
        />
      ) : (
        <div className="rounded-xl border border-border overflow-x-auto shadow-sm">
          <table className="min-w-full divide-y divide-border">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Bill No</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Supplier</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-card divide-y divide-border">
              {paginatedPurchases.map((purchase) => (
                <tr key={purchase.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-sm font-medium font-mono">
                    {purchase.billNumber || purchase.purchaseOrderNumber || <span className="text-muted-foreground italic">Draft</span>}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {purchase.vendorName || purchase.supplierName || vendorNameMap[String(purchase.vendorId || purchase.supplierId || "")] || (purchase.supplierId ? `Supplier #${purchase.supplierId}` : "—")}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {new Date(purchase.purchaseDate || purchase.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[purchase.status] || "bg-muted text-muted-foreground border-border"}`}>
                      {purchase.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-right font-mono">
                    ₹{(Number(purchase.netAmount ?? purchase.totalAmount ?? 0) / 100).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {String(purchase.status || "").toUpperCase() === "DRAFT" && (
                      <Button variant="secondary" size="sm" className="text-xs gap-1.5" asChild>
                        <Link href={`/purchases/new?draft=${encodeURIComponent(String(purchase.id))}`}>
                          <Pencil className="h-3.5 w-3.5" />
                          Resume
                        </Link>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5"
                      onClick={() => setLensGridPurchaseId(purchase.id)}
                      title="Open Lens Power Grid to bulk-add Rx lenses"
                    >
                      <Grid3X3 className="h-3.5 w-3.5" />
                      Lens Grid
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <StockPagination
            currentPage={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={purchases.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
          />
        </div>
      )}

      {/* Lens Grid Modal */}
      {lensGridPurchaseId !== null && (
        <LensGridModal
          purchaseId={lensGridPurchaseId}
          isOpen={true}
          onClose={() => setLensGridPurchaseId(null)}
          onSuccess={() => refetch()}
        />
      )}
    </PageContainer>
  );
}
