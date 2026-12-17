import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { generateInvoicePDF } from '../src/utils/pdfGenerator.js';
import { pdfText } from './helpers/pdfText.js';
import { pngDataUrl } from './helpers/png.js';

// PDF strings escape parentheses, so labels like "Discount (10%)" are stored as "Discount \(10%\)".
const drawn = (text, value) => text.includes(`(${value.replace(/[()]/g, ch => `\\${ch}`)}`);
const imageCount = pdf => (Buffer.from(pdf.output('arraybuffer')).toString('latin1').match(/\/Subtype \/Image/g) || []).length;

const invoice = (overrides = {}) => ({
  type: 'invoice', status: 'pending', invoiceNumber: 'INV-7', date: '2026-03-01', dueDate: '2026-03-31',
  sender: { businessName: 'Gurudeo Contracting', name: 'Rich', address: '9 Shop Rd', phone: '555-0100', email: 'office@example.test', taxId: 'GST 123' },
  recipient: { name: 'Acme Builders', address: '1 Main St' },
  lineItems: [{ description: 'Framing', quantity: 2, unitPrice: 150, tax: 10 }],
  paymentInstructions: 'E-transfer to pay@example.test',
  ...overrides
});
const profile = letterhead => ({ currency: 'USD', letterhead: { style: 'none', image: '', showSenderDetails: true, footerImage: '', ...letterhead } });

test('without a letterhead the PDF has no images and a From section', () => {
  const pdf = generateInvoicePDF(invoice(), profile({}));
  assert.equal(imageCount(pdf), 0);
  assert.ok(drawn(pdfText(pdf), 'From:'));
});

test('a logo letterhead prints the logo with the business details beside it instead of a From section', () => {
  const pdf = generateInvoicePDF(invoice(), profile({ style: 'logo', image: pngDataUrl(40, 20) }));
  const text = pdfText(pdf);
  assert.equal(imageCount(pdf), 1);
  assert.ok(!drawn(text, 'From:'));
  for (const value of ['Gurudeo Contracting', 'office@example.test', 'GST 123', 'To:', 'Acme Builders', 'Date: ', 'Due: ']) {
    assert.ok(drawn(text, value), `expected "${value}"`);
  }
});

test('a full letterhead is printed once, and the From section follows the setting', () => {
  const banner = pngDataUrl(120, 20);
  const withSender = generateInvoicePDF(invoice(), profile({ style: 'banner', image: banner }));
  assert.equal(imageCount(withSender), 1);
  assert.ok(drawn(pdfText(withSender), 'From:'));
  const without = generateInvoicePDF(invoice(), profile({ style: 'banner', image: banner, showSenderDetails: false }));
  assert.ok(!drawn(pdfText(without), 'From:'));
  assert.ok(drawn(pdfText(without), 'Acme Builders'));
});

test('a footer image is embedded once and drawn on every page', () => {
  const lineItems = Array.from({ length: 90 }, (_, i) => ({ description: `Item ${i}`, quantity: 1, unitPrice: 10, tax: 0 }));
  const pdf = generateInvoicePDF(invoice({ lineItems }), profile({ footerImage: pngDataUrl(100, 10) }));
  assert.ok(pdf.getNumberOfPages() > 1);
  assert.equal(imageCount(pdf), 1, 'the footer image should be stored once, not per page');
  const text = pdfText(pdf);
  const pages = text.split('Page ').length - 1;
  assert.ok(pages >= pdf.getNumberOfPages());
  assert.equal((text.match(/\/I\d+ Do/g) || []).length, pdf.getNumberOfPages());
});

test('a style chosen without an uploaded image falls back to the plain layout', () => {
  const pdf = generateInvoicePDF(invoice(), profile({ style: 'logo', image: '' }));
  assert.equal(imageCount(pdf), 0);
  assert.ok(drawn(pdfText(pdf), 'From:'));
});

test('discount, payments, balance due, deposit, and payment instructions are printed', () => {
  const text = pdfText(generateInvoicePDF(invoice({
    discount: { type: 'percent', value: 10 }, deposit: { type: 'amount', value: 50 },
    payments: [{ id: 'p1', amount: 100, date: '2026-03-02' }]
  })));
  for (const value of ['Subtotal: $300.00', 'Discount (10%): -$30.00', 'Tax: $27.00', 'Total: $297.00', 'Paid: -$100.00',
    'Balance due: $197.00', 'Deposit required: $50.00', 'Payment instructions:', 'E-transfer to pay@example.test']) {
    assert.ok(drawn(text, value), `expected "${value}"`);
  }
});

test('paid invoices get a PAID stamp and leave out payment instructions and balance lines', () => {
  const text = pdfText(generateInvoicePDF(invoice({ payments: [{ id: 'p1', amount: 330, date: '2026-03-02' }] })));
  assert.ok(drawn(text, 'PAID'));
  assert.ok(!drawn(text, 'Payment instructions:'));
  assert.ok(!drawn(text, 'Balance due'));
  assert.ok(!drawn(pdfText(generateInvoicePDF(invoice())), 'PAID'));
});

test('quotes never print payment instructions or a PAID stamp', () => {
  const text = pdfText(generateInvoicePDF(invoice({ type: 'quote', status: 'quote' })));
  assert.ok(!drawn(text, 'Payment instructions:'));
  assert.ok(!drawn(text, 'PAID'));
});

test('other currencies are labelled, and symbols the PDF font lacks fall back to the code', () => {
  // The PDF font stores the euro sign as byte 0x80 (WinAnsi encoding).
  const euro = pdfText(generateInvoicePDF(invoice({ currency: 'EUR' })));
  assert.ok(drawn(euro, 'Total (EUR): \x80330.00'));
  const rupee = pdfText(generateInvoicePDF(invoice({ currency: 'INR' })));
  assert.ok(drawn(rupee, 'Total (INR): INR 330.00'));
  const fromProfile = pdfText(generateInvoicePDF(invoice({ currency: undefined }), { currency: 'CAD', letterhead: {} }));
  assert.ok(drawn(fromProfile, 'Total (CAD): $330.00'));
});
