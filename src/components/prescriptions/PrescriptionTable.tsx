"use client";
import { useState } from "react";
import { flexRender, getCoreRowModel, useReactTable, getPaginationRowModel, getSortedRowModel, SortingState, getFilteredRowModel, ColumnDef } from "@tanstack/react-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Prescription } from "@/types/prescription";
import Link from "next/link";
import { MoreHorizontal, Search, Printer, Eye, Edit } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useRouter } from "next/navigation";
import { handleRowClick } from "@/lib/table-utils";

interface PrescriptionTableProps { data: Prescription[]; }

export function PrescriptionTable({ data }: PrescriptionTableProps) {
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const columns: ColumnDef<Prescription>[] = [
    { accessorKey: "id", header: "Rx ID", cell: ({ row }) => <div className="font-medium text-foreground uppercase">{String((row.original as any).prescriptionNumber || row.original.id)}</div> },
    { accessorKey: "customerId", header: "Patient", cell: ({ row }) => <div className="font-medium">{(row.original as any).customerName || (row.original as any).customer?.fullName || (row.original as any).customer?.name || String(row.original.customerId || 'Unknown')}</div> },
    { accessorKey: "createdAt", header: "Date Recorded", cell: ({ row }) => { const d = new Date((row.original as any).createdAt || (row.original as any).prescriptionDate || Date.now()); return <div className="text-muted-foreground">{d.toLocaleDateString()}</div>; } },
    { id: "actions", cell: ({ row }) => { const rx = row.original; return (
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><span className="sr-only">Open menu</span><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuGroup><DropdownMenuLabel>Actions</DropdownMenuLabel>
          <DropdownMenuItem asChild><Link href={`/prescriptions/${rx.id}`}><Eye className="mr-2 h-4 w-4" />View details</Link></DropdownMenuItem>
          <DropdownMenuItem asChild><Link href={`/prescriptions/${rx.id}/edit`}><Edit className="mr-2 h-4 w-4" />Edit Rx</Link></DropdownMenuItem>
          <DropdownMenuSeparator /><DropdownMenuItem><Printer className="mr-2 h-4 w-4" />Print Rx</DropdownMenuItem>
        </DropdownMenuGroup></DropdownMenuContent></DropdownMenu> ); } },
  ];

  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), getPaginationRowModel: getPaginationRowModel(), onSortingChange: setSorting, getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(), onGlobalFilterChange: setGlobalFilter, state: { sorting, globalFilter } });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input placeholder="Search prescriptions or patients..." value={globalFilter ?? ""} onChange={(e) => setGlobalFilter(e.target.value)} className="pl-8" /></div></div>
      <div className="rounded-md border border-border bg-card"><Table><TableHeader className="bg-muted/50">{table.getHeaderGroups().map((hg) => (<TableRow key={hg.id}>{hg.headers.map((h) => (<TableHead key={h.id}>{h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}</TableHead>))}</TableRow>))}</TableHeader>
      <TableBody>{table.getRowModel().rows?.length ? table.getRowModel().rows.map((row) => (<TableRow key={row.id} className="hover:bg-muted/50 cursor-pointer transition-colors" tabIndex={0} onClick={(e)=>handleRowClick(e, router, `/prescriptions/${row.original.id}`)} onKeyDown={(e)=>handleRowClick(e, router, `/prescriptions/${row.original.id}`)}>{row.getVisibleCells().map((cell)=>(<TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>))}</TableRow>)) : (<TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">No prescriptions found.</TableCell></TableRow>)}</TableBody></Table></div>
      <div className="flex items-center justify-between"><div className="text-sm text-muted-foreground">Showing {table.getRowModel().rows.length} of {table.getFilteredRowModel().rows.length} prescriptions</div><div className="flex items-center space-x-2"><Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>Previous</Button><Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Next</Button></div></div>
    </div>
  );
}
