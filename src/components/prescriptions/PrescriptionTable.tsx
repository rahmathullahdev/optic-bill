"use client";
import { useState } from "react";
import { flexRender, getCoreRowModel, useReactTable, getPaginationRowModel, getSortedRowModel, SortingState, getFilteredRowModel, ColumnDef } from "@tanstack/react-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Prescription } from "@/types/prescription";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { MoreHorizontal, Search, Printer, Eye, Edit, Trash2, ShoppingCart, StickyNote, FileText, MessageCircle, CreditCard } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFetch } from "@/hooks/useApi";
import { prescriptionMessage, whatsappLink } from "@/lib/whatsapp";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { getColumnLabel, handleRowClick } from "@/lib/table-utils";
import { DataTablePagination } from "@/components/tables/DataTablePagination";
import { PrescriptionService } from "@/services/prescription.service";
import { useAuth } from "@/lib/auth-context";
import { powerSummary, primaryTest } from "@/lib/prescriptions/power";

interface PrescriptionTableProps {
  data: Prescription[];
  /** Called after a row is deleted so the parent can drop it. */
  onDeleted?: (id: string) => void;
  /** Hide the built-in search box when the page provides its own filters. */
  hideSearch?: boolean;
}

export function PrescriptionTable({ data, onDeleted, hideSearch }: PrescriptionTableProps) {
  const router = useRouter();
  const { user } = useAuth();
  const canDelete = user?.role === "ADMIN";
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Prescription | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notesFor, setNotesFor] = useState<Prescription | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const { data: settingsRes } = useFetch<{ data: { businessName?: string; phone?: string } }>("/settings");
  const printUrl = (ids: string[], type: string) => `/prescriptions/print?ids=${encodeURIComponent(ids.join(","))}&type=${type}`;
  // Only what is still listed can be printed, so a changed search never prints hidden rows.
  const picked = selected.filter((id) => data.some((r) => r.id === id));

  const sendWhatsApp = (rx: Prescription) => {
    const link = whatsappLink(rx.customerPhone || rx.patientMobile, prescriptionMessage(rx, settingsRes?.data));
    if (link) window.open(link, "_blank", "noopener");
    else toast.error("This customer has no mobile number");
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await PrescriptionService.deletePrescription(pendingDelete.id);
      toast.success(`Prescription ${pendingDelete.prescriptionNumber || pendingDelete.id} deleted`);
      onDeleted?.(pendingDelete.id);
      setPendingDelete(null);
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not delete prescription");
    } finally {
      setDeleting(false);
    }
  };

  const columns: ColumnDef<Prescription>[] = [
    {
      id: "select",
      enableSorting: false,
      header: ({ table }) => {
        const ids = table.getRowModel().rows.map((r) => r.original.id);
        const all = ids.length > 0 && ids.every((id) => picked.includes(id));
        return <Checkbox aria-label="Select all on this page" checked={all} onCheckedChange={(on) => setSelected((prev) => (on ? Array.from(new Set([...prev, ...ids])) : prev.filter((id) => !ids.includes(id))))} />;
      },
      cell: ({ row }) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Checkbox aria-label={`Select ${row.original.prescriptionNumber || row.original.id}`} checked={picked.includes(row.original.id)} onCheckedChange={(on) => setSelected((prev) => (on ? [...prev, row.original.id] : prev.filter((id) => id !== row.original.id)))} />
        </div>
      ),
    },
    {
      accessorKey: "prescriptionNumber",
      header: "Rx ID",
      cell: ({ row }) => <div className="font-medium text-foreground uppercase font-mono">{String(row.original.prescriptionNumber || row.original.id)}</div>,
    },
    {
      id: "customer",
      accessorFn: (r) => `${r.customerName || ""} ${r.customerPhone || ""}`,
      header: "Customer",
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div>
            <div className="font-medium">{r.customerName || "Unknown"}</div>
            <div className="text-xs text-muted-foreground font-mono">{r.customerPhone || "—"}</div>
          </div>
        );
      },
    },
    {
      id: "patient",
      accessorFn: (r) => r.patientName || "",
      header: "Patient",
      cell: ({ row }) => {
        const r = row.original;
        const same = !r.isForFamilyMember || !r.patientName || r.patientName === r.customerName;
        return (
          <div>
            <div className={same ? "text-muted-foreground" : "font-medium"}>{same ? "Self" : r.patientName}</div>
            {!same && (
              <div className="text-xs text-muted-foreground">
                {[r.patientAge ? `${r.patientAge} yrs` : null, r.patientGender].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: "power",
      header: "Power (DV)",
      cell: ({ row }) => {
        const t = primaryTest(row.original.tests);
        return (
          <div className="font-mono text-xs leading-5 whitespace-nowrap">
            <div><span className="text-blue-700 font-semibold">R</span> {powerSummary(t?.rightEyeDv)}{t?.rightEyeAdd ? <span className="text-muted-foreground"> add {t.rightEyeAdd}</span> : null}</div>
            <div><span className="text-green-700 font-semibold">L</span> {powerSummary(t?.leftEyeDv)}{t?.leftEyeAdd ? <span className="text-muted-foreground"> add {t.leftEyeAdd}</span> : null}</div>
          </div>
        );
      },
    },
    {
      accessorKey: "prescriptionType",
      header: "Type",
      cell: ({ row }) => <Badge variant="outline">{row.original.prescriptionType === "CONTACT_LENS" ? "Contact lens" : "Eyewear"}</Badge>,
    },
    {
      accessorKey: "doctorName",
      header: "Doctor",
      cell: ({ row }) => <div className="text-muted-foreground">{row.original.doctorName || "—"}</div>,
    },
    {
      id: "date",
      accessorFn: (r) => r.prescriptionDate || r.createdAt,
      header: "Date",
      cell: ({ row }) => {
        const d = new Date(row.original.prescriptionDate || row.original.createdAt || Date.now());
        return <div className="text-muted-foreground whitespace-nowrap">{d.toLocaleDateString()} <span className="text-xs">{d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>;
      },
    },
    {
      id: "actions",
      cell: ({ row }) => {
        const rx = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0" data-testid="rx-row-menu"><span className="sr-only">Open menu</span><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Actions</DropdownMenuLabel>
                <DropdownMenuItem asChild><RecordLink href={`/prescriptions/${rx.id}`}><Eye className="mr-2 h-4 w-4" />View details</RecordLink></DropdownMenuItem>
                <DropdownMenuItem asChild><RecordLink href={`/prescriptions/${rx.id}/edit`}><Edit className="mr-2 h-4 w-4" />Edit Rx</RecordLink></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href={printUrl([rx.id], "rx")}><Printer className="mr-2 h-4 w-4" />Print prescription</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href={printUrl([rx.id], "report")}><FileText className="mr-2 h-4 w-4" />Medical report</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href={printUrl([rx.id], "card")}><CreditCard className="mr-2 h-4 w-4" />Print Rx card</Link></DropdownMenuItem>
                <DropdownMenuItem onClick={() => setNotesFor(rx)}><StickyNote className="mr-2 h-4 w-4" />View notes</DropdownMenuItem>
                <DropdownMenuItem onClick={() => sendWhatsApp(rx)}><MessageCircle className="mr-2 h-4 w-4" />Send on WhatsApp</DropdownMenuItem>
                <DropdownMenuItem asChild><Link href={`/orders/create?customerId=${encodeURIComponent(rx.customerId || "")}`}><ShoppingCart className="mr-2 h-4 w-4" />New invoice</Link></DropdownMenuItem>
                {canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setPendingDelete(rx)}><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  const table = useReactTable({ data, columns, getRowId: (r) => r.id, getCoreRowModel: getCoreRowModel(), getPaginationRowModel: getPaginationRowModel(), onSortingChange: setSorting, getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(), onGlobalFilterChange: setGlobalFilter, state: { sorting, globalFilter, rowSelection: Object.fromEntries(picked.map((id) => [id, true])) } });

  return (
    <div className="space-y-4">
      {!hideSearch && (
        <div className="flex items-center justify-between">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search prescriptions or patients..." value={globalFilter ?? ""} onChange={(e) => setGlobalFilter(e.target.value)} className="pl-8" />
          </div>
        </div>
      )}
      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
          <span className="font-medium">{picked.length} selected</span>
          <Button size="sm" id="rx-bulk-cards" onClick={() => router.push(printUrl(picked, "card"))}><CreditCard className="mr-2 h-4 w-4" />Print Rx cards</Button>
          <Button size="sm" variant="outline" onClick={() => router.push(printUrl(picked, "rx"))}><Printer className="mr-2 h-4 w-4" />Print prescriptions</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
        </div>
      )}
      <div className="rounded-md border border-border bg-card">
        <Table className="responsive-table">
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>{hg.headers.map((h) => (<TableHead key={h.id}>{h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}</TableHead>))}</TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-testid="rx-row" className="hover:bg-muted/50 cursor-pointer transition-colors" tabIndex={0} onClick={(e) => handleRowClick(e, router, `/prescriptions/${row.original.id}`)} onKeyDown={(e) => handleRowClick(e, router, `/prescriptions/${row.original.id}`)}
                onMouseEnter={() => router.prefetch(`/prescriptions/${row.original.id}`)}>
                {row.getVisibleCells().map((cell) => (<TableCell key={cell.id} data-label={getColumnLabel(cell.column)}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>))}
              </TableRow>
            )) : (
              <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">No prescriptions found.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <DataTablePagination table={table} />

      <Dialog open={!!notesFor} onOpenChange={(open) => { if (!open) setNotesFor(null); }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Notes on {notesFor?.prescriptionNumber || "prescription"}</DialogTitle>
            <DialogDescription>{notesFor?.patientName || notesFor?.customerName || ""}</DialogDescription>
          </DialogHeader>
          <p className="whitespace-pre-line text-sm">{notesFor?.notes || "No notes were recorded."}</p>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete prescription {pendingDelete?.prescriptionNumber || ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the record for {pendingDelete?.patientName || pendingDelete?.customerName || "this patient"} permanently. Invoices already made from it are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e: React.MouseEvent) => { e.preventDefault(); confirmDelete(); }} disabled={deleting} className="bg-destructive text-white hover:bg-destructive/90">
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
