import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import PDFDocument from 'pdfkit';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const invoice = await SanityStore.fetchOne('invoice', id);

    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    const doc = new PDFDocument({ margin: 50 });
    const chunks: Uint8Array[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));

    doc.fontSize(20).text('OPTICS BILLING ERP', { align: 'center' });
    doc.fontSize(12).text('TAX INVOICE', { align: 'center' });
    doc.moveDown();

    doc.fontSize(10).text(`Invoice Number: ${invoice.invoiceNumber || id}`);
    doc.text(`Date: ${invoice.invoiceDate ? new Date(invoice.invoiceDate).toLocaleDateString() : new Date().toLocaleDateString()}`);
    doc.text(`Customer: ${invoice.customerName || 'Walk-in Customer'}`);
    doc.text(`Phone: ${invoice.customerPhone || 'N/A'}`);
    doc.moveDown();

    doc.fontSize(12).text('Items:', { underline: true });
    doc.moveDown(0.5);

    if (invoice.items && Array.isArray(invoice.items)) {
      invoice.items.forEach((item: any, i: number) => {
        doc.fontSize(10).text(`${i + 1}. ${item.name || 'Item'} x${item.quantity || 1} - ₹${item.total || item.price || 0}`);
      });
    }

    doc.moveDown();
    doc.fontSize(11).text(`Total Amount: ₹${invoice.totalAmount || 0}`);
    doc.text(`Discount: ₹${invoice.discountAmount || 0}`);
    doc.fontSize(12).text(`Grand Total: ₹${invoice.finalAmount || invoice.totalAmount || 0}`);
    doc.text(`Paid Amount: ₹${invoice.paidAmount || 0}`);
    doc.text(`Balance Due: ₹${invoice.balanceAmount || 0}`);
    doc.moveDown();
    doc.fontSize(10).text('Thank you for your business!', { align: 'center' });

    doc.end();

    await new Promise((resolve) => doc.on('end', resolve));

    const pdfBuffer = Buffer.concat(chunks);

    return new Response(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="invoice-${id}.pdf"`,
      },
    });
  } catch (error: any) {
    console.error('PDF generation error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
