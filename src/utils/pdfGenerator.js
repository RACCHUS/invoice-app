import { jsPDF } from 'jspdf';
import {
  cleanText, formatMoney, isQuote, lineTotal, locationGroupHeading, normalizeInvoice, presentLines, roundMoney
} from './invoiceData.js';

const BANNER_MAX_HEIGHT = 170;
const LOGO_MAX = { width: 170, height: 70 };
const FOOTER_MAX_HEIGHT = 90;

const imageFormat = dataUrl => (/^data:image\/png/i.test(dataUrl) ? 'PNG' : 'JPEG');

// The built-in PDF font covers Latin-1 and the euro sign; other currency symbols (₹, ₦, ₱) would
// print as garbage, so those amounts fall back to the currency code.
const pdfMoney = (amount, currency) => {
  const text = formatMoney(amount, currency);
  if (!/[^\x20-\x7E\u00A0-\u00FF\u20AC]/.test(text)) return text;
  const value = roundMoney(amount);
  return `${value < 0 ? '-' : ''}${currency} ${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// profile (optional) supplies the letterhead and default currency.
export const generateInvoicePDF = (invoice, profile = null) => {
  invoice = normalizeInvoice(invoice);
  if (!invoice.lineItems?.length) throw new Error('This document has no line items to export.');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth(); // 595pt
  const pageHeight = pdf.internal.pageSize.getHeight(); // 842pt
  const margin = 40;
  const contentWidth = pageWidth - 2 * margin;
  const quote = isQuote(invoice);
  const label = quote ? 'Quote' : 'Invoice';
  const currency = invoice.currency || profile?.currency || 'USD';
  const money = amount => pdfMoney(amount, currency);
  const letterhead = profile?.letterhead || {};
  const style = letterhead.image ? letterhead.style : 'none';

  // Footer image (every page) reserves space at the bottom of each page.
  let footer = null;
  if (letterhead.footerImage) {
    const props = pdf.getImageProperties(letterhead.footerImage);
    let width = pageWidth;
    let height = width * props.height / props.width;
    if (height > FOOTER_MAX_HEIGHT) { height = FOOTER_MAX_HEIGHT; width = height * props.width / props.height; }
    footer = { width, height };
  }
  const bottom = pageHeight - margin - (footer ? footer.height : 0);

  pdf.setFont('helvetica');
  let y = margin;
  const ensureSpace = height => {
    if (y + height > bottom) {
      pdf.addPage();
      y = margin + 20;
    }
  };

  const senderLines = presentLines(
    invoice.sender?.businessName, invoice.sender?.name, invoice.sender?.address, invoice.sender?.phone,
    invoice.sender?.email, invoice.sender?.website, invoice.sender?.taxId
  );
  let senderShown = false;

  // Letterhead
  if (style === 'banner') {
    const props = pdf.getImageProperties(letterhead.image);
    let width = pageWidth;
    let height = width * props.height / props.width;
    if (height > BANNER_MAX_HEIGHT) { height = BANNER_MAX_HEIGHT; width = height * props.width / props.height; }
    pdf.addImage(letterhead.image, imageFormat(letterhead.image), (pageWidth - width) / 2, 0, width, height, 'letterhead');
    y = height + 28;
    if (letterhead.showSenderDetails === false) senderShown = true;
  } else if (style === 'logo') {
    const props = pdf.getImageProperties(letterhead.image);
    const scale = Math.min(LOGO_MAX.width / props.width, LOGO_MAX.height / props.height);
    const width = props.width * scale;
    const height = props.height * scale;
    pdf.addImage(letterhead.image, imageFormat(letterhead.image), margin, margin - 10, width, height, 'letterhead');
    // Business details beside the logo, right-aligned.
    let detailY = margin;
    pdf.setFontSize(10);
    senderLines.forEach((line, index) => {
      pdf.setFont('helvetica', index === 0 && invoice.sender?.businessName?.trim() ? 'bold' : 'normal');
      pdf.splitTextToSize(line, contentWidth / 2).forEach(part => {
        pdf.text(part, pageWidth - margin, detailY, { align: 'right' });
        detailY += 12;
      });
    });
    y = Math.max(margin - 10 + height, detailY) + 28;
    senderShown = true;
  }

  // Title
  pdf.setFontSize(24);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`${label} #${invoice.invoiceNumber}`, pageWidth / 2, y, { align: 'center' });
  y += 40;

  pdf.setFontSize(11);
  pdf.setFont('helvetica', 'normal');
  const leftX = margin;
  const rightX = pageWidth / 2 + 40;
  const leftWidth = contentWidth / 2 - 30;
  const rightWidth = pageWidth - rightX - margin;

  const writeBlock = (heading, values, x, startY, width) => {
    const lines = presentLines(...values);
    if (!lines.length) return startY;
    let blockY = startY;
    pdf.setFont('helvetica', 'bold');
    pdf.text(heading, x, blockY);
    pdf.setFont('helvetica', 'normal');
    blockY += 15;
    lines.forEach(value => {
      const wrapped = pdf.splitTextToSize(value, width);
      pdf.text(wrapped, x, blockY);
      blockY += wrapped.length * 13;
    });
    return blockY;
  };
  const writeRecipient = (x, startY, width) => {
    let blockY = writeBlock('To:', [invoice.recipient?.name, invoice.recipient?.address, invoice.recipient?.email], x, startY, width);
    const jobSite = cleanText(invoice.jobSite);
    if (jobSite) {
      if (blockY > startY) blockY += 6;
      blockY = writeBlock('Job site:', [jobSite], x, blockY, width);
    }
    return blockY;
  };
  const date = cleanText(invoice.date);
  const dueDate = cleanText(invoice.dueDate);
  const dueLabel = quote ? 'Valid until: ' : 'Due: ';
  const writeLabelled = (text, value, x, atY) => {
    pdf.setFont('helvetica', 'bold');
    pdf.text(text, x, atY);
    pdf.setFont('helvetica', 'normal');
    pdf.text(value, x + pdf.getTextWidth(text.trim()) + 5, atY);
  };

  const blockTop = y;
  if (senderShown) {
    // Letterhead already shows who it's from: recipient on the left, dates on the right.
    const leftY = writeRecipient(leftX, blockTop, leftWidth);
    let rightY = blockTop;
    if (date) { writeLabelled('Date: ', date, rightX, rightY); rightY += 15; }
    if (dueDate) { writeLabelled(dueLabel, dueDate, rightX, rightY); rightY += 15; }
    y = Math.max(leftY, rightY);
  } else {
    const leftY = senderLines.length ? writeBlock('From:', senderLines, leftX, blockTop, leftWidth) : blockTop;
    const rightY = writeRecipient(rightX, blockTop, rightWidth);
    y = Math.max(leftY, rightY);
    if (date || dueDate) {
      y += 20;
      if (date) writeLabelled('Date: ', date, leftX, y);
      if (dueDate) writeLabelled(dueLabel, dueDate, rightX, y);
    }
  }
  y += 30;

  // Line items table
  const tableHeaders = ['Description', 'Qty', 'Unit Price'];
  const showTax = invoice.lineItems.some(item => item.tax && Number(item.tax) !== 0);
  if (showTax) tableHeaders.push('Tax (%)');
  tableHeaders.push('Total');
  const columnWidths = showTax ? [235, 50, 85, 60, 85] : [280, 60, 90, 85];
  const columnAligns = showTax ? ['left', 'center', 'right', 'center', 'right'] : ['left', 'center', 'right', 'right'];
  const columnStarts = columnWidths.map((_, i) => margin + columnWidths.slice(0, i).reduce((a, b) => a + b, 0));
  // Headers and values share each column's alignment so numbers line up under their heading.
  const cellX = i => columnAligns[i] === 'left' ? columnStarts[i] + 8
    : columnAligns[i] === 'center' ? columnStarts[i] + columnWidths[i] / 2
    : columnStarts[i] + columnWidths[i] - 8;
  const drawCell = (value, i, atY) => pdf.text(value, cellX(i), atY, { align: columnAligns[i] });

  const drawTableHeader = () => {
    pdf.setFillColor(243, 244, 246);
    pdf.rect(margin, y, contentWidth, 25, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    tableHeaders.forEach((header, i) => drawCell(header, i, y + 16));
    y += 25;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
  };
  drawTableHeader();

  invoice.lineItems.forEach((item, index) => {
    const descriptionLines = pdf.splitTextToSize(cleanText(item.description), columnWidths[0] - 16);
    const rowHeight = Math.max(20, descriptionLines.length * 12);
    const groupHeading = locationGroupHeading(invoice.lineItems, index);
    const headingHeight = groupHeading ? 20 : 0;

    if (y + headingHeight + rowHeight > bottom - 20) {
      pdf.addPage();
      y = margin;
      drawTableHeader();
    }
    if (groupHeading) {
      pdf.setFillColor(229, 231, 235);
      pdf.rect(margin, y, contentWidth, headingHeight, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.text(groupHeading, margin + 8, y + 13);
      pdf.setFont('helvetica', 'normal');
      y += headingHeight;
    }
    if (index % 2 === 1) {
      pdf.setFillColor(249, 250, 251);
      pdf.rect(margin, y, contentWidth, rowHeight, 'F');
    }
    const textY = y + 13;
    pdf.text(descriptionLines, cellX(0), textY);
    drawCell(item.quantity.toString(), 1, textY);
    drawCell(money(item.unitPrice), 2, textY);
    if (showTax) drawCell(`${item.tax || 0}%`, 3, textY);
    drawCell(money(lineTotal(item)), showTax ? 4 : 3, textY);
    y += rowHeight;
  });
  y += 20;

  // Totals
  const totals = [];
  const showBreakdown = invoice.totalTax > 0 || invoice.discountTotal > 0;
  if (showBreakdown) totals.push({ text: `Subtotal: ${money(invoice.subtotal)}` });
  if (invoice.discountTotal > 0) {
    const percent = invoice.discount?.type === 'percent' ? ` (${Number(invoice.discount.value)}%)` : '';
    totals.push({ text: `Discount${percent}: -${money(invoice.discountTotal)}` });
  }
  if (invoice.totalTax > 0) totals.push({ text: `Tax: ${money(invoice.totalTax)}` });
  const codeLabel = currency === 'USD' ? '' : ` (${currency})`;
  totals.push({ text: `Total${codeLabel}: ${money(invoice.total)}`, bold: true, size: 14 });
  if (!quote && invoice.amountPaid > 0 && invoice.status !== 'paid') {
    totals.push({ text: `Paid: -${money(invoice.amountPaid)}` });
    totals.push({ text: `Balance due${codeLabel}: ${money(invoice.balanceDue)}`, bold: true, size: 14 });
  }
  if (invoice.depositDue > 0 && invoice.status !== 'paid') {
    const percent = invoice.deposit?.type === 'percent' ? ` (${Number(invoice.deposit.value)}%)` : '';
    totals.push({ text: `Deposit required${percent}: ${money(invoice.depositDue)}`, bold: true });
  }
  const totalsHeight = totals.reduce((sum, line) => sum + (line.size === 14 ? 20 : 15), 0) + 10;
  ensureSpace(totalsHeight);
  const totalsTop = y;
  const totalsX = pageWidth - margin;
  totals.forEach(line => {
    pdf.setFont('helvetica', line.bold ? 'bold' : 'normal');
    pdf.setFontSize(line.size || 11);
    if (line.size === 14) y += 4;
    pdf.text(line.text, totalsX, y, { align: 'right' });
    y += line.size === 14 ? 18 : 15;
  });

  if (!quote && invoice.status === 'paid') {
    // A "PAID" stamp beside the totals.
    pdf.saveGraphicsState();
    if (pdf.GState) pdf.setGState(new pdf.GState({ opacity: 0.35 }));
    pdf.setTextColor(22, 163, 74);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(48);
    pdf.text('PAID', margin + 40, totalsTop + 40, { angle: 15 });
    pdf.restoreGraphicsState();
    pdf.setTextColor(0, 0, 0);
  }
  y += 20;

  const writeSection = (heading, body) => {
    const text = cleanText(body);
    if (!text) return;
    pdf.setFontSize(10);
    const lines = pdf.splitTextToSize(text, contentWidth);
    ensureSpace(30 + lines.length * 12);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text(heading, margin, y);
    y += 15;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text(lines, margin, y);
    y += lines.length * 12 + 18;
  };
  if (!quote && invoice.status !== 'paid') writeSection('Payment instructions:', invoice.paymentInstructions);
  writeSection('Notes:', invoice.notes);

  // Footer image and page numbers on every page.
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    if (footer) {
      pdf.addImage(letterhead.footerImage, imageFormat(letterhead.footerImage),
        (pageWidth - footer.width) / 2, pageHeight - footer.height, footer.width, footer.height, 'letterhead-footer');
    }
    if (totalPages > 1) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - (footer ? footer.height + 12 : margin - 20), { align: 'center' });
    }
  }

  return pdf;
};

export const pdfFileName = invoice => `${isQuote(invoice) ? 'quote' : 'invoice'}-${invoice.invoiceNumber || 'export'}.pdf`;
