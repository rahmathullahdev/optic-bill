import { Minus, Plus, Trash2, AlertCircle, Ruler, Stethoscope } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiProduct } from "@/services/product.service";
import type { GstRate } from "@/hooks/useGstRates";
import { needsLabJob } from "@/lib/products/product-type";
import { hasPowerStock, powerLabel, powersFromRx, type PowerQty } from "@/lib/inventory/powers";
import { wearingLines, type Wearing } from "@/lib/prescriptions/wearing";
import { powerSnapshotLines, type RxEye, type RxPowerSnapshot } from "@/lib/prescriptions/power";

export interface InvoiceLineItem {
  product: ApiProduct;
  quantity: number;
  /** Given free with the order: billed at zero. */
  nonChargeable?: boolean;
  /** Discount percentage on this line (0–100) */
  discountPercent?: number;
  /** GST % of this line on this bill, when it is not the product's. */
  gstPercent?: number;
  /** Flat discount on this line, in paise, applied after the percentage */
  discountAmount?: number;
  /** Prescription a lens line is made to, and for which eye(s). */
  prescriptionId?: string;
  rxEyes?: RxEye[];
  /** Power copied from that prescription, for the live preview and prints. */
  rxPower?: RxPowerSnapshot | null;
  /** Frame fitting measurements for the lab. */
  wearing?: Wearing | null;
  /** Contact lenses sold by the whole box. */
  saleUnit?: "BOX";
  /** Lens powers to take from stock, when there is no prescription. */
  powers?: PowerQty;
  /** Barcodes of the pieces scanned. */
  unitBarcodes?: string[];
  /** Extra lines under the name on prints and on saved bills. */
  details?: string[];
}

/** Price of one unit sold: a box or a piece. */
export const linePrice = (item: InvoiceLineItem) => (item.saleUnit === "BOX" ? Number(item.product.boxPrice) || 0 : item.product.sellingPrice);
export const lineGst = (item: InvoiceLineItem) => item.gstPercent ?? (Number(item.product.gstPercent) || 0);
/** Pieces the line takes from stock. */
export const piecesOf = (item: InvoiceLineItem) => item.quantity * (item.saleUnit === "BOX" ? Number(item.product.piecesPerBox) || 1 : 1);

interface InvoiceLineItemsProps {
  items: InvoiceLineItem[];
  onChangeQuantity: (productId: string, newQuantity: number) => void;
  onChangeDiscount?: (productId: string, discountPercent: number) => void;
  onChangeDiscountAmount?: (productId: string, discountAmount: number) => void;
  /** Combo-offer discount already applied per product (paise), shown under the line total */
  comboDiscounts?: Record<string, number>;
  /** Opens the prescription picker for a lens line; the button only shows when provided. */
  onPickPrescription?: (productId: string) => void;
  /** Opens the frame fitting measurements of a lens line. */
  onEditWearing?: (productId: string) => void;
  onRemove: (productId: string) => void;
  /** Shows a "Free" tick on each line for items given with the order at no charge. */
  onToggleFree?: (productId: string, free: boolean) => void;
  /** Sale choices of one line: box or piece, powers, scanned pieces. Their controls only show when provided. */
  onChangeLine?: (productId: string, patch: Partial<InvoiceLineItem>) => void;
  /** Rates to choose the line's GST from. Without it the rate is only shown. */
  gstRates?: (current: number) => GstRate[];
  /** The bill charges no GST, so no rate is shown. */
  noGst?: boolean;
  /** Opens the list of powers in stock. */
  onPickPower?: (productId: string) => void;
  disabled?: boolean;
}

