import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiInvoice } from "@/types/order";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { PaymentStatusBadge } from "./PaymentStatusBadge";
import { DeliveryStatusBadge } from "./DeliveryStatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MoreHorizontal, Eye, Edit, Trash2, ArrowUpDown, Copy, Printer, Download, Truck, FileText, PackageCheck, Wallet, Undo2, MessageCircle, Stethoscope, IndianRupee } from "lucide-react";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuGroup,
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { formatCurrency } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { handleRowClick } from "@/lib/table-utils";
import { isOrder } from "@/lib/invoices/stage";
import { ExportService } from "@/services/export.service";
import { toast } from "sonner";
import { orderReadyMessage, orderSummaryMessage, whatsappLink } from "@/lib/whatsapp";

interface SortableHeaderProps {
  column: string;
  label: string;
  align?: "left" | "right";
  onSort: (column: string) => void;
}

function SortableHeader({ column, label, align = "left", onSort }: SortableHeaderProps) {
  return (
    <TableHead className={align === "right" ? "text-right" : ""}>
      <Button 
        variant="ghost" 
        onClick={() => onSort(column)}
        className={`h-8 px-2 -ml-2 hover:bg-muted/50 ${align === "right" ? "ml-auto" : ""}`}
      >
        {label}
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    </TableHead>
  );
}

interface OrderTableProps {
  orders: ApiInvoice[];
  onDelete?: (id: string) => void;
  onDeliveryStatusChange?: (id: string, status: "PENDING" | "READY" | "DELIVERED") => void;
  /** Opens the "collect balance and hand over" dialog for an order. */
  onDeliver?: (order: ApiInvoice) => void;
  /** Opens the payments popup for an order. */
  onShowPayments?: (order: ApiInvoice) => void;
  /** Opens the order's lab jobs, where the prescription of each lens can be changed. */
  onUpdatePrescription?: (order: ApiInvoice) => void;
  /** Opens the purchase prices of the order's items. */
  onUpdateCost?: (order: ApiInvoice) => void;
  /** Shop name and phone for WhatsApp messages. */
  shop?: { name?: string | null; phone?: string | null };
  selectedIds?: string[];
  onSelectToggle?: (id: string) => void;
  onSelectAll?: (checked: boolean) => void;
  sortBy: string;
  sortDirection: "asc" | "desc";
  onSort: (column: string) => void;
}

