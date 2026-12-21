"use client";
import React from "react";
import { 
  flexRender, 
  getCoreRowModel, 
  SortingState,
  ColumnDef,
  useReactTable,
  RowSelectionState,
  OnChangeFn,
} from "@tanstack/react-table";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  Eye, Edit, MoreHorizontal, Trash, ArrowUpDown, BookOpen, StickyNote, MessageCircle, CreditCard, Tag
} from "lucide-react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { ApiCustomer } from "@/types/customer";
import { CustomerStatusBadge } from "./CustomerStatusBadge";
import { CustomerPagination } from "./CustomerPagination";
import { DataTableViewOptions } from "@/components/tables/DataTableViewOptions";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CustomerUrlState } from "@/hooks/useCustomerUrlState";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { getColumnLabel, handleRowClick } from "@/lib/table-utils";
import { whatsappLink } from "@/lib/whatsapp";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface CustomerTableProps {
  data: ApiCustomer[];
  isLoading: boolean;
  totalItems: number;
  state: CustomerUrlState;
  updateState: (updates: Partial<CustomerUrlState>) => void;
  rowSelection: RowSelectionState;
  setRowSelection: OnChangeFn<RowSelectionState>;
  onDelete: (id: string) => void;
}

function CustomerRowActions({ row, onDelete }: { row: ApiCustomer; onDelete: (id: string) => void }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = React.useState(false);
  const [notesOpen, setNotesOpen] = React.useState(false);
  const openWhatsApp = () => {
    const link = whatsappLink(row.phone, `Dear ${row.fullName},\n`);
    if (link) window.open(link, "_blank", "noopener");
    else toast.error("This customer has no mobile number");
  };

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0">
            <span className="sr-only">Open menu</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Actions</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <RecordLink href={`/customers/${row.id}`}>
                <Eye className="mr-2 h-4 w-4" /> View Details
              </RecordLink>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <RecordLink href={`/customers/${row.id}/edit`}>
                <Edit className="mr-2 h-4 w-4" /> Edit Customer
              </RecordLink>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <RecordLink href={`/customers/${row.id}?tab=ledger`}><BookOpen className="mr-2 h-4 w-4" /> View Statement</RecordLink>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setNotesOpen(true)}><StickyNote className="mr-2 h-4 w-4" /> View Notes</DropdownMenuItem>
            <DropdownMenuItem onClick={openWhatsApp}><MessageCircle className="mr-2 h-4 w-4" /> WhatsApp{row.isDnd ? " (DND)" : ""}</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/customers/print?type=card&ids=${encodeURIComponent(row.id)}`}><CreditCard className="mr-2 h-4 w-4" /> Membership Card</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/customers/print?type=label&ids=${encodeURIComponent(row.id)}`}><Tag className="mr-2 h-4 w-4" /> Address Label</Link>
            </DropdownMenuItem>
            {isAdmin && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem 
                  variant="destructive"
                  className="cursor-pointer" 
                  onClick={(e: React.MouseEvent) => {
                    setIsDeleteDialogOpen(true);
                  }}
                >
                  <Trash className="mr-2 h-4 w-4" /> Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={notesOpen} onOpenChange={setNotesOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Notes on {row.fullName}</DialogTitle>
            <DialogDescription>{row.phone}</DialogDescription>
          </DialogHeader>
          <p className="whitespace-pre-line text-sm">{row.notes || "No notes were recorded."}</p>
        </DialogContent>
      </Dialog>

      {isAdmin && (
        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent onClick={(e) => e.stopPropagation()}>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <Trash className="h-5 w-5 text-destructive" />
                Delete Customer?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete {row.fullName}? This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction 
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  setIsDeleteDialogOpen(false);
                  onDelete(row.id);
                }}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

export function CustomerTable({ 
  data, 
  isLoading, 
  totalItems,
  state,
  updateState,
  rowSelection,
  setRowSelection,
  onDelete
}: CustomerTableProps) {
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  // Parse sort from string "id-desc" to SortingState
  const sorting: SortingState = state.sort ? (() => {
    const [id, dir] = state.sort.split("-");
    return [{ id, desc: dir === "desc" }];
  })() : [];

  const columns = React.useMemo<ColumnDef<ApiCustomer>[]>(() => [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected()}
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all"
          className="translate-y-[2px]"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
          className="translate-y-[2px]"
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: "fullName",
      header: ({ column }) => (
        <Button
          variant="ghost"
          onClick={() => {
            const isDesc = column.getIsSorted() === "desc";
            updateState({ sort: `fullName-${isDesc ? 'asc' : 'desc'}` });
          }}
          className="-ml-4 h-8 data-[state=open]:bg-accent"
        >
          <span>Name</span>
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      ),
      cell: ({ row }) => <div className="font-medium text-foreground">{row.original.fullName}</div>,
    },
    {
      accessorKey: "phone",
      header: "Phone",
      cell: ({ row }) => <div className="text-muted-foreground">{row.original.phone}{row.original.phone2 && <div className="text-xs">{row.original.phone2}</div>}</div>,
    },
    {
      accessorKey: "email",
      header: "Email",
      cell: ({ row }) => <div className="text-muted-foreground">{row.original.email || "-"}</div>,
    },
    {
      id: "customerCategory",
      accessorFn: (row) => (row as any).customerCategory || "",
      header: "Category",
      cell: ({ row }) => {
        const cat = (row.original as any).customerCategory;
        return cat ? <span className="px-2 py-0.5 bg-muted text-foreground text-xs rounded-full">{cat}</span> : <span className="text-muted-foreground text-sm">-</span>;
      },
    },
    {
      accessorKey: "city",
      header: "City",
      cell: ({ row }) => <div className="text-muted-foreground">{row.original.city || "-"}</div>,
    },
    {
      id: "dates",
      header: "Birthday / Anniversary",
      cell: ({ row }) => {
        const short = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : null);
        const both = [short(row.original.dateOfBirth), short(row.original.anniversaryDate)];
        return <div className="text-muted-foreground text-sm whitespace-nowrap">{both.some(Boolean) ? both.map((d) => d || "-").join(" / ") : "-"}</div>;
      },
    },
    {
      accessorKey: "isActive",
      header: "Status",
      cell: ({ row }) => <CustomerStatusBadge isActive={row.original.isActive} />,
    },
    {
      id: "hasCustomFields",
      accessorFn: (row) => row.customFields && Object.keys(row.customFields).length > 0,
      header: "Custom Data",
      cell: ({ row }) => {
        const count = row.original.customFields ? Object.keys(row.original.customFields).length : 0;
        return <div className="text-muted-foreground text-sm">{count > 0 ? `${count} fields` : "-"}</div>;
      },
    },
    {
      accessorKey: "labels",
      header: "Labels",
      cell: ({ row }) => {
        const labels = row.original.labels || [];
        return (
          <div className="flex gap-1 flex-wrap max-w-[150px]">
            {labels.length > 0 ? labels.map(l => (
              <span key={l} className="px-2 py-0.5 bg-primary/10 text-primary text-xs rounded-full">
                {l}
              </span>
            )) : <span className="text-muted-foreground text-sm">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: "loyaltyPoints",
      header: "Points",
      cell: ({ row }) => (
        <div className="font-semibold text-primary">{row.original.loyaltyPoints || 0}</div>
      ),
    },
    {
      accessorKey: "createdAt",
      header: ({ column }) => (
        <Button
          variant="ghost"
          onClick={() => {
            const isDesc = column.getIsSorted() === "desc";
            updateState({ sort: `createdAt-${isDesc ? 'asc' : 'desc'}` });
          }}
          className="-ml-4 h-8 data-[state=open]:bg-accent"
        >
          <span>Joined Date</span>
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      ),
      cell: ({ row }) => (
        <div className="text-muted-foreground">
          {new Date(row.original.createdAt).toLocaleDateString()}
        </div>
      ),
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <CustomerRowActions row={row.original} onDelete={onDelete} />
      ),
    }
  ], [updateState, onDelete]);

  const table = useReactTable({
    data,
    columns,
    pageCount: Math.ceil(totalItems / state.size),
    state: {
      sorting,
      rowSelection,
      pagination: {
        pageIndex: state.page,
        pageSize: state.size,
      }
    },
    manualPagination: true,
    manualSorting: true,
    getRowId: (row) => String(row.id),
    getCoreRowModel: getCoreRowModel(),
    onRowSelectionChange: setRowSelection,
    onPaginationChange: (updater) => {
      if (typeof updater === 'function') {
        const newState = updater({ pageIndex: state.page, pageSize: state.size });
        updateState({ page: newState.pageIndex, size: newState.pageSize });
      }
    }
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end mb-2">
        <DataTableViewOptions table={table} />
      </div>

      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-sm">
        <Table className="responsive-table">
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  return (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: state.size || 5 }).map((_, i) => (
                <TableRow key={i} className="hover:bg-muted/50">
                  {columns.map((_, j) => (
                    <TableCell key={j} className="py-4">
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  className="hover:bg-muted/50 cursor-pointer transition-colors"
                  tabIndex={0}
                  onClick={(e) => handleRowClick(e, router, `/customers/${row.original.id}`)}
                  onKeyDown={(e) => handleRowClick(e, router, `/customers/${row.original.id}`)}
                onMouseEnter={() => router.prefetch(`/customers/${row.original.id}`)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="py-2" data-label={getColumnLabel(cell.column)}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                  No customers on this page.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {!isLoading && totalItems > 0 && (
        <CustomerPagination table={table} totalItems={totalItems} />
      )}
    </div>
  );
}