/** The GST % billed on a line; a list to pick from when this person may change it. */
function LineGst({ item, rates, onChangeLine, disabled }: { item: InvoiceLineItem; rates?: InvoiceLineItemsProps["gstRates"]; onChangeLine?: InvoiceLineItemsProps["onChangeLine"]; disabled?: boolean }) {
  const own = Number(item.product.gstPercent) || 0;
  const rate = lineGst(item);
  if (!rates || !onChangeLine) return item.product.gstPercent === undefined ? null : <div className="mt-1 text-xs" data-testid="line-gst">GST {rate}%</div>;
  const options = rates(own).some((r) => r.value === rate) ? rates(own) : [...rates(own), { value: rate, label: "" }];
  return (
    <label className="mt-1 flex items-center justify-end gap-1 text-xs">GST
      <select aria-label={`GST on ${item.product.name}`} data-testid="line-gst" disabled={disabled} value={rate} className="h-7 rounded-md border border-input bg-background px-1 text-xs text-foreground" onChange={(e) => onChangeLine(item.product.id, { gstPercent: Number(e.target.value) === own ? undefined : Number(e.target.value) })}>
        {options.map((r) => <option key={r.value} value={r.value}>{r.value}%</option>)}
      </select>
    </label>
  );
}

/** Box or piece, the power taken from stock, and scanned pieces. */
function LineStock({ item, onChangeLine, onPickPower, disabled }: { item: InvoiceLineItem; onChangeLine?: InvoiceLineItemsProps["onChangeLine"]; onPickPower?: InvoiceLineItemsProps["onPickPower"]; disabled?: boolean }) {
  const { product } = item;
  if (!onChangeLine) return item.details?.length ? <div className="text-xs text-muted-foreground">{item.details.map((d) => <div key={d}>{d}</div>)}</div> : null;
  const boxed = Number(product.piecesPerBox) > 1 && Number(product.boxPrice) > 0;
  const byPower = hasPowerStock(product);
  const fromRx = byPower && !item.powers && item.rxPower ? powersFromRx(item.rxPower, piecesOf(item), product.powerStockAdd === true) : null;
  const powers = item.powers || (fromRx && typeof fromRx !== "string" ? fromRx : null);
  if (!boxed && !byPower && !item.unitBarcodes?.length) return null;
  return (
    <div className="mt-1 space-y-1 text-xs">
      {boxed && (
        <div className="inline-flex overflow-hidden rounded-md border" role="group" aria-label="Sell by">
          {([["BOX", `Box of ${product.piecesPerBox}`], [undefined, "Piece"]] as const).map(([unit, label]) => (
            <button key={label} type="button" disabled={disabled} aria-pressed={item.saleUnit === unit} className={item.saleUnit === unit ? "bg-primary px-2 py-1 text-primary-foreground" : "px-2 py-1 hover:bg-muted"} onClick={() => onChangeLine(product.id, { saleUnit: unit, powers: undefined })}>{label}</button>
          ))}
        </div>
      )}
      {byPower && (
        <div data-testid="line-power">
          {onPickPower && !item.rxPower && <Button type="button" size="sm" variant={item.powers ? "secondary" : "outline"} className="h-6 px-2 text-xs" disabled={disabled} onClick={() => onPickPower(product.id)}>{item.powers ? "Change power" : "Choose power"}</Button>}
          {typeof fromRx === "string" && <div className="text-destructive">{fromRx}</div>}
          {powers && Object.entries(powers).map(([k, q]) => {
            const have = Number(product.powerStock?.[k]) || 0;
            return <div key={k} className={have < q ? "font-mono text-destructive" : "font-mono text-muted-foreground"}>{powerLabel(k)} x {q} ({have} in stock)</div>;
          })}
        </div>
      )}
      {!!item.unitBarcodes?.length && <div className="text-muted-foreground" data-testid="line-units">Scanned {item.unitBarcodes.join(", ")}</div>}
    </div>
  );
}

