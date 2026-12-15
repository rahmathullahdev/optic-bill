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
import { ProductOrderSelector } from "@/components/orders/ProductOrderSelector";
import { InvoiceLineItems, InvoiceLineItem } from "@/components/orders/InvoiceLineItems";
import { PaymentSection } from "@/components/orders/PaymentSection";
import { OrderService } from "@/services/order.service";
import { OfferService } from "@/services/offer.service";
import { ApiProduct, ProductService } from "@/services/product.service";
import { CustomerService } from "@/services/customer.service";
import { ApiCustomer } from "@/types/customer";
import { PaymentMethod, ApiInvoice } from "@/types/order";
import { Offer } from "@/types/offer";
import { toast } from "sonner";
import { Loader2, Receipt, Save, CheckCircle2, ScanLine, Printer, ReceiptText, FileText, Calendar, UserCheck } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { toCents } from "@/lib/billing";
import Link from "next/link";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { useFetch } from "@/hooks/useApi";
import { PrintableInvoice } from "@/components/orders/print/PrintableInvoice";
import { PrintableReceipt } from "@/components/invoices/PrintableReceipt";
import { useReactToPrint } from "react-to-print";
import { SettingsService, ApiSettings } from "@/services/settings.service";

export default function CreateOrderPage() {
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
  
  // Load users for salesperson dropdown
  const { data: usersResponse } = useFetch<{ success: boolean; data: { id: string; fullName: string; role: string }[] }>('/users');
  const staffUsers = usersResponse?.data || [];
  
  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [referenceNumber, setReferenceNumber] = useState<string>("");

  // Offers State
  const [availableOffers, setAvailableOffers] = useState<Offer[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState<string | undefined>();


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
          if (parsed.customer) setCustomer(parsed.customer);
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

        // Load active offers
        OfferService.getOffers({ status: 'ACTIVE' }).then(offers => {
          setAvailableOffers(offers);
        }).catch(console.error);

        // Load store settings for printing
        SettingsService.getSettings().then(s => {
          setSettings(s);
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

  const totals = useMemo(() => {
    let sub = 0;
    let tax = 0;
    let lineDiscount = 0;
    lineItems.forEach(item => {
      const itemBase = item.product.sellingPrice * item.quantity;
      const itemDiscAmt = Math.round(itemBase * ((item.discountPercent || 0) / 100));
      const itemTotal = itemBase - itemDiscAmt;
      const itemTax = Math.round((itemTotal * (item.product.gstPercent || 0)) / 100);
      sub += itemBase;
      lineDiscount += itemDiscAmt;
      tax += itemTax;
    });

    let offerDiscount = 0;
    const subAfterLineDisc = sub - lineDiscount;
    if (selectedOfferId) {
      const offer = availableOffers.find(o => o.id === selectedOfferId);
      if (offer && subAfterLineDisc >= (offer.minOrderValue || 0)) {
        
        let eligibleSubtotal = subAfterLineDisc;
        if (offer.applicableProducts?.length || offer.applicableCategories?.length) {
          eligibleSubtotal = 0;
          lineItems.forEach(item => {
            let isEligible = false;
            if (offer.applicableProducts?.length && offer.applicableProducts.includes(item.product.id)) {
               isEligible = true;
            } else if (offer.applicableCategories?.length && item.product.categoryId && offer.applicableCategories.includes(item.product.categoryId)) {
               isEligible = true;
            }
            if (isEligible) {
               const base = item.product.sellingPrice * item.quantity;
               const disc = Math.round(base * ((item.discountPercent || 0) / 100));
               eligibleSubtotal += (base - disc);
            }
          });
        }

        if (eligibleSubtotal > 0) {
          if (offer.type === 'PERCENTAGE') {
            offerDiscount = Math.round((eligibleSubtotal * offer.value) / 100);
          } else {
            offerDiscount = offer.value;
          }
          if (offerDiscount > subAfterLineDisc + tax) offerDiscount = subAfterLineDisc + tax;
        }
      }
    }

    const totalDiscount = lineDiscount + offerDiscount;
    return {
      subtotal: sub,
      taxTotal: tax,
      discountTotal: totalDiscount,
      lineDiscount,
      offerDiscount,
      grandTotal: sub + tax - totalDiscount
    };
  }, [lineItems, selectedOfferId, availableOffers]);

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
    if (!successInvoice?.lines) return [];
    return successInvoice.lines.map((line) => ({
      product: {
        id: line.productId,
        name: line.productName || `Item ${line.productId}`,
        sku: line.productSku,
        sellingPrice: line.unitPrice,
      } as any,
      quantity: line.quantity,
    }));
  }, [successInvoice]);

  // Handlers
  const handleAddProduct = (product: ApiProduct) => {
    setLineItems((prev) => {
      const existing = prev.find(i => i.product.id === product.id);
      if (existing) {
        return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { product, quantity: 1 }];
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
        p => p.barcode?.toLowerCase() === barcode.toLowerCase() ||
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
      const stock = Number((match as any).stockQuantity ?? (match as any).stock ?? 0);
      if ((match as any).trackInventory !== false && stock <= 0) {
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
  }, [isSubmitting]);

  // Attach the global scanner listener
  useBarcodeScanner({ onScan: handleBarcodeScan, disabled: isSubmitting });

  const handleUpdateQuantity = (productId: string, qty: number) => {
    setLineItems((prev) => prev.map(i => i.product.id === productId ? { ...i, quantity: qty } : i));
  };

  const handleRemoveProduct = (productId: string) => {
    setLineItems((prev) => prev.filter(i => i.product.id !== productId));
  };

  const handleUpdateDiscount = (productId: string, discountPercent: number) => {
    setLineItems(prev => prev.map(i => i.product.id === productId ? { ...i, discountPercent } : i));
  };

  // Set default full payment when items change, if not manually overridden
  const handleAutoFillPayment = () => {
    setAmountPaid(grandTotal / 100);
  };

  const handleSubmit = async () => {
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
        items: lineItems.map(i => ({ productId: i.product.id, quantity: i.quantity, discountPercent: i.discountPercent || 0 })),
        offerId: selectedOfferId,
        deliveryDate: deliveryDate || undefined,
        salespersonId: salespersonId || undefined,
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
      
      toast.success("Order created successfully!");
      // Reset state immediately so useEffect doesn't re-save the draft
      setLineItems([]);
      setWalkIn(EMPTY_WALK_IN);
      setCustomer(null);
      setAmountPaid(0);
      setReferenceNumber("");
      setPaymentMethod("CASH");
      setSelectedOfferId(undefined);
      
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
    return (
      <PageContainer title="Order Successful" description="The checkout session has completed.">
        <div className="flex flex-col items-center justify-center p-12 bg-card border rounded-lg mt-12 text-center max-w-3xl mx-auto shadow-sm">
          <div className="h-16 w-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-6">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold mb-2">Invoice Created!</h2>
          <p className="text-muted-foreground mb-8">
            The order has been successfully saved to the ledger and inventory has been deducted.
          </p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full mb-8">
            <Button onClick={() => handlePrintReceipt()} size="lg" className="h-16 text-lg bg-emerald-600 hover:bg-emerald-700 relative">
              <ReceiptText className="mr-2 h-6 w-6" />
              Print Thermal Receipt
              <span className="absolute right-4 text-xs font-mono opacity-80 border border-primary-foreground/30 px-1.5 py-0.5 rounded">[P]</span>
            </Button>
            <Button onClick={() => handlePrintInvoice()} size="lg" variant="outline" className="h-16 text-lg relative">
              <FileText className="mr-2 h-6 w-6" />
              Print A4 Bill
              <span className="absolute right-4 text-xs font-mono opacity-60 border border-current/30 px-1.5 py-0.5 rounded">[F12]</span>
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 w-full justify-center pt-4 border-t border-border">
            <Button asChild variant="ghost">
              <Link href={`/orders/${successInvoice.id}`}>
                View Invoice Details
              </Link>
            </Button>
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
    <PageContainer title="Create Order" description="Start a new billing session and checkout items.">
      <ProductHeader title="New Order Checkout">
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
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">Order Items</CardTitle>
                <CardDescription>Search manually or scan a barcode to add products.</CardDescription>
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
              
              <div className="pt-2">
                <InvoiceLineItems 
                  items={lineItems} 
                  onChangeQuantity={handleUpdateQuantity}
                  onChangeDiscount={handleUpdateDiscount}
                  onRemove={handleRemoveProduct}
                  disabled={isSubmitting}
                />
              </div>
            </CardContent>
          </Card>

          {availableOffers.length > 0 && (
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Offers & Promotions</CardTitle>
                <CardDescription>Select an applicable offer to apply to this order.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {availableOffers.map(offer => {
                    let hasEligibleItems = true;
                    if (offer.applicableProducts?.length || offer.applicableCategories?.length) {
                      hasEligibleItems = lineItems.some(item => 
                        (offer.applicableProducts?.length && offer.applicableProducts.includes(item.product.id)) ||
                        (offer.applicableCategories?.length && item.product.categoryId && offer.applicableCategories.includes(item.product.categoryId))
                      );
                    }
                    const isEligible = totals.subtotal >= (offer.minOrderValue || 0) && hasEligibleItems;
                    
                    return (
                      <div 
                        key={offer.id}
                        onClick={() => {
                          if (isEligible) {
                            setSelectedOfferId(offer.id === selectedOfferId ? undefined : offer.id);
                          }
                        }}
                        className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${!isEligible ? 'opacity-50 cursor-not-allowed bg-muted border-transparent' : selectedOfferId === offer.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}
                      >
                        <div className="font-semibold text-sm mb-1">{offer.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {offer.type === 'PERCENTAGE' ? `${offer.value}% OFF` : `₹${(offer.value / 100).toFixed(2)} OFF`}
                        </div>
                        {offer.minOrderValue > 0 && (
                          <div className="text-[10px] text-muted-foreground mt-2">
                            Min: ₹{(offer.minOrderValue / 100).toFixed(2)}
                          </div>
                        )}
                        {(offer.applicableProducts?.length || offer.applicableCategories?.length) ? (
                          <div className="text-[10px] text-primary/70 mt-1">
                            Specific items only
                          </div>
                        ) : null}
                        {!isEligible && (
                          <div className="text-[10px] text-destructive mt-1 font-medium">
                            {totals.subtotal < (offer.minOrderValue || 0) ? `Add ₹${(((offer.minOrderValue || 0) - totals.subtotal) / 100).toFixed(2)} more` : "No eligible items in cart"}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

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
            <Card className="border-primary/20 shadow-md">
              <CardHeader className="bg-primary/5 pb-4 border-b">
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
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Discount</span>
                    <span className="font-medium text-emerald-600">-{formatCurrency(totals.discountTotal)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Tax</span>
                    <span className="font-medium">{formatCurrency(totals.taxTotal)}</span>
                  </div>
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
                  onClick={handleSubmit}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-5 w-5" />
                      Complete Checkout
                      <span className="absolute right-4 text-xs font-mono opacity-60 border border-primary-foreground/30 px-1.5 py-0.5 rounded">[F10]</span>
                    </>
                  )}
                </Button>
              </div>
            </Card>
          </div>
        </div>

      </div>
    </PageContainer>
  );
}


