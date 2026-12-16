import { NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import { SanityStore } from '@/lib/sanity/db';
import { billTitle, isOrder } from '@/lib/invoices/stage';
import { printLayoutOf } from '@/lib/settings/print-layout';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { formatMoney } from '@/lib/billing';
import { invoiceTotal } from '@/lib/reports';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const invoice: any = await SanityStore.fetchOne('invoice', id);
    if (!invoice) return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });

    const settings: any = (await SanityStore.fetchAll('settings'))[0] || {};
    const businessName = settings.businessName || settings.storeName || 'Optical Store';
    const rupees = (cents: unknown) => `Rs. ${formatMoney(Number(cents || 0))}`;

    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));

    const layout = printLayoutOf(settings).invoice;
    if (layout.logo && settings.logo) {
      // A picture pdfkit cannot read must not stop the bill.
      try { doc.image(settings.logo, (doc.page.width - 120) / 2, doc.y, { fit: [120, 50], align: 'center' }); doc.y += 56; } catch (e) { console.error('Logo not printed:', e); }
    }
    doc.fontSize(18).text(businessName, { align: 'center' });
    if (settings.address) doc.fontSize(9).text(settings.address, { align: 'center' });
    const contact = [settings.phone, settings.email, settings.gstNumber ? `GSTIN: ${settings.gstNumber}` : ''].filter(Boolean).join(' | ');
    if (contact) doc.fontSize(9).text(contact, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(14).text((!isOrder(invoice) && layout.title) || billTitle(invoice), { align: 'center', underline: true });
    doc.moveDown();

    const left = [`${isOrder(invoice) ? 'Order' : 'Invoice'} No: ${invoice.invoiceNumber || id}`, `Date: ${new Date(invoice.invoiceDate || invoice.createdAt).toLocaleDateString('en-IN')}`, `Status: ${invoice.status || ''}`, invoice.deliveryStatus ? `Delivery: ${invoice.deliveryStatus}` : ''].filter(Boolean).join('\n');
    const right = [`Customer: ${invoice.customerName || 'Walk-in Customer'}`, invoice.customerPhone ? `Phone: ${invoice.customerPhone}` : '', invoice.deliveryDate ? `Due/Delivery: ${new Date(invoice.deliveryDate).toLocaleDateString('en-IN')}` : ''].filter(Boolean).join('\n');
    const colWidth = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / 2;
    const topY = doc.y;
    doc.fontSize(10).text(left, doc.page.margins.left, topY, { width: colWidth });
    doc.text(right, doc.page.margins.left + colWidth, topY, { width: colWidth, align: 'right' });
    doc.y = Math.max(doc.y, topY + 45);

    const priceX = 320, qtyX = 390, taxX = 440, amountX = 500;
    const rightEdge = doc.page.width - doc.page.margins.right;
    const headerRow = () => {
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(9);
      doc.text('#', doc.page.margins.left, y, { width: 20 });
      doc.text('Item / HSN', doc.page.margins.left + 20, y, { width: priceX - 24 });
      doc.text('Rate', priceX, y, { width: qtyX - priceX, align: 'right' });
      doc.text('Qty', qtyX, y, { width: taxX - qtyX, align: 'right' });
      doc.text('GST', taxX, y, { width: amountX - taxX, align: 'right' });
      doc.text('Amount', amountX, y, { width: rightEdge - amountX, align: 'right' });
      doc.moveTo(doc.page.margins.left, y + 14).lineTo(rightEdge, y + 14).stroke();
      doc.y = y + 18; doc.font('Helvetica');
    };
    headerRow();
    (invoice.items || []).forEach((item: any, i: number) => {
      if (doc.y > doc.page.height - 140) { doc.addPage(); headerRow(); }
      const y = doc.y;
      const amount = Number(item.total ?? ((Number(item.price) || 0) * (Number(item.quantity) || 0)));
      doc.fontSize(9).text(String(i + 1), doc.page.margins.left, y, { width: 20 });
      doc.text(`${item.name || 'Item'}${item.hsnCode ? `\nHSN: ${item.hsnCode}` : ''}`, doc.page.margins.left + 20, y, { width: priceX - 24 });
      doc.text(formatMoney(item.price), priceX, y, { width: qtyX - priceX, align: 'right' });
      doc.text(String(item.quantity || 1), qtyX, y, { width: taxX - qtyX, align: 'right' });
      doc.text(formatMoney(item.taxAmount), taxX, y, { width: amountX - taxX, align: 'right' });
      doc.text(formatMoney(amount), amountX, y, { width: rightEdge - amountX, align: 'right' });
      doc.y = y + Math.max(24, doc.heightOfString(item.name || 'Item', { width: priceX - 24 }) + (item.hsnCode ? 12 : 0));
    });

    const grandTotal = invoiceTotal(invoice);
    const paid = Number(invoice.paidAmount) || 0;
    const balance = Math.max(0, grandTotal - paid);
    const summary: [string, string][] = (
      [
        ['Gross Amount', rupees(invoice.grossAmount ?? invoice.totalAmount)],
        ['Discount', `- ${rupees(invoice.discountAmount)}`],
        ['Taxable', rupees(invoice.totalAmount ?? invoice.taxableAmount)],
        ['CGST', rupees(invoice.cgst)],
        ['SGST', rupees(invoice.sgst)],
        ['IGST', rupees(invoice.igst)],
        ['Round Off', rupees(invoice.roundOff)],
        ['Grand Total', rupees(grandTotal)],
        ['Paid', rupees(paid)],
        ['Balance Due', rupees(balance)],
      ] as [string, string][]
    ).filter(([k, v]) => ['Grand Total', 'Paid', 'Balance Due'].includes(k) || Math.abs(Number(String(v).replace(/[^0-9.-]/g, ''))) > 0 || k === 'Gross Amount');
    doc.moveDown();
    const labelX = 360;
    for (const [label, value] of summary) {
      const isTotal = label === 'Grand Total';
      const y = doc.y;
      doc.font(isTotal ? 'Helvetica-Bold' : 'Helvetica').fontSize(isTotal ? 11 : 9);
      doc.text(label, labelX, y, { width: 100, align: 'right' });
      doc.text(value, labelX + 105, y, { width: rightEdge - labelX - 105, align: 'right' });
      doc.y = y + (isTotal ? 18 : 13);
    }
    doc.font('Helvetica').fontSize(9).moveDown();
    doc.x = doc.page.margins.left; // the totals left it at the right-hand column
    if (layout.thanks) doc.text(layout.thanks, { align: 'center' });
    if (settings.invoiceTerms) doc.moveDown(0.5).fontSize(8).text(settings.invoiceTerms, { align: 'center' });

    doc.end();
    await new Promise((resolve) => doc.on('end', resolve));
    return new Response(Buffer.concat(chunks), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="invoice-${invoice.invoiceNumber || id}.pdf"` },
    });
  } catch (error: any) {
    console.error('PDF generation error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