/** The "Rx" button and the chosen power, shown under a lens line. */
function LinePrescription({ item, onPick, onEditWearing, disabled }: { item: InvoiceLineItem; onPick?: (productId: string) => void; onEditWearing?: (productId: string) => void; disabled?: boolean }) {
  if (!onPick || !needsLabJob(item.product as any)) return null;
  const lines = powerSnapshotLines(item.rxPower);
  const fitting = wearingLines(item.wearing);
  const forSpectacles = String(item.product.productType || "").toUpperCase() !== "CONTACT_LENS";
  return (
    <div className="mt-1 flex flex-wrap items-start gap-x-2 gap-y-0.5 text-xs">
      <Button
        type="button"
        variant={item.prescriptionId ? "secondary" : "outline"}
        size="sm"
        className="h-6 px-2 text-xs"
        disabled={disabled}
        onClick={() => onPick(item.product.id)}
        data-testid={`line-rx-${item.product.id}`}
      >
        <Stethoscope className="h-3 w-3 mr-1" />
        {item.prescriptionId ? `Rx ${item.rxPower?.prescriptionNumber || ""} (${(item.rxEyes || []).join("+") || "R+L"})` : "Add prescription"}
      </Button>
      {onEditWearing && forSpectacles && (
        <Button type="button" variant={fitting.length ? "secondary" : "outline"} size="sm" className="h-6 px-2 text-xs" disabled={disabled} onClick={() => onEditWearing(item.product.id)} data-testid={`line-wearing-${item.product.id}`}>
          <Ruler className="h-3 w-3 mr-1" />{fitting.length ? "Fitting added" : "Add fitting"}
        </Button>
      )}
      {lines.length > 0 && (
        <div className="text-muted-foreground font-mono" data-testid={`line-rx-power-${item.product.id}`}>
          {lines.map((t) => <div key={t}>{t}</div>)}
        </div>
      )}
      {fitting.length > 0 && <div className="basis-full text-muted-foreground">{fitting.map((t) => <div key={t}>{t}</div>)}</div>}
    </div>
  );
}

