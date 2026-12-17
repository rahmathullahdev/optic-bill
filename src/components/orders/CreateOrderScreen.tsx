"use client";

import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { WalkInCustomerFields, WalkInCustomerValue, EMPTY_WALK_IN, hasWalkInDetails, toInlineCustomerPayload, phoneKey } from "@/components/customers/WalkInCustomerFields";
import { ProductOrderSelector, isSellable } from "@/components/orders/ProductOrderSelector";
import { InvoiceLineItems, InvoiceLineItem, lineGst, linePrice, piecesOf } from "@/components/orders/InvoiceLineItems";
import { PowerPickerDialog } from "@/components/orders/PowerPickerDialog";
import { useBranches } from "@/hooks/useBranches";
import { useGstRates } from "@/hooks/useGstRates";
import { useAuth } from "@/lib/auth-context";
import { canChangeLineGst } from "@/lib/settings/shop";
import { hasPowerStock, powerTotal } from "@/lib/inventory/powers";
import { printableLines } from "@/lib/invoices/line-detail";
import { PaymentSection } from "@/components/orders/PaymentSection";
import { OrderService } from "@/services/order.service";
import { OfferService } from "@/services/offer.service";
import { ApiProduct, ProductService } from "@/services/product.service";
import { CustomerService } from "@/services/customer.service";
import { ApiCustomer } from "@/types/customer";
import { PaymentMethod, ApiInvoice } from "@/types/order";
import { Offer, offerKind } from "@/types/offer";
import { canUsePoints, describeUse, loyaltyRules } from "@/lib/offers/loyalty";
import { computePricing, eligibleComboPairs, offerIsLive, type ComboApplication, type PricingLine } from "@/lib/pricing";
import { toast } from "sonner";
import { Loader2, Receipt, Save, CheckCircle2, ScanLine, Printer, ReceiptText, FileText, Calendar, UserCheck, Tag, Gift, TicketPercent, Layers, X } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { toCents, TAX_MODES, normalizeTaxMode, type TaxMode } from "@/lib/billing";
import { Textarea } from "@/components/ui/textarea";
import { WearingDialog } from "@/components/lab-jobs/WearingDialog";
import { PrescriptionPickerDialog } from "@/components/orders/PrescriptionPickerDialog";
import Link from "next/link";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { useFetch } from "@/hooks/useApi";
import { PrintableInvoice } from "@/components/orders/print/PrintableInvoice";
import { PrintableReceipt } from "@/components/invoices/PrintableReceipt";
import { useReactToPrint } from "react-to-print";
import { isOrder } from "@/lib/invoices/stage";
import { needsLabJob } from "@/lib/products/product-type";
import type { StaffName } from "@/services/user.service";
import { SettingsService, ApiSettings } from "@/services/settings.service";
import { dayKey } from "@/lib/dates";
import type { FreePackage } from "@/lib/products/free-packages";

/** The line at a new quantity. A single power follows it; a mix of powers has to be chosen again. */
function withQuantity(line: InvoiceLineItem, quantity: number): InvoiceLineItem {
  const next = { ...line, quantity, unitBarcodes: line.unitBarcodes?.slice(0, quantity) };
  const keys = Object.keys(line.powers || {});
  return { ...next, powers: keys.length === 1 ? { [keys[0]]: piecesOf(next) } : undefined };
}

/** A date this many days from today, as a date field takes it. */
const daysAhead = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return dayKey(d); };

interface CreateOrderScreenProps {
  /**
   * Direct bill (the reference ERP's "Create Bulk Invoice"): same checkout,
   * plus a bill number and sale date typed by staff, meant for items not in
   * stock (added with "Add new item") and for back-dated or external bills.
   */
  direct?: boolean;
}

