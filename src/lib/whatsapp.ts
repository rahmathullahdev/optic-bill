import { formatCurrency } from "@/lib/utils";
import { powerSnapshot, powerSnapshotLines } from "@/lib/prescriptions/power";

/**
 * Turns a stored phone number into the digits WhatsApp expects. Indian
 * 10-digit numbers get the 91 country code; anything else is used as typed.
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

/** A click-to-chat link that opens WhatsApp (web or app) with the message prefilled. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const number = whatsappNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export interface OrderReadyMessageInput {
  customerName?: string | null;
  invoiceNumber?: string | null;
  shopName?: string | null;
  shopPhone?: string | null;
  /** Balance still due, in paise. */
  balanceDue?: number | null;
}

/** A bill summary for an order that is not ready yet: what was billed, paid and still due. */
export function orderSummaryMessage(input: OrderReadyMessageInput & { total: number; paid: number; deliveryDate?: string | null }): string {
  const lines = [
    `Dear ${(input.customerName || "").trim() || "Customer"},`,
    `Thank you for your order ${input.invoiceNumber || ""} at ${(input.shopName || "our store").trim()}.`.replace(/\s+/g, " "),
    `Total: ${formatCurrency(input.total)}. Paid: ${formatCurrency(input.paid)}.`,
  ];
  if (Number(input.balanceDue) > 0) lines.push(`Balance due: ${formatCurrency(Number(input.balanceDue))}.`);
  if (input.deliveryDate) lines.push(`Expected delivery: ${new Date(input.deliveryDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.`);
  if (input.shopPhone) lines.push(`Call us on ${input.shopPhone} for any help.`);
  return lines.join("\n");
}

/** The "your glasses are ready" text, like the reference ERP's Order Ready SMS. */
export function orderReadyMessage(input: OrderReadyMessageInput): string {
  const name = (input.customerName || "").trim();
  const shop = (input.shopName || "our store").trim();
  const lines = [
    `Dear ${name || "Customer"},`,
    `Your order ${input.invoiceNumber || ""} is ready for collection at ${shop}.`.replace(/\s+/g, " "),
  ];
  if (Number(input.balanceDue) > 0) lines.push(`Balance due at pickup: ${formatCurrency(Number(input.balanceDue))}.`);
  if (input.shopPhone) lines.push(`Call us on ${input.shopPhone} for any help.`);
  lines.push("Thank you!");
  return lines.join("\n");
}

/** The patient's power as a short text they can keep on their phone. */
export function prescriptionMessage(rx: any, shop: { businessName?: string | null; phone?: string | null } | null | undefined): string {
  const day = new Date(rx.prescriptionDate || rx.createdAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const patient = rx.isForFamilyMember && rx.patientName ? rx.patientName : null;
  return [
    `Dear ${(rx.customerName || "").trim() || "Customer"},`,
    `${patient ? `${patient}'s` : "Your"} eye prescription ${rx.prescriptionNumber || ""} from ${(shop?.businessName || "our store").trim()}, ${day}:`.replace(/\s+/g, " "),
    ...powerSnapshotLines(powerSnapshot(rx, [])),
    ...(rx.doctorName ? [`Tested by ${rx.doctorName}.`] : []),
    ...(shop?.phone ? [`Call us on ${shop.phone} for any help.`] : []),
  ].join("\n");
}

/** Reminder of a booked visit. */
export function appointmentMessage(a: { customerName?: string | null; scheduledAt: string; appointmentNumber?: string; doctorName?: string | null }, shop: { businessName?: string | null; phone?: string | null } | null | undefined): string {
  const when = new Date(a.scheduledAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return [
    `Dear ${(a.customerName || "").trim() || "Customer"},`,
    `This is a reminder of your appointment ${a.appointmentNumber || ""} at ${(shop?.businessName || "our store").trim()} on ${when}${a.doctorName ? ` with ${a.doctorName}` : ""}.`.replace(/\s+/g, " "),
    ...(shop?.phone ? [`Call us on ${shop.phone} if you need another time.`] : []),
  ].join("\n");
}