export function OrderTable({ 
  orders, 
  onDelete,
  onDeliveryStatusChange,
  onDeliver,
  onShowPayments,
  onUpdatePrescription,
  onUpdateCost,
  shop,
  selectedIds,
  onSelectToggle,
  onSelectAll,
  sortBy,
  sortDirection,
  onSort
}: OrderTableProps) {
  /** Opens WhatsApp with the "ready" text for ready orders, otherwise the bill summary. */
  const whatsappHref = (order: ApiInvoice) => {
    const about = { customerName: order.customerName, invoiceNumber: order.invoiceNumber, shopName: shop?.name, shopPhone: shop?.phone, balanceDue: order.balanceAmount };
    return whatsappLink(order.customerPhone, order.deliveryStatus === "READY"
      ? orderReadyMessage(about)
      : orderSummaryMessage({ ...about, total: Number(order.grandTotal) || 0, paid: Number(order.paidAmount ?? order.amountPaid) || 0, deliveryDate: order.deliveryDate }));
  };
  const router = useRouter();

  const handleDownloadPdf = async (invoiceId: string | number) => {
    const toastId = toast.loading("Generating PDF from server...");
    try {
      await ExportService.exportInvoicePdf(invoiceId);
      toast.success("PDF downloaded successfully", { id: toastId });
    } catch (error) {
      toast.error("Failed to generate PDF. Please try again.", { id: toastId });
    }
  };

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center border rounded-md bg-card">
        <h3 className="text-lg font-semibold text-foreground mb-2">No Orders Found</h3>
        <p className="text-sm text-muted-foreground">There are no orders matching your criteria.</p>
      </div>
    );
  }

  const allSelected = orders.length > 0 && selectedIds && selectedIds.length === orders.length;
  const someSelected = selectedIds && selectedIds.length > 0 && selectedIds.length < orders.length;
  const showSelection = !!onSelectToggle && !!selectedIds;

  return (
    <div className="rounded-md border bg-card overflow-hidden">
      <Table className="responsive-table">
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            {showSelection && (
              <TableHead className="w-12">
                <Checkbox 
                  checked={allSelected}
                  onCheckedChange={(checked) => onSelectAll?.(!!checked)}
                  aria-label="Select all"
                />
              </TableHead>
            )}
            <SortableHeader column="date" label="Invoice / Date" onSort={onSort} />
            <SortableHeader column="customer" label="Customer" onSort={onSort} />
            <TableHead className="text-center whitespace-nowrap">Items</TableHead>
            <SortableHeader column="amount" label="Total Amount" align="right" onSort={onSort} />
            <TableHead className="whitespace-nowrap">Payment</TableHead>
            <TableHead className="whitespace-nowrap">Delivery</TableHead>
            <TableHead className="whitespace-nowrap">Status</TableHead>
            <TableHead className="whitespace-nowrap hidden xl:table-cell">Staff</TableHead>
            <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => {
            const isSelected = selectedIds?.includes(order.id) || false;
            return (
              <TableRow 
                key={order.id} 
                className={`hover:bg-muted/50 cursor-pointer transition-colors ${isSelected ? "bg-primary/5" : ""}`}
                tabIndex={0}
                onClick={(e) => handleRowClick(e, router, `/orders/${order.id}`)}
                onKeyDown={(e) => handleRowClick(e, router, `/orders/${order.id}`)}
                onMouseEnter={() => router.prefetch(`/orders/${order.id}`)}
              >
                {showSelection && (
                  <TableCell data-label="Select">
                    <Checkbox 
                      checked={isSelected}
                      onCheckedChange={() => onSelectToggle?.(order.id)}
                      aria-label={`Select order ${order.invoiceNumber}`}
                    />
                  </TableCell>
                )}
                <TableCell className="whitespace-nowrap" data-label="Invoice">
                  <div className="flex flex-col">
                    <span className="font-medium text-foreground">{order.invoiceNumber}</span>
                    {isOrder(order) && order.status !== "VOID" && <span className="text-xs font-medium text-blue-700 dark:text-blue-300" data-testid="order-stage">Order, not billed</span>}
                    {order.saleStage === "SALE" && order.orderNumber && <span className="text-xs text-muted-foreground">Order {order.orderNumber}</span>}
                    <span className="text-xs text-muted-foreground">
                      {new Date(order.createdAt).toLocaleDateString(undefined, { 
                        month: 'short', day: 'numeric', year: 'numeric'
                      })}
                    </span>
                    {order.deliveryDate && (
                      <span className="text-xs text-muted-foreground whitespace-nowrap" data-testid="order-delivery-date">
                        Deliver: {new Date(order.deliveryDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="min-w-40 whitespace-normal" data-label="Customer">
                  <div className="flex flex-col">
                    <span className="font-medium">{order.customerName || "Walk-in Customer"}</span>
                    {order.customerPhone && (
                      <span className="text-xs text-muted-foreground whitespace-nowrap" data-testid="order-phone">{order.customerPhone}</span>
                    )}
                    {order.dueDate && (
                      <span className="text-xs text-muted-foreground whitespace-nowrap">
                        Due: {new Date(order.dueDate).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-center" data-label="Items">
                  <span className="text-sm font-medium">{order.itemCount || 0}</span>
                </TableCell>
                <TableCell className="min-w-32 text-right font-medium whitespace-normal" data-label="Total">
                  {formatCurrency(order.grandTotal)}
                  {Number(order.discountAmount ?? 0) > 0 && (
                    <div className="text-xs font-normal text-muted-foreground" data-testid="order-discount" title={[order.offerName, order.couponCode && `Coupon ${order.couponCode}`].filter(Boolean).join(" · ") || undefined}>
                      Disc {formatCurrency(Number(order.discountAmount))}{order.offerName ? ` · ${order.offerName}` : order.couponCode ? ` · ${order.couponCode}` : ""}
                    </div>
                  )}
                  {Number(order.returnedAmount ?? 0) > 0 && (
                    <div className="text-xs font-normal text-amber-700 dark:text-amber-400" data-testid="order-returned">
                      Returned {formatCurrency(Number(order.returnedAmount))}{Number(order.refundedAmount ?? 0) > 0 ? ` · Refunded ${formatCurrency(Number(order.refundedAmount))}` : ""}
                    </div>
                  )}
                  {Number(order.balanceAmount ?? 0) > 0 && (
                    <div className="text-xs font-normal text-muted-foreground" data-testid="order-balance">
                      Paid {formatCurrency(Number(order.paidAmount ?? order.amountPaid ?? 0))} · Due <span className="text-destructive font-medium">{formatCurrency(Number(order.balanceAmount))}</span>
                    </div>
                  )}
                </TableCell>
                <TableCell data-label="Payment">
                  <PaymentStatusBadge status={order.paymentStatus} />
                </TableCell>
                <TableCell data-label="Delivery">
                  <DeliveryStatusBadge status={order.deliveryStatus} />
                </TableCell>
                <TableCell data-label="Status">
                  <OrderStatusBadge status={isOrder(order) && order.status !== "VOID" ? "ORDER" : order.status || "COMPLETED"} />
                </TableCell>
                <TableCell data-label="Staff" className="hidden xl:table-cell min-w-28 whitespace-normal text-sm">
                  <span data-testid="order-staff">{order.salespersonName || order.createdByName || "—"}</span>
                  {order.salespersonName && order.createdByName && order.salespersonName !== order.createdByName && (
                    <div className="text-xs text-muted-foreground">billed by {order.createdByName}</div>
                  )}
                </TableCell>
                <TableCell className="text-right" data-label="Actions">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="h-8 w-8 p-0">
                        <span className="sr-only">Open menu</span>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[200px]">
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
                        <DropdownMenuItem asChild>
                          <RecordLink href={`/orders/${order.id}`}>
                            <Eye className="mr-2 h-4 w-4" /> View Details
                          </RecordLink>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <RecordLink href={`/orders/${order.id}/edit`}>
                            <Edit className="mr-2 h-4 w-4" /> Edit Order
                          </RecordLink>
                        </DropdownMenuItem>
                        
                        <DropdownMenuSeparator />
                        
                        <DropdownMenuItem asChild>
                          <RecordLink href={`/orders/${order.id}`}>
                            <Printer className="mr-2 h-4 w-4" /> Print
                          </RecordLink>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e: React.MouseEvent) => {
                          e.stopPropagation();
                          handleDownloadPdf(order.id);
                        }}>
                          <Download className="mr-2 h-4 w-4" /> Download PDF
                        </DropdownMenuItem>
                        {onShowPayments && (
                          <DropdownMenuItem onClick={() => onShowPayments(order)} data-testid="order-payments">
                            <Wallet className="mr-2 h-4 w-4" /> Payment Details
                          </DropdownMenuItem>
                        )}
                        {order.status !== "VOID" && whatsappHref(order) && (
                          <DropdownMenuItem asChild>
                            <a href={whatsappHref(order)!} target="_blank" rel="noopener noreferrer" data-testid="order-whatsapp">
                              <MessageCircle className="mr-2 h-4 w-4 text-green-600" /> {order.deliveryStatus === "READY" ? "WhatsApp: Order Ready" : "WhatsApp: Bill Summary"}
                            </a>
                          </DropdownMenuItem>
                        )}
                        {onUpdatePrescription && order.status !== "VOID" && (order.labJobIds?.length ?? 0) > 0 && (
                          <DropdownMenuItem onClick={() => onUpdatePrescription(order)} data-testid="order-update-rx">
                            <Stethoscope className="mr-2 h-4 w-4" /> Update Prescription
                          </DropdownMenuItem>
                        )}
                        {onUpdateCost && (
                          <DropdownMenuItem onClick={() => onUpdateCost(order)} data-testid="order-update-cost">
                            <IndianRupee className="mr-2 h-4 w-4" /> Update Purchase Price
                          </DropdownMenuItem>
                        )}
                        {(order.labJobIds?.length ?? 0) > 0 && (
                          <DropdownMenuItem asChild>
                            <RecordLink href={`/orders/${order.id}/order-form?print=1`} target="_blank" data-testid="order-print-form">
                              <FileText className="mr-2 h-4 w-4" /> Print Order Form
                            </RecordLink>
                          </DropdownMenuItem>
                        )}
                        {!isOrder(order) && !["VOID", "DRAFT", "CANCELLED"].includes(String(order.status)) && (
                          <DropdownMenuItem asChild>
                            <Link href={`/sales/returns?invoice=${encodeURIComponent(order.id)}`} data-testid="order-return">
                              <Undo2 className="mr-2 h-4 w-4" /> Return Items
                            </Link>
                          </DropdownMenuItem>
                        )}

                        {onDeliver && order.deliveryStatus !== "DELIVERED" && !["VOID", "CANCELLED", "REFUNDED"].includes(String(order.status)) && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => onDeliver(order)} className="text-emerald-700 focus:text-emerald-800" data-testid="order-deliver">
                              <PackageCheck className="mr-2 h-4 w-4" /> Deliver & Collect Balance
                            </DropdownMenuItem>
                          </>
                        )}

                        {onDeliveryStatusChange && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => onDeliveryStatusChange(order.id, 'PENDING')}>
                              <Truck className="mr-2 h-4 w-4" /> Mark as Pending
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onDeliveryStatusChange(order.id, 'READY')}>
                              <Truck className="mr-2 h-4 w-4 text-blue-500" /> Mark as Ready
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onDeliveryStatusChange(order.id, 'DELIVERED')}>
                              <Truck className="mr-2 h-4 w-4 text-emerald-500" /> Mark as Delivered
                            </DropdownMenuItem>
                          </>
                        )}

                        {onDelete && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem 
                              onClick={() => onDelete(order.id)}
                              className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

