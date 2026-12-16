import { NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import { SanityStore } from '@/lib/sanity/db';
import { billTitle, isOrder } from '@/lib/invoices/stage';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { formatMoney } from '@/lib/billing';
import { invoiceTotal } from '@/lib/reports';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const invoice: any = await SanityStore.fetchOne('invoice', id);

    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    const settings: any = (await SanityStore.fetchAll('settings'))[0] || {};
    const businessName = settings.businessName || 'Tax Invoice';
    const rupees = (cents: unknown) => `Rs. ${formatMoney(Number(cents || 0))}`;

    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));

    // ── Header ──
    doc.fontSize(18).text(businessName, { align: 'center' });
    if (settings.address) doc.fontSize(9).text(settings.address, { align: 'center' });
    const contact = [settings.phone, settings.email].filter(Boolean).join('  |  ');
    if (contact) doc.fontSize(9).text(contact, { align: 'center' });
    if (settings.gstNumber) doc.fontSize(9).text(`GSTIN: ${settings.gstNumber}`, { align: 'center' });

    doc.moveDown(0.5);
    doc.fontSize(13).text(billTitle(invoice), { align: 'center' });
    doc.moveDown();

    // ── Parties ──
    doc.fontSize(10);
    const left = [
      `${isOrder(invoice) ? 'Order' : 'Invoice'} No: ${invoice.invoiceNumber || id}`,
      `Date: ${invoice.invoiceDate ? new Date(invoice.invoiceDate).toLocaleDateString('en-IN') : '-'}`,
      `Status: ${String(invoice.status || '').toUpperCase() || '-'}`,
    ].join('\n');

    const right = [
      `Customer: ${invoice.customerName || 'Walk-in Customer'}`,
      invoice.customerPhone ? `Phone: ${invoice.customerPhone}` : '',
      invoice.deliveryDate ? `Delivery: ${new Date(invoice.deliveryDate).toLocaleDateString('en-IN')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const colWidth = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / 2;
    const top = doc.y;
    doc.text(left, doc.page.margins.left, top, { width: colWidth });
    doc.text(right, doc.page.margins.left + colWidth, top, { width: colWidth, align: 'right' });
    doc.y = Math.max(doc.y, top + 40);
    doc.moveDown();

    // ── Line items, in a real table with an aligned numeric column ──
    const items = Array.isArray(invoice.items) ? invoice.items : [];
    const priceX = 300;
    const qtyX = 380;
    const amountX = 450;
    const rightEdge = doc.page.width - doc.page.margins.right;

    const headerRow = () => {
      const y = doc.y;
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text('#', doc.page.margins.left, y, { width: 18 });
      doc.text('Description', doc.page.margins.left + 20, y, { width: priceX - 20 });
      doc.text('Rate', priceX, y, { width: qtyX - priceX, align: 'right' });
      doc.text('Qty', qtyX, y, { width: amountX - qtyX, align: 'right' });
      doc.text('Amount', amountX, y, { width: rightEdge - amountX, align: 'right' });
      doc.moveDown(0.3);
      const lineY = doc.y;
      doc.moveTo(doc.page.margins.left, lineY).lineTo(rightEdge, lineY).lineWidth(0.5).stroke();
      doc.y = lineY + 4;
      doc.font('Helvetica');
    };

    headerRow();

    items.forEach((item: any, index: number) => {
      if (doc.y > doc.page.height - 160) {
        doc.addPage();
        headerRow();
      }

      const y = doc.y;
      const amount =
        item.total ?? (Number(item.price) || 0) * (Number(item.quantity) || 0);

      doc.fontSize(9);
      doc.text(String(index + 1), doc.page.margins.left, y, { width: 18 });
      doc.text(String(item.name || item.productName || 'Item'), doc.page.margins.left + 20, y, {
        width: priceX - 24,
      });
      doc.text(formatMoney(item.price), priceX, y, { width: qtyX - priceX, align: 'right' });
      doc.text(String(item.quantity ?? 1), qtyX, y, { width: amountX - qtyX, align: 'right' });
      doc.text(formatMoney(amount), amountX, y, { width: rightEdge - amountX, align: 'right' });
      doc.y = y + 14;
    });

    if (!items.length) {
      doc.fontSize(9).text('No items on this invoice.');
      doc.moveDown();
    }

    // ── Totals, right aligned ──
    const gross = Number(invoice.grossAmount ?? invoice.totalAmount) || 0;
    const discount = Number(invoice.discountAmount) || 0;
    const tax = Number(invoice.taxTotal ?? invoice.taxTotal) || 0;
    const grandTotal = invoiceTotal(invoice);
    const paid = Number(invoice.paidAmount) || 0;
    const balance = Math.max(0, grandTotal - paid);

    const summaryRows: [string, string][] = [['Subtotal', rupees(gross)]];
    if (discount > 0) summaryRows.push(['Discount', `- ${rupees(discount)}`]);
    if (tax > 0) summaryRows.push(['Tax (GST)', rupees(tax)]);
    if (Number(invoice.roundOff)) {
      summaryRows.push(['Round Off', rupees(invoice.roundOff)]);
    }
    summaryRows.push(['Grand Total', rupees(grandTotal)]);
    if (paid > 0) summaryRows.push(['Paid', rupees(paid)]);
    if (balance > 0) summaryRows.push(['Balance Due', rupees(balance)]);

    doc.moveDown(0.5);
    const labelX = 340;
    for (const [label, value] of summaryRows) {
      if (doc.y > doc.page.height - 120) doc.addPage();
      const isTotal = label === 'Grand Total';
      const y = doc.y;
      doc.fontSize(isTotal ? 11 : 9).font(isTotal ? 'Helvetica-Bold' : 'Helvetica');
      doc.text(label, labelX, y, { width: 100, align: 'right' });
      doc.text(value, labelX + 106, y, { width: rightEdge - labelX - 106, align: 'right' });
      doc.y = y + (isTotal ? 18 : 13);
    }

    doc.font('Helvetica');

    if (invoice.notes) {
      doc.moveDown(0.5);
      if (doc.y > doc.page.height - 100) doc.addPage();
      doc.fontSize(9).font('Helvetica-Bold').text('Notes:');
      doc.font('Helvetica').text(invoice.notes);
    }

    doc.moveDown();
    if (doc.y > doc.page.height - 80) doc.addPage();
    doc.fontSize(9).text('This is a computer generated invoice.', { align: 'center' });

    doc.end();
    await new Promise((resolve) => doc.on('end', resolve));

    return new Response(Buffer.concat(chunks), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="invoice-${invoice.invoiceNumber || id}.pdf"`,
      },
    });
  } catch (error: any) {
    console.error('PDF generation error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}