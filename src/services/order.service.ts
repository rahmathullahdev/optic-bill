import { fetchClient, ApiResponse } from "@/lib/api-client";
import { invoicesEndpoint, readOrdersPage } from "@/lib/orders/list";
import { ApiInvoice, InvoiceEditItem, InvoiceEditTotals, PaymentMethod } from "@/types/order";
import type { RxEye } from "@/lib/prescriptions/power";
import type { TaxMode } from "@/lib/billing";
import { rememberSavedRow } from "@/lib/remembered-lists";

export interface CheckoutPayload {
  invoiceId?: string;
  customerId?: number | string;
  /** Walk-in details typed at the POS; the API reuses the customer with this mobile number or creates one. */
  customer?: { fullName: string; phone: string; email?: string; gender?: string; dateOfBirth?: string; age?: string | number };
  items: {
    productId: number | string;
    quantity: number;
    discountPercent?: number;
    discountAmount?: number;
    /** GST % of this line when it is not the product's. */
    gstPercent?: number;
    /** Prescription a lens line is made to, and for which eye(s). */
    prescriptionId?: string;
    eyes?: RxEye[];
  }[];
  /** GST on top of prices, inside them, or none (defaults to the shop setting). */
  taxMode?: TaxMode;
  /** Direct bills: bill number typed by staff (else the next INV number) and the sale date/time. */
  invoiceNumber?: string;
  invoiceDate?: string;
  notes?: string;
  /** Book an order first; the bill number comes when the sale is confirmed. */
  asOrder?: boolean;
  /** Whole-bill discount typed by staff: percent (0-100) or paise. */
  cartDiscount?: { type: 'PERCENT' | 'AMOUNT'; value: number } | null;
  couponCode?: string | null;
  /** Combo offers applied to pairs of cart lines. */
  combos?: { offerId: string; productIdA: string; productIdB: string }[];
  roundToRupee?: boolean;
  offerId?: number | string;
  locationId?: number | string;
  loyaltyPointsRedeemed?: number;
  prescriptionId?: number | string;
  deliveryDate?: string;
  salespersonId?: number | string;
  payments?: { method: PaymentMethod; amount: number; reference?: string }[];
}

export type OrderSortBy = "date" | "invoice" | "customer" | "amount" | "updated" | "delivery";
export type OrderDateField = "order" | "invoice" | "delivery";

/** Query options for the sales history list (see GET /api/invoices). */
export interface OrderListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  paymentStatus?: string;
  deliveryStatus?: string;
  sortBy?: OrderSortBy | string;
  sortDirection?: "asc" | "desc";
  /** Only orders still owed money or still to be delivered. */
  pending?: boolean;
  /** Only fully paid bills. */
  settled?: boolean;
  dateField?: OrderDateField | string;
  dateFrom?: string;
  dateTo?: string;
  /** Salesperson on the bill, else the user who billed it. */
  salespersonId?: string;
  productType?: string;
  /** Product name or SKU that appears on the bill. */
  product?: string;
}

export type DeliveryStatus = "PENDING" | "READY" | "DELIVERED";
export interface BulkOrderResult { done: number; failed: { id: string; message: string }[] }

/** Bills of one customer share a balance and points, so they are changed one after the other. */
async function oneByOne(ids: string[], change: (id: string) => Promise<unknown>): Promise<BulkOrderResult> {
  const result: BulkOrderResult = { done: 0, failed: [] };
  for (const id of ids) {
    try { await change(id); result.done += 1; }
    catch (e) { result.failed.push({ id, message: e instanceof Error ? e.message : "Could not be changed" }); }
  }
  return result;
}

export class OrderService {
  static async getOrders(params?: OrderListParams, options: { reportBranch?: boolean } = {}): Promise<{ data: ApiInvoice[]; total: number }> {
    const response = await fetchClient<ApiResponse<ApiInvoice[]>>(invoicesEndpoint(params), options);
    return readOrdersPage(response);
  }

