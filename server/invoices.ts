import PDFDocument from 'pdfkit';
import type { Response } from 'express';
import type { InvoiceRecord, SupportedLanguage } from '../shared/types.js';

export function streamInvoicePdf(
  res: Response,
  invoice: InvoiceRecord,
  language: SupportedLanguage = 'en'
): void {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.invoiceNumber}.pdf"`);

  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  doc.pipe(res);

  // Header band
  doc.rect(0, 0, doc.page.width, 110).fill('#0B0B0B');
  doc.fillColor('#FF6B00').fontSize(24).font('Helvetica-Bold').text('ParcelMate', 48, 34);
  doc
    .fillColor('#B5B5B5')
    .fontSize(10)
    .font('Helvetica')
    .text('Smart Society Parcel Management System | Your Parcels, Our Responsibility.', 48, 66);

  // Status badge on header right
  const statusColor =
    invoice.paymentStatus === 'paid'
      ? '#16A34A'
      : invoice.paymentStatus === 'overdue'
      ? '#DC2626'
      : '#D97706';
  doc.roundedRect(430, 38, 115, 28, 6).fill(statusColor);
  doc
    .fillColor('#FFFFFF')
    .fontSize(11)
    .font('Helvetica-Bold')
    .text(invoice.paymentStatus.toUpperCase(), 430, 47, { width: 115, align: 'center' });

  doc.fillColor('#111827').fontSize(18).font('Helvetica-Bold').text(
    language === 'hi' ? 'TAX INVOICE (कर चालान)' : 'TAX INVOICE',
    48,
    136
  );

  // Invoice Meta
  doc.fontSize(10).font('Helvetica');
  doc.fillColor('#4B5563').text('Invoice Number:', 48, 170);
  doc.fillColor('#111827').font('Helvetica-Bold').text(invoice.invoiceNumber, 160, 170);

  doc.fillColor('#4B5563').font('Helvetica').text('Invoice Date:', 48, 188);
  doc.fillColor('#111827').text(invoice.invoiceDate.slice(0, 10), 160, 188);

  doc.fillColor('#4B5563').text('Due Date:', 48, 206);
  doc.fillColor('#111827').text(invoice.dueDate.slice(0, 10), 160, 206);

  doc.fillColor('#4B5563').text('Billing Period:', 48, 224);
  doc.fillColor('#111827').text(invoice.billingPeriod, 160, 224);

  // Bill To
  doc.fillColor('#4B5563').font('Helvetica-Bold').text('BILLED TO:', 330, 170);
  doc.fillColor('#111827').fontSize(11).text(invoice.societyName, 330, 188);
  if (invoice.residentName) {
    doc.fontSize(10).font('Helvetica').text(`Resident: ${invoice.residentName}`, 330, 204);
  }
  doc
    .fontSize(9.5)
    .font('Helvetica')
    .fillColor('#4B5563')
    .text(invoice.billingAddress, 330, invoice.residentName ? 220 : 204, { width: 215 });
  doc.text(`GSTIN: ${invoice.gstin}`, 330, 255);

  // Table header
  const tableTop = 295;
  doc.rect(48, tableTop, 499, 28).fill('#1C1C1C');
  doc.fillColor('#FFFFFF').fontSize(10).font('Helvetica-Bold');
  doc.text('Description', 60, tableTop + 9);
  doc.text('Cycle / Period', 290, tableTop + 9);
  doc.text('Amount (INR)', 430, tableTop + 9, { width: 105, align: 'right' });

  // Line Item
  const rowY = tableTop + 40;
  doc.fillColor('#111827').font('Helvetica-Bold').fontSize(10.5).text(
    `ParcelMate ${invoice.planName}`,
    60,
    rowY
  );
  doc
    .fillColor('#4B5563')
    .font('Helvetica')
    .fontSize(9.5)
    .text(
      invoice.invoiceType === 'subscription'
        ? 'Multi-role society parcel management, notifications & analytics'
        : 'Optional society parcel service fee',
      60,
      rowY + 16,
      { width: 220 }
    );
  doc.fillColor('#111827').fontSize(10).text(invoice.billingPeriod, 290, rowY + 4);
  doc.text(`Rs. ${invoice.subtotalInr.toLocaleString('en-IN')}.00`, 430, rowY + 4, {
    width: 105,
    align: 'right',
  });

  doc.moveTo(48, rowY + 52).lineTo(547, rowY + 52).strokeColor('#E5E7EB').stroke();

  // Totals
  const totalsY = rowY + 70;
  doc.fontSize(10).fillColor('#4B5563').text('Subtotal:', 350, totalsY);
  doc
    .fillColor('#111827')
    .text(`Rs. ${invoice.subtotalInr.toLocaleString('en-IN')}.00`, 430, totalsY, {
      width: 105,
      align: 'right',
    });

  doc.fillColor('#4B5563').text(`GST (${invoice.gstRatePercent}%):`, 350, totalsY + 20);
  doc
    .fillColor('#111827')
    .text(`Rs. ${invoice.taxInr.toLocaleString('en-IN')}.00`, 430, totalsY + 20, {
      width: 105,
      align: 'right',
    });

  doc.rect(340, totalsY + 44, 207, 32).fill('#FFF7ED');
  doc.fillColor('#FF6B00').font('Helvetica-Bold').fontSize(12).text('Total Amount:', 350, totalsY + 54);
  doc.text(`Rs. ${invoice.totalInr.toLocaleString('en-IN')}.00`, 430, totalsY + 54, {
    width: 105,
    align: 'right',
  });

  if (invoice.paymentReference) {
    doc
      .fillColor('#16A34A')
      .font('Helvetica')
      .fontSize(10)
      .text(
        `Payment Reference: ${invoice.paymentReference} | Paid on: ${(invoice.paidAt || '').slice(0, 10)}`,
        48,
        totalsY + 56
      );
  }

  // Footer
  doc
    .fillColor('#6B7280')
    .font('Helvetica')
    .fontSize(8.5)
    .text(
      invoice.isDemoPricing
        ? 'Note: Pricing shown in this demonstration environment is illustrative. ParcelMate Technologies Pvt. Ltd.'
        : 'Thank you for partnering with ParcelMate Technologies Pvt. Ltd. Support: billing@parcelmate.in',
      48,
      740,
      { width: 499, align: 'center' }
    );

  doc.end();
}
