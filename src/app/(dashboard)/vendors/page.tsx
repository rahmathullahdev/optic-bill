"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { PageContainer } from "@/components/layout/PageContainer";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Users, Upload, Search, X, Wallet } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { StockPagination } from "@/components/inventory/StockPagination";
import { formatCurrency } from "@/lib/utils";
import { RecordVendorPaymentDialog } from "@/components/vendors/RecordVendorPaymentDialog";
import { ApiVendor } from "@/services/vendor.service";

export default function VendorsPage() {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const query = useMemo(() => `/vendors?withBalance=1${debounced.trim() ? `&search=${encodeURIComponent(debounced.trim())}` : ""}`, [debounced]);
  const { data: response, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[] }>(query, { instant: true });
  const vendors = useMemo(() => [...(response?.data || [])].sort((a, b) => (Number(b.payable) || 0) - (Number(a.payable) || 0) || String(a.name || "").localeCompare(String(b.name || ""))), [response]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [payFor, setPayFor] = useState<ApiVendor | null>(null);

  const totalPages = Math.max(1, Math.ceil(vendors.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = vendors.slice((safePage - 1) * pageSize, safePage * pageSize);
  const totalPayable = vendors.reduce((s, v) => s + Math.max(0, Number(v.payable) || 0), 0);
  const th = "px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider";

  return (
    <PageContainer
      title="Vendors"
      description={`Suppliers and labs, with what is still owed to each (total payable ${formatCurrency(totalPayable)}).`}
      action={
        <>
          <Button variant="outline" asChild>
            <Link href="/vendors/import"><Upload className="mr-2 h-4 w-4" />Import</Link>
          </Button>
          <Button asChild><Link href="/vendors/new">Add Vendor</Link></Button>
        </>
      }
    >
      <div className="relative mb-4 max-w-md">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search name, contact, phone, GST or code" className="pl-8" value={search} onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }} data-testid="vendors-search" />
        {search && <Button variant="ghost" size="icon" className="absolute right-1 top-1 h-7 w-7 text-muted-foreground" onClick={() => setSearch("")}><X className="h-4 w-4" /></Button>}
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground py-8 text-center">Loading vendors...</div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">Failed to load vendors.</div>
      ) : vendors.length === 0 ? (
        search ? (
          <EmptyState title="No suppliers match" description="Try another name, phone or GST number." icon={Search} />
        ) : (
          <EmptyState title="No Vendors Found" description="You haven't added any lab suppliers yet." actionLabel="Add Vendor" actionHref="/vendors/new" icon={Users} />
        )
      ) : (
        <div className="border rounded-md shadow-sm overflow-x-auto">
          <table className="min-w-full divide-y divide-border">
            <thead className="bg-muted">
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Contact</th>
                <th className={th}>Phone</th>
                <th className={th}>GST</th>
                <th className={`${th} text-right`}>Purchases</th>
                <th className={`${th} text-right`}>Paid</th>
                <th className={`${th} text-right`}>Payable</th>
                <th className={`${th} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-card divide-y divide-border">
              {paginated.map((vendor) => {
                const payable = Number(vendor.payable) || 0;
                return (
                  <tr key={vendor.id} className="hover:bg-muted/30" data-testid="vendor-row">
                    <td className="px-4 py-3 min-w-44 whitespace-normal text-sm font-medium">
                      <RecordLink href={`/vendors/${encodeURIComponent(vendor.id)}`} className="hover:underline">{vendor.name || vendor.companyName}</RecordLink>
                      {vendor.code && <div className="text-xs text-muted-foreground font-mono">{vendor.code}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm">{vendor.contactPerson || "-"}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-muted-foreground">{vendor.phone || "-"}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-mono text-muted-foreground">{vendor.gstNumber || "-"}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right font-mono">{formatCurrency(Number(vendor.purchasesTotal) || 0)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right font-mono">{formatCurrency(Number(vendor.paidTotal) || 0)}</td>
                    <td className={`px-4 py-3 whitespace-nowrap text-sm text-right font-mono font-semibold ${payable > 0 ? "text-amber-700" : payable < 0 ? "text-emerald-700" : ""}`} data-testid="vendor-payable">
                      {payable < 0 ? `Adv ${formatCurrency(-payable)}` : formatCurrency(payable)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right space-x-2">
                      <Button size="sm" variant="outline" asChild><RecordLink href={`/vendors/${encodeURIComponent(vendor.id)}`}>Ledger</RecordLink></Button>
                      <Button size="sm" onClick={() => setPayFor({ ...vendor, id: String(vendor.id), name: vendor.name || vendor.companyName })} data-testid="vendor-pay"><Wallet className="h-3.5 w-3.5 mr-1" />Pay</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <StockPagination currentPage={safePage} totalPages={totalPages} pageSize={pageSize} totalItems={vendors.length} onPageChange={setCurrentPage} onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }} />
        </div>
      )}

      {payFor && <RecordVendorPaymentDialog open={!!payFor} onOpenChange={(o) => !o && setPayFor(null)} vendor={payFor} onSaved={refetch} />}
    </PageContainer>
  );
}