  static async getOrderById(id: number | string): Promise<ApiInvoice> {
    try {
      const response = await fetchClient<{ success: boolean; data: ApiInvoice; } | ApiInvoice>(`/invoices/${encodeURIComponent(String(id))}`);
      const data:any = (response as any).data || response;
      return { ...data, id: String(data.id ?? data._id ?? id) };
    } catch (error: any) {
      if (error.status === 404 || error.response?.status === 404) throw new Error("Invoice not found");
      throw error;
    }
  }

  /** `invoice` is the saved bill in the shape getOrderById returns, so the screen need not ask for it again. */
  static async createOrder(id: string, payload: CheckoutPayload): Promise<{ invoiceId: string; customerId?: string; idempotent?: boolean; invoice?: ApiInvoice }> {
    const response = await fetchClient<{ success: boolean; data: { invoiceId: string; customerId?: string; idempotent?: boolean; invoice?: ApiInvoice }; }>(`/invoices/${id}/checkout`, { method: "POST", data: payload });
    return response.data;
  }

  static async addPayment(invoiceId: string | number, payload: { method: PaymentMethod; amount: number; reference?: string }): Promise<ApiInvoice> {
    const response = await fetchClient<{ success: boolean; data: ApiInvoice; }>(`/invoices/${encodeURIComponent(String(invoiceId))}/payments`, { method: "POST", data: { amount: payload.amount, paymentMethod: payload.method, referenceNumber: payload.reference } });
    return response.data;
  }

  static async updateDeliveryStatus(id: string | number, status: string): Promise<ApiInvoice> {
    const response = await fetchClient<{ success: boolean; data: ApiInvoice; }>(`/invoices/${encodeURIComponent(String(id))}/delivery-status`, { method: "PUT", data: { deliveryStatus: status } });
    rememberSavedRow("/invoices?", response.data);
    return response.data;
  }

  static async updateOrder(id: string | number, payload: Partial<ApiInvoice>): Promise<ApiInvoice> {
    const response = await fetchClient<{ success: boolean; data: ApiInvoice; }>(`/invoices/${encodeURIComponent(String(id))}`, { method: "PUT", data: { customerId: payload.customerId, deliveryStatus: payload.deliveryStatus, notes: payload.notes, dueDate: payload.dueDate } });
    rememberSavedRow("/invoices?", response.data);
    return response.data;
  }

  /** Changes the items of a billed order; with `preview` only the new totals are worked out. */
  static async editItems(id: string | number, items: InvoiceEditItem[], opts: { preview?: boolean; reason?: string } = {}): Promise<InvoiceEditTotals> {
    const response = await fetchClient<{ success: boolean; data: InvoiceEditTotals }>(`/invoices/${encodeURIComponent(String(id))}`, { method: "PUT", data: { items, preview: opts.preview, editReason: opts.reason } });
    return response.data;
  }

  /** Turns a booked order into a sale with a bill number. */
  static async confirmSale(id: string | number): Promise<{ invoiceNumber: string; orderNumber: string }> {
    const response = await fetchClient<{ data: { invoiceNumber: string; orderNumber: string } }>(`/invoices/${encodeURIComponent(String(id))}/confirm`, { method: "POST" });
    return response.data;
  }

  static async voidOrder(id: string | number): Promise<ApiInvoice> {
    const response = await fetchClient<{ success: boolean; data: ApiInvoice; }>(`/invoices/${encodeURIComponent(String(id))}/void`, { method: "POST" });
    return response.data;
  }

  static bulkDeleteOrders(ids: string[]): Promise<BulkOrderResult> {
    return oneByOne(ids, (id) => fetchClient(`/invoices/${encodeURIComponent(id)}/void`, { method: "POST", data: { reason: "Cancelled from order list" } }));
  }

  static bulkUpdateOrderStatus(ids: string[], status: DeliveryStatus): Promise<BulkOrderResult> {
    return oneByOne(ids, (id) => OrderService.updateDeliveryStatus(id, status));
  }
}