export function InvoiceLineItems({ items, onChangeQuantity, onChangeDiscount, onChangeDiscountAmount, comboDiscounts = {}, onPickPrescription, onEditWearing, onRemove, onToggleFree, onChangeLine, gstRates, noGst, onPickPower, disabled }: InvoiceLineItemsProps) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 text-center border border-dashed rounded-md bg-muted/20">
        <AlertCircle className="h-8 w-8 text-muted-foreground mb-3 opacity-50" />
        <h3 className="text-sm font-medium text-foreground">No Items Selected</h3>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs">
          Search and add products from above to build this invoice.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-md border bg-card overflow-hidden">
      <div className="grid grid-cols-12 gap-2 bg-muted/50 p-3 text-xs font-medium text-muted-foreground border-b hidden sm:grid">
        <div className="col-span-4">Product Details</div>
        <div className="col-span-2 text-right">Unit Price</div>
        <div className="col-span-2 text-center">Qty</div>
        <div className="col-span-2 text-center">Discount</div>
        <div className="col-span-2 text-right pr-2">Total</div>
      </div>
      <div className="divide-y">
        {items.map((item) => {
          const { product, quantity, discountPercent = 0, discountAmount = 0 } = item;
          const baseTotal = item.nonChargeable ? 0 : linePrice(item) * quantity;
          const comboAmt = comboDiscounts[product.id] || 0;
          const discountAmt = Math.min(baseTotal, Math.round(baseTotal * (discountPercent / 100)) + Math.round(discountAmount) + comboAmt);
          const lineTotal = baseTotal - discountAmt;

          return (
            <div key={product.id} className="p-3 sm:p-0 flex flex-col sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center hover:bg-muted/30 transition-colors">
              {/* Mobile: Product Name & Delete */}
              <div className="flex justify-between items-start sm:hidden mb-2">
                <div>
                  <div className="font-medium text-sm">{product.name}</div>
                  <LinePrescription item={item} onPick={onPickPrescription} onEditWearing={onEditWearing} disabled={disabled} />
                  <LineStock item={item} onChangeLine={onChangeLine} onPickPower={onPickPower} disabled={disabled} />
                </div>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="h-6 w-6 text-destructive hover:bg-destructive/10 -mt-1 -mr-1"
                  onClick={() => onRemove(product.id)}
                  disabled={disabled}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              {/* Desktop: Details */}
              <div className="sm:col-span-4 sm:p-3 sm:border-r border-transparent flex justify-between items-center hidden sm:flex">
                <div className="flex flex-col min-w-0 pr-2">
                  <span className="font-medium text-sm truncate">{product.name}</span>
                  <span className="text-xs text-muted-foreground">SKU: {product.sku}</span>
                  <LinePrescription item={item} onPick={onPickPrescription} onEditWearing={onEditWearing} disabled={disabled} />
                  <LineStock item={item} onChangeLine={onChangeLine} onPickPower={onPickPower} disabled={disabled} />
                </div>
              </div>

              {/* Unit Price */}
              <div className="flex justify-between items-center sm:block sm:col-span-2 sm:text-right sm:p-3 text-sm text-muted-foreground mb-2 sm:mb-0">
                <span className="sm:hidden text-xs">Unit Price:</span>
                <div className="text-right">
                  <span className={item.nonChargeable ? "line-through" : undefined}>{formatCurrency(linePrice(item))}</span>
                  {onToggleFree ? (
                    <label className="flex items-center justify-end gap-1 text-xs mt-1">
                      <input type="checkbox" checked={!!item.nonChargeable} disabled={disabled} onChange={(e) => onToggleFree(product.id, e.target.checked)} data-testid="line-free" /> Free
                    </label>
                  ) : item.nonChargeable ? <div className="text-xs text-emerald-600">Free</div> : null}
                  {!noGst && !item.nonChargeable && <LineGst item={item} rates={gstRates} onChangeLine={onChangeLine} disabled={disabled} />}
                </div>
              </div>

              {/* Quantity */}
              <div className="flex justify-between items-center sm:justify-center sm:col-span-2 sm:py-3 mb-2 sm:mb-0">
                <span className="sm:hidden text-xs text-muted-foreground">Quantity:</span>
                <div className="flex items-center space-x-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-7 w-7 rounded-full"
                    disabled={disabled}
                    onClick={() => {
                      if (quantity <= 1) {
                        onRemove(product.id);
                      } else {
                        onChangeQuantity(product.id, quantity - 1);
                      }
                    }}
                  >
                    <Minus className="h-3 w-3" />
                  </Button>
                  <Input
                    type="number"
                    value={quantity}
                    className="h-7 w-12 text-center text-sm p-1 hide-arrows"
                    min={1}
                    disabled={disabled}
                    onChange={(e) => {
                      if (e.target.value === "") return;
                      const val = parseInt(e.target.value);
                      if (val === 0) {
                        onRemove(product.id);
                      } else if (!isNaN(val) && val > 0) {
                        onChangeQuantity(product.id, val);
                      }
                    }}
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-7 w-7 rounded-full"
                    disabled={disabled}
                    onClick={() => onChangeQuantity(product.id, quantity + 1)}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              {/* Per-line discount: % and/or ₹ (like the reference ERP's Item Discount columns) */}
              <div className="flex justify-between items-center sm:justify-center sm:col-span-2 sm:py-3 mb-2 sm:mb-0">
                <span className="sm:hidden text-xs text-muted-foreground">Discount:</span>
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    aria-label="Discount percent"
                    value={discountPercent || ""}
                    placeholder="0"
                    className="h-7 w-12 text-center text-sm p-1 hide-arrows"
                    min={0}
                    max={100}
                    disabled={disabled || !onChangeDiscount}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (onChangeDiscount) {
                        onChangeDiscount(product.id, isNaN(val) ? 0 : Math.min(100, Math.max(0, val)));
                      }
                    }}
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                  <Input
                    type="number"
                    aria-label="Discount amount in rupees"
                    value={discountAmount ? Math.round(discountAmount) / 100 : ""}
                    placeholder="₹"
                    className="h-7 w-12 text-center text-sm p-1 hide-arrows"
                    min={0}
                    disabled={disabled || !onChangeDiscountAmount}
                    onChange={(e) => {
                      const rupees = parseFloat(e.target.value);
                      if (onChangeDiscountAmount) {
                        onChangeDiscountAmount(product.id, isNaN(rupees) ? 0 : Math.max(0, Math.round(rupees * 100)));
                      }
                    }}
                  />
                </div>
              </div>

              {/* Line Total & Desktop Delete */}
              <div className="flex justify-between items-center sm:col-span-2 sm:justify-end sm:p-3 font-medium text-foreground">
                <span className="sm:hidden text-xs text-muted-foreground">Line Total:</span>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <div>{formatCurrency(lineTotal)}</div>
                    {discountAmt > 0 && (
                      <div className="text-xs text-emerald-600">-{formatCurrency(discountAmt)}{comboAmt > 0 ? " (combo)" : ""}</div>
                    )}
                  </div>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 text-muted-foreground hover:text-destructive hidden sm:flex ml-1"
                    onClick={() => onRemove(product.id)}
                    disabled={disabled}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