/** The New Invoice screen, shared by /orders/create and /sales/bulk-invoice. */
export function CreateOrderScreen({ direct = false }: CreateOrderScreenProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successInvoice, setSuccessInvoice] = useState<ApiInvoice | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const sessionIdRef = useRef<string | null>(null);
  const [settings, setSettings] = useState<ApiSettings | null>(null);

  // Form State
  // Customer typed directly on the screen (existing one linked by mobile number, or a new one
  // created at checkout). Empty = walk-in guest.
  const [walkIn, setWalkIn] = useState<WalkInCustomerValue>(EMPTY_WALK_IN);
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const customerId = walkIn.customerId || undefined;
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  const [deliveryDate, setDeliveryDate] = useState<string>("");
  const [salespersonId, setSalespersonId] = useState<string | undefined>(undefined);
  const [orderNotes, setOrderNotes] = useState<string>("");
  // Tax rule for this bill: the shop default until the cashier picks another.
  const [taxModeOverride, setTaxModeOverride] = useState<TaxMode | null>(null);
  // Direct bills: bill number (blank = next INV number) and sale date/time (blank = now).
  const [billNumber, setBillNumber] = useState("");
  const [billDate, setBillDate] = useState("");
  // Lens line whose prescription picker is open.
  const [rxPickFor, setRxPickFor] = useState<string | null>(null);
  // Line whose power is being chosen from stock.
  const [powerPickFor, setPowerPickFor] = useState<string | null>(null);
  const [wearingFor, setWearingFor] = useState<string | null>(null);
  const { stockHere } = useBranches();
  const { user } = useAuth();
  const mayChangeGst = canChangeLineGst(settings, user?.role);
  const { ratesWith } = useGstRates(mayChangeGst);
  
  // Load users for salesperson dropdown
  const { data: usersResponse } = useFetch<{ success: boolean; data: StaffName[] }>('/users/staff');
  const staffUsers = (usersResponse?.data || []).filter((u) => u.isActive);
  
  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [referenceNumber, setReferenceNumber] = useState<string>("");

  // Offers & discounts state. Everything is re-priced by the shared pricing
  // library so the preview matches what the server will charge.
  const [availableOffers, setAvailableOffers] = useState<Offer[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState<string | undefined>();
  const [combos, setCombos] = useState<ComboApplication[]>([]);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<Offer | null>(null);
  const [cartDiscountType, setCartDiscountType] = useState<'PERCENT' | 'AMOUNT'>('PERCENT');
  const [cartDiscountValue, setCartDiscountValue] = useState<number>(0);
  const [roundToRupee, setRoundToRupee] = useState(false);
  // Loyalty points to use, for the customer they were typed for.
  const [pointsFor, setPointsFor] = useState<{ customerId: string; points: number } | null>(null);


  const [isLoaded, setIsLoaded] = useState(false);

  // Load draft from localStorage on mount
  useEffect(() => {
    // Initialise the idempotency key outside of render
    sessionIdRef.current = `SESS-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    // Defer all setState calls to the next microtask so they don't run
    // synchronously within the effect body (React Compiler requirement).
    void (async () => {
      try {
        const saved = localStorage.getItem("order_cart_draft");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.walkIn) setWalkIn({ ...EMPTY_WALK_IN, ...parsed.walkIn });
          else if (parsed.customerId) setWalkIn({ ...EMPTY_WALK_IN, customerId: String(parsed.customerId) });
          if (parsed.customer) {
            setCustomer(parsed.customer);
            // Points may have changed since the draft was kept.
            CustomerService.getCustomerById(String(parsed.customer.id)).then(c => { if (c) setCustomer(now => (now?.id === c.id ? c : now)); }).catch(console.error);
          }
          if (parsed.lineItems) setLineItems(parsed.lineItems);
          if (parsed.paymentMethod) setPaymentMethod(parsed.paymentMethod);
          if (parsed.amountPaid) setAmountPaid(parsed.amountPaid);
          if (parsed.referenceNumber) setReferenceNumber(parsed.referenceNumber);
        }

        // If customerId is provided in URL, it overrides the draft's customer (e.g. "Create Invoice" from profile)
        const urlParams = new URLSearchParams(window.location.search);
        const queryCustomerId = urlParams.get('customerId');
        if (queryCustomerId) {
          const id = queryCustomerId;
          if (id) {
            setWalkIn({ ...EMPTY_WALK_IN, customerId: id });
            CustomerService.getCustomerById(id).then(c => {
              if (c) setCustomer(c);
            }).catch(console.error);
          }
        }

        // Load every live offer, coupon and combo
        OfferService.getOffers().then(offers => {
          setAvailableOffers(offers.filter(o => offerIsLive(o)));
        }).catch(console.error);

        // Load store settings for printing
        SettingsService.getSettings().then(s => {
          setSettings(s);
          if (s.roundToRupeeDefault) setRoundToRupee(true);
          if (!direct && s.defaultDeliveryDays != null) setDeliveryDate((d) => d || daysAhead(s.defaultDeliveryDays!));
        }).catch(console.error);

      } catch (e) {
        console.error("Failed to load cart draft", e);
      } finally {
        setIsLoaded(true);
      }
    })();
  }, []);

  // Save draft to localStorage whenever cart state changes
  useEffect(() => {
    if (!isLoaded) return;
    
    // Clear draft if cart is completely empty
    if (lineItems.length === 0 && !customerId && !walkIn.phone && !walkIn.fullName && amountPaid === 0) {
      localStorage.removeItem("order_cart_draft");
      return;
    }
    
    localStorage.setItem("order_cart_draft", JSON.stringify({
      customerId,
      walkIn,
      customer,
      lineItems,
      paymentMethod,
      amountPaid,
      referenceNumber
    }));

    // Generate a new idempotency key whenever the cart logic actually changes
    sessionIdRef.current = `SESS-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }, [isLoaded, customerId, walkIn, customer, lineItems, paymentMethod, amountPaid, referenceNumber]);

  const pricingLines = useMemo<PricingLine[]>(() => lineItems.map(item => ({
    productId: item.product.id,
    name: item.product.name,
    price: item.nonChargeable ? 0 : linePrice(item),
    quantity: item.quantity,
    discountPercent: item.nonChargeable ? 0 : item.discountPercent || 0,
    discountAmount: item.nonChargeable ? 0 : item.discountAmount || 0,
    gstPercent: mayChangeGst ? lineGst(item) : item.product.gstPercent || 0,
    categoryId: item.product.categoryId != null ? String(item.product.categoryId) : null,
    brand: (item.product as { brand?: string | null }).brand || null,
  })), [lineItems, mayChangeGst]);

  const saleOffers = useMemo(() => availableOffers.filter(o => offerKind(o) === 'DISCOUNT'), [availableOffers]);
  const comboOffers = useMemo(() => availableOffers.filter(o => offerKind(o) === 'COMBO'), [availableOffers]);
  const taxMode: TaxMode = taxModeOverride ?? normalizeTaxMode(settings?.taxMode);

  const loyalty = useMemo(() => loyaltyRules(settings), [settings]);
  const pointsHeld = customer && canUsePoints(settings) ? Math.max(0, Math.floor(Number(customer.loyaltyPoints) || 0)) : 0;
  const pointsUsed = pointsHeld > 0 && pointsFor?.customerId === customer?.id ? pointsFor?.points || 0 : 0;

  const pricing = useMemo(() => computePricing({
    lines: pricingLines,
    taxMode,
    offer: selectedOfferId ? availableOffers.find(o => o.id === selectedOfferId) || null : null,
    coupon,
    combos,
    comboOffers,
    cartDiscount: cartDiscountValue > 0
      ? { type: cartDiscountType, value: cartDiscountType === 'AMOUNT' ? toCents(cartDiscountValue) : cartDiscountValue }
      : null,
    loyalty: pointsHeld > 0 ? { points: pointsUsed, balance: pointsHeld, pointValue: loyalty.pointValue, minPoints: loyalty.minPoints, maxPercent: loyalty.maxPercent } : null,
    roundToRupee,
    rules: settings?.discountRules || null,
    customerPhone: customer?.phone || walkIn.phone,
  }), [pricingLines, taxMode, selectedOfferId, availableOffers, coupon, combos, comboOffers, cartDiscountType, cartDiscountValue, pointsHeld, pointsUsed, loyalty, roundToRupee, settings, customer, walkIn.phone]);

  const totals = {
    subtotal: pricing.totals.grossAmount,
    taxTotal: pricing.totals.taxAmount,
    discountTotal: pricing.breakdown.totalDiscount,
    grandTotal: pricing.totals.grandTotal,
  };
  const breakdown = pricing.breakdown;

  // Combo pairs still available for each combo offer (items already in a combo are excluded)
  const comboChoices = useMemo(() => {
    const taken = new Set(combos.flatMap(c => [c.productIdA, c.productIdB]));
    return comboOffers.map(offer => ({
      offer,
      applied: combos.filter(c => c.offerId === offer.id),
      pairs: eligibleComboPairs(offer, pricingLines).filter(p => !taken.has(p.a.productId) && !taken.has(p.b.productId)),
    }));
  }, [comboOffers, combos, pricingLines]);

  // Drop combos whose items left the cart
  useEffect(() => {
    const ids = new Set(lineItems.map(i => i.product.id));
    if (combos.some(c => !ids.has(c.productIdA) || !ids.has(c.productIdB))) {
      Promise.resolve().then(() => setCombos(prev => prev.filter(c => ids.has(c.productIdA) && ids.has(c.productIdB))));
    }
  }, [lineItems, combos]);

  // Coupons tied to this customer's mobile (e.g. the automatic birthday coupon) are offered with one click.
  const personalCoupons = useMemo(() => {
    const key = phoneKey(customer?.phone || walkIn.phone);
    if (key.length < 10) return [];
    return availableOffers.filter(o =>
      offerKind(o) === 'COUPON' && o.customerPhone && phoneKey(o.customerPhone) === key &&
      !(o.maxUses != null && Number(o.maxUses) > 0 && Number(o.usedCount || 0) >= Number(o.maxUses))
    );
  }, [availableOffers, customer, walkIn.phone]);

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = availableOffers.find(o => offerKind(o) === 'COUPON' && (o.code || '').toUpperCase() === code);
    if (!found) {
      toast.error(`Coupon ${code} not found or expired`);
      return;
    }
    setCoupon(found);
    setCouponInput("");
  };

  const grandTotal = totals.grandTotal;

  const balanceDue = Math.max(0, grandTotal - Math.round(amountPaid * 100));

  // Print Handlers
  const printRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const handlePrintInvoice = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Invoice_${successInvoice?.invoiceNumber || "New"}`
  });

  const handlePrintReceipt = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: `Receipt_${successInvoice?.invoiceNumber || "New"}`
  });

  const printableLineItems = useMemo(() => {
    return printableLines(successInvoice?.lines);
  }, [successInvoice]);

  // Handlers
  const handleAddProduct = (product: ApiProduct) => {
    setLineItems((prev) => {
      const existing = prev.find(i => i.product.id === product.id);
      const piece = product.matchedUnit;
      if (existing) {
        if (piece && existing.unitBarcodes?.includes(piece)) return prev;
        return prev.map(i => i.product.id === product.id ? { ...withQuantity(i, i.quantity + 1), unitBarcodes: piece ? [...(i.unitBarcodes || []), piece] : i.unitBarcodes } : i);
      }
      return [...prev, { product, quantity: 1, unitBarcodes: piece ? [piece] : undefined }];
    });
  };

  // Global barcode scanner handler — fires when the hook detects a physical scanner input
  const handleBarcodeScan = useCallback(async (barcode: string) => {
    if (isSubmitting) return;
    setIsScanning(true);
    try {
      const results = await ProductService.getProducts({ search: barcode });
      // Find an exact barcode or SKU match (case-insensitive)
      const match = results.find(
        p => p.matchedUnit === barcode || p.barcode?.toLowerCase() === barcode.toLowerCase() ||
             p.sku?.toLowerCase() === barcode.toLowerCase()
      );
      if (!match) {
        toast.error(`Barcode "${barcode}" not found in inventory.`, { duration: 2500 });
        return;
      }
      if (!match.isActive) {
        toast.error(`"${match.name}" is inactive and cannot be added.`, { duration: 2500 });
        return;
      }
      const stock = stockHere(match);
      if ((match as any).trackInventory !== false && (match as any).allowNegativeInventory !== true && stock <= 0) {
        toast.error(`"${match.name}" is out of stock.`, { duration: 2500 });
        return;
      }
      handleAddProduct(match);
      toast.success(`✓ ${match.name} added to cart`, { duration: 1500 });
    } catch (err) {
      toast.error("Scanner error: failed to fetch product.");
    } finally {
      setIsScanning(false);
    }
  }, [isSubmitting, stockHere]);

  // Attach the global scanner listener
  useBarcodeScanner({ onScan: handleBarcodeScan, disabled: isSubmitting });

  const handleUpdateQuantity = (productId: string, qty: number) => {
    setLineItems((prev) => prev.map(i => i.product.id === productId ? withQuantity(i, qty) : i));
  };

  const handleChangeLine = (productId: string, patch: Partial<InvoiceLineItem>) => {
    setLineItems(prev => prev.map(i => i.product.id === productId ? { ...i, ...patch } : i));
  };

  const handleRemoveProduct = (productId: string) => {
    setLineItems((prev) => prev.filter(i => i.product.id !== productId));
  };

  const handleUpdateDiscount = (productId: string, discountPercent: number) => {
    setLineItems(prev => prev.map(i => i.product.id === productId ? { ...i, discountPercent } : i));
  };

  const handleUpdateDiscountAmount = (productId: string, discountAmount: number) => {
    setLineItems(prev => prev.map(i => i.product.id === productId ? { ...i, discountAmount } : i));
  };

  const handleToggleFree = (productId: string, nonChargeable: boolean) => {
    setLineItems(prev => prev.map(i => i.product.id === productId ? { ...i, nonChargeable } : i));
  };

  /** Adds every item of a free package at no charge. An item already on the bill as paid is left alone. */
  const freePackages = useFetch<{ data: FreePackage[] }>("/free-packages?active=1").data?.data || [];
  const handleAddFreePackage = async (pack: FreePackage) => {
    const loaded = await Promise.all(pack.items.map(i => ProductService.getProductById(i.productId).then(product => ({ product, quantity: i.quantity }), () => null)));
    const items = loaded.filter((i): i is { product: ApiProduct; quantity: number } => !!i?.product && isSellable(i.product, stockHere(i.product)).ok);
    const skipped = pack.items.length - items.length;
    if (skipped) toast.error(`${skipped} item(s) of "${pack.name}" are out of stock or no longer on sale, and were left out.`);
    const paid = items.filter(i => lineItems.some(l => l.product.id === i.product.id && !l.nonChargeable));
    if (paid.length) toast.error(`${paid.map(i => i.product.name).join(", ")} is already on the bill; tick Free on its line instead.`);
    setLineItems(prev => {
      const next = [...prev];
      for (const { product, quantity } of items) {
        const at = next.findIndex(l => l.product.id === product.id);
        if (at < 0) next.push({ product, quantity, nonChargeable: true });
        else if (next[at].nonChargeable) next[at] = { ...next[at], quantity: next[at].quantity + quantity };
      }
      return next;
    });
  };

  const handlePickPrescription = (productId: string) => {
    if (!customerId) {
      toast.error("Enter the customer's mobile number first, so their prescriptions can be listed.");
      return;
    }
    setRxPickFor(productId);
  };

  const rxPickItem = rxPickFor ? lineItems.find(i => i.product.id === rxPickFor) : undefined;

  const resetDiscounts = () => {
    setSelectedOfferId(undefined);
    setCombos([]);
    setCoupon(null);
    setCouponInput("");
    setCartDiscountValue(0);
    setCartDiscountType('PERCENT');
    setPointsFor(null);
    setRoundToRupee(!!settings?.roundToRupeeDefault);
  };

  // Set default full payment when items change, if not manually overridden
  const handleAutoFillPayment = () => {
    setAmountPaid(grandTotal / 100);
  };

  // With the order stage on, anything to be made or still to be paid is booked
  // as an order; a paid counter sale is billed straight away. The second
  // button does the other.
  const orderStage = !!settings?.orderStage && !direct;
  const bookFirst = orderStage && lineItems.length > 0 && (balanceDue > 0 || lineItems.some((i) => needsLabJob(i.product)));

  const handleSubmit = async (asOrder = bookFirst) => {
    if (lineItems.length === 0) {
      toast.error("Please add at least one product.");
      return;
    }
    
    // `amountPaid` is entered in rupees by the cashier; the wire format is paise.
    const amountPaidCents = toCents(amountPaid);

    if (amountPaid < 0) {
      toast.error("Amount paid cannot be negative.");
      return;
    }
    if (amountPaidCents > grandTotal) {
      toast.error(`Amount paid cannot exceed grand total of ${formatCurrency(grandTotal)}.`);
      return;
    }
    if (pricing.errors.length) {
      toast.error(pricing.errors[0]);
      return;
    }

    const noPower = lineItems.find(i => hasPowerStock(i.product) && !i.powers && !i.prescriptionId);
    if (noPower) {
      toast.error(`Choose the power of ${noPower.product.name}, or add a prescription to it.`);
      return;
    }

    // Either a linked customer, full walk-in details, or nothing (guest). Half-typed details are a mistake.
    const typedSomething = phoneKey(walkIn.phone).length > 0 || walkIn.fullName.trim().length > 0;
    if (!customerId && typedSomething && !hasWalkInDetails(walkIn)) {
      toast.error("Enter the customer's name and a valid mobile number, or leave both blank for a walk-in guest.");
      return;
    }

    if (isSubmitting) return; // Prevent duplicate submissions

    setIsSubmitting(true);
    try {
      const payload = {
        customerId,
        customer: !customerId && hasWalkInDetails(walkIn) ? toInlineCustomerPayload(walkIn) : undefined,
        items: lineItems.map(i => ({
          productId: i.product.id,
          quantity: i.quantity,
          discountPercent: i.discountPercent || 0,
          discountAmount: i.discountAmount || 0,
          prescriptionId: i.prescriptionId || undefined,
          eyes: i.prescriptionId ? i.rxEyes : undefined,
          wearing: i.wearing || undefined,
          nonChargeable: i.nonChargeable || undefined,
          gstPercent: mayChangeGst ? i.gstPercent : undefined,
          saleUnit: i.saleUnit,
          powers: i.powers,
          unitBarcodes: i.unitBarcodes?.length ? i.unitBarcodes : undefined,
        })),
        taxMode,
        asOrder: asOrder || undefined,
        notes: orderNotes.trim() || undefined,
        offerId: selectedOfferId,
        couponCode: coupon?.code || undefined,
        combos: combos.length ? combos : undefined,
        cartDiscount: cartDiscountValue > 0
          ? { type: cartDiscountType, value: cartDiscountType === 'AMOUNT' ? toCents(cartDiscountValue) : cartDiscountValue }
          : undefined,
        loyaltyPointsRedeemed: pointsUsed || undefined,
        roundToRupee,
        deliveryDate: deliveryDate || undefined,
        salespersonId: salespersonId || undefined,
        invoiceNumber: direct && billNumber.trim() ? billNumber.trim() : undefined,
        invoiceDate: direct && billDate ? new Date(billDate).toISOString() : undefined,
        payments: amountPaidCents > 0 ? [{
          method: paymentMethod,
          amount: amountPaidCents,
          reference: paymentMethod !== "CASH" ? referenceNumber : undefined
        }] : undefined
      };

      // Use the stable idempotency key that is tied to current cart state
      const idempotencyKey = sessionIdRef.current ?? `SESS-FALLBACK-${Date.now()}`;
      const newInvoice = await OrderService.createOrder(idempotencyKey, payload);
      // Fetch the full invoice details immediately so we can print it
      const fullInvoice = await OrderService.getOrderById(newInvoice.invoiceId);
      
      toast.success(isOrder(fullInvoice) ? `Order ${fullInvoice.invoiceNumber} booked` : "Order created successfully!");
      // Reset state immediately so useEffect doesn't re-save the draft
      setLineItems([]);
      setWalkIn(EMPTY_WALK_IN);
      setCustomer(null);
      setAmountPaid(0);
      setReferenceNumber("");
      setPaymentMethod("CASH");
      setOrderNotes("");
      setBillNumber("");
      setBillDate("");
      setTaxModeOverride(null);
      resetDiscounts();
      
      setSuccessInvoice(fullInvoice);
      localStorage.removeItem("order_cart_draft");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to create order";
      const data = (err as { data?: { message?: string } })?.data;
      toast.error(data?.message || message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- POS Hotkeys & Focus Management ---
  
  // Ref for the main product search to auto-focus it
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Auto-focus search box after successfully adding a product
  useEffect(() => {
    if (lineItems.length > 0) {
      // Find the input inside the ProductOrderSelector popover trigger or command input
      // Since it's a popover, focusing the trigger button is the way to go
      const searchTrigger = document.getElementById("pos-product-search-btn");
      if (searchTrigger) {
        // Small timeout ensures the DOM has updated and popover closed before refocusing
        setTimeout(() => searchTrigger.focus(), 50);
      }
    }
  }, [lineItems.length]); // Dependency is the length, so it runs after every addition

  // Global F-Key Hotkeys
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ignore if a modal/dialog is open (basic heuristic: check if body has pointer-events: none)
      if (document.body.style.pointerEvents === 'none') return;
      
      // If we are on the Success Screen, listen for Print hotkeys
      if (successInvoice) {
        if (e.key.toLowerCase() === 'p') {
          e.preventDefault();
          handlePrintReceipt();
        } else if (e.key === 'F12') {
          e.preventDefault();
          handlePrintInvoice();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setSuccessInvoice(null); // Return to new order
        }
        return; // Don't process standard POS hotkeys if on success screen
      }

      if (isSubmitting) return;

      switch (e.key) {
        case "F2":
          e.preventDefault();
          const searchBtn = document.getElementById("pos-product-search-btn");
          if (searchBtn) {
            searchBtn.click(); // Opens the popover which auto-focuses its input
          }
          break;
        case "F4":
          e.preventDefault();
          const phoneInput = document.getElementById("pos-customer-phone");
          if (phoneInput instanceof HTMLInputElement) {
            phoneInput.focus();
            phoneInput.select();
          }
          break;
        case "F8":
          e.preventDefault();
          const amountInput = document.getElementById("pos-amount-paid-input");
          if (amountInput) {
            amountInput.focus();
            // Select all text so they can quickly type over it
            if (amountInput instanceof HTMLInputElement) amountInput.select();
          }
          break;
        case "F10":
          e.preventDefault();
          if (lineItems.length > 0) {
            handleSubmit();
          } else {
            toast.error("Cart is empty");
          }
          break;
        case "Escape":
          // Only clear if they are not inside an input (Escape usually blurs inputs)
          if (document.activeElement?.tagName !== 'INPUT' && lineItems.length > 0) {
            e.preventDefault();
            if (confirm("Clear current cart?")) {
              setLineItems([]);
              setAmountPaid(0);
              setWalkIn(EMPTY_WALK_IN);
              setCustomer(null);
              toast.info("Cart cleared");
            }
          }
          break;
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isSubmitting, successInvoice, lineItems.length, handleSubmit, handlePrintReceipt, handlePrintInvoice]);

  if (successInvoice) {
    const successGrand = Number(successInvoice.grandTotal ?? 0);
    const successPaid = Number(successInvoice.paidAmount ?? successInvoice.amountPaid ?? 0);
    const successBalance = Math.max(0, successGrand - successPaid);
    const isAdvance = successBalance > 0 || isOrder(successInvoice);
    return (
      <PageContainer title={isAdvance ? "Order Booked" : "Order Successful"} description="The checkout session has completed.">
        <div className="flex flex-col items-center justify-center p-12 bg-card border rounded-lg mt-12 text-center max-w-3xl mx-auto shadow-sm" data-testid="checkout-success">
          <div className="h-16 w-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-6">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold mb-2">{isOrder(successInvoice) ? "Order Booked" : isAdvance ? "Advance Received" : "Invoice Created!"}</h2>
          <p className="text-muted-foreground mb-2">
            {successInvoice.invoiceNumber ? <span className="font-mono font-medium text-foreground">{successInvoice.invoiceNumber}</span> : null}
            {successInvoice.invoiceNumber ? " · " : ""}
            {isOrder(successInvoice)
              ? "The bill number is given when you deliver the order or confirm the sale."
              : isAdvance
              ? "The order is saved as pending. Collect the balance on delivery."
              : "The order has been successfully saved to the ledger and inventory has been deducted."}
          </p>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm mb-8" data-testid="checkout-success-amounts">
            <span>Total <span className="font-semibold">{formatCurrency(successGrand)}</span></span>
            <span>{isAdvance ? "Advance paid" : "Paid"} <span className="font-semibold text-emerald-600">{formatCurrency(successPaid)}</span></span>
            {isAdvance && <span>Balance due <span className="font-semibold text-destructive">{formatCurrency(successBalance)}</span></span>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full mb-8">
            <Button onClick={() => handlePrintReceipt()} size="lg" className="h-16 text-lg bg-emerald-600 hover:bg-emerald-700 relative">
              <ReceiptText className="mr-2 h-6 w-6" />
              {isAdvance ? "Print Advance Receipt" : "Print Thermal Receipt"}
              <span className="absolute right-4 text-xs font-mono opacity-80 border border-primary-foreground/30 px-1.5 py-0.5 rounded">[P]</span>
            </Button>
            <Button onClick={() => handlePrintInvoice()} size="lg" variant="outline" className="h-16 text-lg relative">
              <FileText className="mr-2 h-6 w-6" />
              {isOrder(successInvoice) ? "Print A4 Order" : "Print A4 Bill"}
              <span className="absolute right-4 text-xs font-mono opacity-60 border border-current/30 px-1.5 py-0.5 rounded">[F12]</span>
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 w-full justify-center pt-4 border-t border-border">
            <Button asChild variant="ghost">
              <Link href={`/orders/${successInvoice.id}`}>
                View Invoice Details
              </Link>
            </Button>
            {isAdvance && (
              <Button asChild variant="ghost">
                <Link href="/orders/pending">Pending Orders</Link>
              </Button>
            )}
            <Button onClick={() => setSuccessInvoice(null)} variant="secondary">
              Start New Order [ESC]
            </Button>
          </div>
        </div>

        {/* Hidden Print Wrapper */}
        <div className="hidden print:block absolute top-0 left-0 w-full bg-white z-[9999]">
          <PrintableInvoice 
            ref={printRef}
            invoice={successInvoice} 
            customer={customer} 
            lineItems={printableLineItems} 
            settings={settings}
          />
          <div className="page-break" style={{ pageBreakBefore: 'always' }} />
          <PrintableReceipt
            ref={receiptRef}
            invoice={successInvoice}
            customer={null}
            lineItems={printableLineItems}
            settings={settings}
          />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={direct ? "Create Bulk Invoice" : "Create Order"}
      description={direct ? "Direct bill: type the customer, add items (from stock or by details), set the bill number and date if needed." : "Start a new billing session and checkout items."}
    >
      <ProductHeader title={direct ? "Direct Invoice" : "New Order Checkout"}>
        <Button variant="outline" asChild disabled={isSubmitting}>
          <Link href="/orders">Cancel</Link>
        </Button>
      </ProductHeader>
      
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        
        {/* LEFT COLUMN: Controls */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Customer Information</CardTitle>
              <CardDescription>Type the mobile number: a known customer fills in automatically, a new one is saved at checkout. Leave blank for a walk-in guest. [F4]</CardDescription>
            </CardHeader>
            <CardContent>
              <WalkInCustomerFields
                value={walkIn}
                onChange={(next, linked) => {
                  setWalkIn(next);
                  setCustomer(linked);
                }}
                required={false}
                disabled={isSubmitting}
                idPrefix="pos-customer"
              />
            </CardContent>
          </Card>

          {/* Order Details: Delivery Date + Salesperson */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Order Details</CardTitle>
              <CardDescription>Optional fields for delivery tracking and staff attribution.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {direct && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="pos-bill-number" className="flex items-center gap-1.5">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                        Bill No.
                      </Label>
                      <Input
                        id="pos-bill-number"
                        value={billNumber}
                        onChange={e => setBillNumber(e.target.value)}
                        placeholder="Leave blank for the next INV number"
                        maxLength={40}
                        disabled={isSubmitting}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="pos-bill-date" className="flex items-center gap-1.5">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        Bill Date &amp; Time
                      </Label>
                      <Input
                        id="pos-bill-date"
                        type="datetime-local"
                        value={billDate}
                        onChange={e => setBillDate(e.target.value)}
                        disabled={isSubmitting}
                      />
                      <p className="text-xs text-muted-foreground">Blank = now. Use it for back-dated or external bills.</p>
                    </div>
                  </>
                )}
                <div className="space-y-2">
                  <Label htmlFor="delivery-date" className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    Delivery Date
                  </Label>
                  <Input
                    id="delivery-date"
                    type="date"
                    value={deliveryDate}
                    onChange={e => setDeliveryDate(e.target.value)}
                    disabled={isSubmitting}
                    min={new Date().toISOString().split('T')[0]}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="salesperson-select" className="flex items-center gap-1.5">
                    <UserCheck className="h-4 w-4 text-muted-foreground" />
                    Salesperson
                  </Label>
                  <Select
                    value={salespersonId ? String(salespersonId) : "__none__"}
                    onValueChange={(val) => setSalespersonId(!val || val === "__none__" ? undefined : val)}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger id="salesperson-select" className="w-full h-10">
                      <SelectValue placeholder="Not assigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Not assigned —</SelectItem>
                      {staffUsers.map((u) => (
                        <SelectItem key={u.id} value={String(u.id)}>
                          {u.fullName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pos-tax-mode" className="flex items-center gap-1.5">
                    <Receipt className="h-4 w-4 text-muted-foreground" />
                    Tax Rule
                  </Label>
                  <Select
                    value={taxMode}
                    onValueChange={(val) => setTaxModeOverride(val ? normalizeTaxMode(val) : null)}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger id="pos-tax-mode" className="w-full h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TAX_MODES.map((m) => (
                        <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{TAX_MODES.find(m => m.value === taxMode)?.hint}</p>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="pos-order-notes">Order Notes</Label>
                  <Textarea
                    id="pos-order-notes"
                    value={orderNotes}
                    onChange={e => setOrderNotes(e.target.value)}
                    placeholder="Printed on the bill, e.g. frame brought by customer"
                    rows={2}
                    maxLength={2000}
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">Order Items</CardTitle>
                <CardDescription>{direct ? "Search stock, or use \"Add new item (not in product list)\" in the search box for items that are not in stock." : "Search manually or scan a barcode to add products."}</CardDescription>
              </div>
              {/* Scanner status indicator */}
              <div className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full transition-colors ${
                isScanning
                  ? "bg-amber-100 text-amber-700 border border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}>
                {isScanning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ScanLine className="h-3 w-3" />
                )}
                {isScanning ? "Looking up..." : "Scanner Active"}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <ProductOrderSelector onAdd={handleAddProduct} disabled={isSubmitting} />
              {freePackages.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Give free:</span>
                  {freePackages.map((p) => (
                    <Button key={p.id} type="button" size="sm" variant="outline" disabled={isSubmitting} title={p.items.map((i) => `${i.quantity} x ${i.name}`).join(", ")} onClick={() => handleAddFreePackage(p)} data-testid="free-package-add">{p.name}</Button>
                  ))}
                </div>
              )}
              
              <div className="pt-2">
                <InvoiceLineItems 
                  items={lineItems} 
                  onChangeQuantity={handleUpdateQuantity}
                  onChangeDiscount={handleUpdateDiscount}
                  onChangeDiscountAmount={handleUpdateDiscountAmount}
                  comboDiscounts={pricing.comboByProduct}
                  onPickPrescription={handlePickPrescription}
                  onEditWearing={setWearingFor}
                  onRemove={handleRemoveProduct}
                  onToggleFree={handleToggleFree}
                  onChangeLine={handleChangeLine}
                  gstRates={mayChangeGst ? ratesWith : undefined}
                  noGst={taxMode === "NONE"}
                  onPickPower={setPowerPickFor}
                  disabled={isSubmitting}
                />
              </div>
            </CardContent>
          </Card>

          {lineItems.filter((i) => i.product.id === powerPickFor).map((i) => (
            <PowerPickerDialog key={i.product.id} product={i.product} value={i.powers} onClose={() => setPowerPickFor(null)} onPick={(powers) => {
              const perUnit = i.saleUnit === "BOX" ? Number(i.product.piecesPerBox) || 1 : 1;
              const pieces = powerTotal(powers);
              if (pieces % perUnit) { toast.error(`A box has ${perUnit} pieces. Choose ${perUnit}, ${perUnit * 2} and so on, or sell by the piece.`); return; }
              handleChangeLine(i.product.id, { powers, quantity: pieces / perUnit });
            }} />
          ))}

          {lineItems.filter((i) => i.product.id === wearingFor).map((i) => (
            <WearingDialog key={i.product.id} productName={i.product.name} value={i.wearing} onClose={() => setWearingFor(null)} onSave={(wearing) => { handleChangeLine(i.product.id, { wearing }); setWearingFor(null); }} />
          ))}

          <PrescriptionPickerDialog
            open={!!rxPickFor}
            onOpenChange={(open) => { if (!open) setRxPickFor(null); }}
            customerId={customerId}
            customerName={customer?.fullName || walkIn.fullName}
            productName={rxPickItem?.product.name}
            current={rxPickItem ? { prescriptionId: rxPickItem.prescriptionId, eyes: rxPickItem.rxEyes } : null}
            onPick={(pick) => {
              if (!rxPickFor) return;
              setLineItems(prev => prev.map(i => i.product.id === rxPickFor
                ? { ...i, prescriptionId: pick?.prescriptionId, rxEyes: pick?.eyes, rxPower: pick?.power || null, powers: undefined }
                : i));
            }}
          />

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-lg">Offers & Discounts</CardTitle>
              <CardDescription>
                Apply a running sale, a combo offer, a coupon the customer brings, or a discount on the whole bill.
                {settings?.discountRules?.maxCartPercent != null || settings?.discountRules?.maxLinePercent != null ? (
                  <> Limits: item {settings?.discountRules?.maxLinePercent ?? 100}% · bill {settings?.discountRules?.maxCartPercent ?? 100}%.</>
                ) : null}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {saleOffers.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-medium flex items-center gap-2"><Tag className="h-4 w-4 text-primary" /> Sale offers</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {saleOffers.map(offer => {
                      const restricted = !!(offer.applicableProducts?.length || offer.applicableCategories?.length);
                      const hasEligibleItems = !restricted || lineItems.some(item =>
                        (offer.applicableProducts?.length && offer.applicableProducts.includes(item.product.id)) ||
                        (offer.applicableCategories?.length && item.product.categoryId && offer.applicableCategories.includes(String(item.product.categoryId)))
                      );
                      const isEligible = totals.subtotal >= (offer.minOrderValue || 0) && hasEligibleItems;
                      const selected = selectedOfferId === offer.id;
                      return (
                        <button
                          type="button"
                          key={offer.id}
                          data-testid={`sale-offer-${offer.id}`}
                          disabled={!isEligible || isSubmitting}
                          onClick={() => setSelectedOfferId(selected ? undefined : offer.id)}
                          className={`text-left p-3 rounded-lg border-2 transition-all ${!isEligible ? 'opacity-50 cursor-not-allowed bg-muted border-transparent' : selected ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}
                        >
                          <div className="font-semibold text-sm mb-1">{offer.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {offer.type === 'PERCENTAGE' ? `${offer.value}% OFF` : `${formatCurrency(offer.value)} OFF`}
                          </div>
                          {offer.minOrderValue > 0 && (
                            <div className="text-[10px] text-muted-foreground mt-2">Min: {formatCurrency(offer.minOrderValue)}</div>
                          )}
                          {restricted && <div className="text-[10px] text-primary/70 mt-1">Specific items only</div>}
                          {!isEligible && (
                            <div className="text-[10px] text-destructive mt-1 font-medium">
                              {totals.subtotal < (offer.minOrderValue || 0) ? `Add ${formatCurrency((offer.minOrderValue || 0) - totals.subtotal)} more` : "No eligible items in cart"}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {comboChoices.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-medium flex items-center gap-2"><Layers className="h-4 w-4 text-primary" /> Combo offers</div>
                  <div className="space-y-2">
                    {comboChoices.map(({ offer, applied, pairs }) => {
                      const nameOf = (id: string) => lineItems.find(i => i.product.id === id)?.product.name || id;
                      return (
                        <div key={offer.id} className="rounded-lg border p-3 space-y-2" data-testid={`combo-offer-${offer.id}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-sm">{offer.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {offer.discountHighPercent || 0}% off the higher-priced item, {offer.discountLowPercent || 0}% off the other
                              </div>
                            </div>
                            {pairs.length > 0 && (
                              <Button
                                type="button" size="sm" variant="outline" disabled={isSubmitting}
                                onClick={() => setCombos(prev => [...prev, { offerId: offer.id, productIdA: pairs[0].a.productId, productIdB: pairs[0].b.productId }])}
                              >
                                Apply to {nameOf(pairs[0].a.productId)} + {nameOf(pairs[0].b.productId)}
                              </Button>
                            )}
                          </div>
                          {applied.map((c) => (
                            <div key={`${c.productIdA}-${c.productIdB}`} className="flex items-center justify-between text-xs bg-emerald-500/10 text-emerald-700 rounded px-2 py-1">
                              <span>Applied: {nameOf(c.productIdA)} + {nameOf(c.productIdB)} · -{formatCurrency((pricing.comboByProduct[c.productIdA] || 0) + (pricing.comboByProduct[c.productIdB] || 0))}</span>
                              <button type="button" aria-label="Remove combo" className="p-0.5 hover:text-destructive" disabled={isSubmitting}
                                onClick={() => setCombos(prev => prev.filter((x) => x !== c))}>
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          {applied.length === 0 && pairs.length === 0 && (
                            <div className="text-[11px] text-muted-foreground">Add both items to the cart to use this combo.</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium flex items-center gap-2"><TicketPercent className="h-4 w-4 text-primary" /> Coupon code</Label>
                  {!coupon && personalCoupons.length > 0 && (
                    <div className="space-y-1" data-testid="personal-coupons">
                      {personalCoupons.map(o => (
                        <div key={o.id} className="flex items-center justify-between rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/20 px-3 py-2 text-sm">
                          <span>{o.source === 'BIRTHDAY' ? '🎂 Birthday coupon' : 'Customer coupon'} <span className="font-mono font-semibold">{o.code}</span> · {o.type === 'PERCENTAGE' ? `${o.value}% off` : `${formatCurrency(o.value)} off`}</span>
                          <Button type="button" size="sm" variant="outline" onClick={() => { setCoupon(o); setCouponInput(""); }} disabled={isSubmitting}>Apply</Button>
                        </div>
                      ))}
                    </div>
                  )}
                  {coupon ? (
                    <div className="flex items-center justify-between rounded-md border bg-emerald-500/10 px-3 py-2 text-sm" data-testid="applied-coupon">
                      <span className="font-mono font-semibold">{coupon.code}</span>
                      <span className="text-xs text-muted-foreground">{coupon.type === 'PERCENTAGE' ? `${coupon.value}% off` : `${formatCurrency(coupon.value)} off`}</span>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setCoupon(null)} disabled={isSubmitting}>Remove</Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        id="pos-coupon"
                        value={couponInput}
                        onChange={e => setCouponInput(e.target.value.toUpperCase())}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
                        placeholder="Enter coupon code"
                        className="font-mono uppercase"
                        disabled={isSubmitting}
                      />
                      <Button type="button" variant="outline" onClick={applyCoupon} disabled={isSubmitting || !couponInput.trim()}>Apply</Button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Discount on whole bill</Label>
                  <div className="flex gap-2">
                    <Input
                      id="pos-cart-discount"
                      type="number" min={0} step="0.01"
                      value={cartDiscountValue || ""}
                      onChange={e => setCartDiscountValue(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0"
                      className="hide-arrows"
                      disabled={isSubmitting}
                    />
                    <div className="flex rounded-md border overflow-hidden shrink-0">
                      {(['PERCENT', 'AMOUNT'] as const).map(t => (
                        <button
                          type="button" key={t}
                          data-testid={`cart-discount-${t}`}
                          onClick={() => setCartDiscountType(t)}
                          className={`px-3 text-sm ${cartDiscountType === t ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'}`}
                          disabled={isSubmitting}
                        >
                          {t === 'PERCENT' ? '%' : '₹'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                    <input type="checkbox" id="pos-round-off" className="h-4 w-4" checked={roundToRupee} onChange={e => setRoundToRupee(e.target.checked)} disabled={isSubmitting} />
                    Round off the grand total to the nearest rupee
                  </label>
                </div>
              </div>

              {pointsHeld > 0 && customer && (
                <div className="space-y-2" data-testid="loyalty-box">
                  <Label htmlFor="pos-loyalty-points" className="text-sm font-medium flex items-center gap-2"><Gift className="h-4 w-4 text-primary" /> Loyalty points</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="pos-loyalty-points"
                      type="number" min={0} step={1}
                      value={pointsUsed || ""}
                      onChange={e => setPointsFor({ customerId: customer.id, points: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                      placeholder="0"
                      className="hide-arrows w-32"
                      disabled={isSubmitting}
                    />
                    <Button type="button" variant="outline" onClick={() => setPointsFor({ customerId: customer.id, points: pricing.points.max })} disabled={isSubmitting || pricing.points.max === 0 || pricing.points.max < loyalty.minPoints}>Use {pricing.points.max}</Button>
                    {pricing.points.used > 0 && <span className="text-sm text-emerald-600">{formatCurrency(pricing.points.used * loyalty.pointValue)} off the total</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">{customer.fullName} has {pointsHeld.toLocaleString("en-IN")} points. {describeUse(loyalty)}.</p>
                </div>
              )}

              {pricing.errors.length > 0 && (
                <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive space-y-1" data-testid="pricing-errors">
                  {pricing.errors.map((e, i) => <div key={i}>{e}</div>)}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle className="text-lg">Payment</CardTitle>
                  <CardDescription>Record immediate payment for this order.</CardDescription>
                </div>
                {grandTotal > 0 && Math.round(amountPaid * 100) !== grandTotal && (
                  <Button variant="secondary" size="sm" onClick={handleAutoFillPayment} disabled={isSubmitting}>
                    Fill Full Amount
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <PaymentSection 
                method={paymentMethod}
                amount={amountPaid}
                reference={referenceNumber}
                onMethodChange={setPaymentMethod}
                onAmountChange={setAmountPaid}
                onReferenceChange={setReferenceNumber}
                disabled={isSubmitting || lineItems.length === 0}
              />
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Live Preview */}
        <div className="lg:col-span-1">
          <div className="lg:sticky lg:top-6">
            <Card className="border-primary/20 shadow-md gap-0 py-0">
              <CardHeader className="bg-primary/5 py-4 border-b">
                <CardTitle className="flex items-center gap-2 text-primary">
                  <Receipt className="h-5 w-5" />
                  Live Preview
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="p-6 pb-2">
                  <div className="text-sm font-medium mb-1 text-muted-foreground uppercase tracking-wider">Bill To</div>
                  <div className="font-semibold text-lg">
                    {customer ? customer.fullName : hasWalkInDetails(walkIn) ? walkIn.fullName.trim() : "Walk-in Customer"}
                  </div>
                  {(customer || hasWalkInDetails(walkIn)) && (
                    <div className="text-sm text-muted-foreground mt-1">
                      {customer ? customer.phone || customer.email : `${walkIn.phone.trim()} · new customer`}
                    </div>
                  )}
                </div>

                <div className="px-6 py-4 space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Items ({lineItems.length})</span>
                    <span className="font-medium">{formatCurrency(totals.subtotal)}</span>
                  </div>
                  {([
                    ["Item discounts", breakdown.lineDiscount],
                    ["Combo offer", breakdown.comboDiscount],
                    [selectedOfferId ? `Offer: ${availableOffers.find(o => o.id === selectedOfferId)?.name || ''}` : "Offer", breakdown.offerDiscount],
                    [coupon ? `Coupon ${coupon.code}` : "Coupon", breakdown.couponDiscount],
                    ["Bill discount", breakdown.cartDiscount],
                    [`${pricing.points.used} loyalty points${breakdown.pointsDiscount < pricing.points.used * loyalty.pointValue ? ' (before GST)' : ''}`, breakdown.pointsDiscount],
                  ] as [string, number][]).filter(([, v]) => v > 0).map(([label, v]) => (
                    <div key={label} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="font-medium text-emerald-600">-{formatCurrency(v)}</span>
                    </div>
                  ))}
                  {totals.discountTotal === 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Discount</span>
                      <span className="font-medium text-emerald-600">-{formatCurrency(0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{taxMode === 'INCLUSIVE' ? 'GST (included in prices)' : taxMode === 'NONE' ? 'Tax (not applicable)' : 'Tax'}</span>
                    <span className="font-medium" data-testid="pos-tax-total">{formatCurrency(totals.taxTotal)}</span>
                  </div>
                  {breakdown.roundOff !== 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Round off</span>
                      <span className="font-medium">{breakdown.roundOff > 0 ? '+' : '-'}{formatCurrency(Math.abs(breakdown.roundOff))}</span>
                    </div>
                  )}
                </div>

                <div className="bg-muted/30 p-6 border-y">
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-semibold text-foreground">Grand Total</span>
                    <span className="text-xl font-bold text-primary">{formatCurrency(grandTotal)}</span>
                  </div>
                  
                  <div className="flex justify-between items-center text-sm mt-4">
                    <span className="text-muted-foreground">Amount Paid [F8]</span>
                    <span className={`font-medium ${Math.round(amountPaid * 100) > grandTotal ? 'text-destructive' : 'text-emerald-600'}`}>
                      {formatCurrency(Math.round(amountPaid * 100))}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm mt-2">
                    <span className="text-muted-foreground font-medium">Balance Due</span>
                    <span className="font-semibold">{formatCurrency(balanceDue)}</span>
                  </div>
                  
                  {Math.round(amountPaid * 100) > grandTotal && (
                    <div className="text-xs text-destructive text-right mt-1 font-medium">
                      Amount exceeds grand total
                    </div>
                  )}
                </div>
              </CardContent>
              <div className="p-6 bg-card rounded-b-lg">
                <Button 
                  className="w-full h-12 text-lg relative" 
                  size="lg" 
                  disabled={isSubmitting || lineItems.length === 0}
                  onClick={() => handleSubmit()}
                  id="checkout-submit"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-5 w-5" />
                      {bookFirst ? "Book Order" : (!orderStage && lineItems.length > 0 && balanceDue > 0) ? "Book Order & Advance Receipt" : "Complete Checkout"}
                      <span className="absolute right-4 text-xs font-mono opacity-60 border border-primary-foreground/30 px-1.5 py-0.5 rounded">[F10]</span>
                    </>
                  )}
                </Button>
                {orderStage && lineItems.length > 0 && (
                  <Button id="checkout-other" variant="outline" className="mt-2 w-full" disabled={isSubmitting} onClick={() => handleSubmit(!bookFirst)}>
                    {bookFirst ? "Bill it now instead" : "Book as an order instead"}
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </div>

      </div>
    </PageContainer>
  );
}


