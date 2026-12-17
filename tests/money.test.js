import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPeriod, adjustmentAmount, calculateTotals, formatMoney, normalizeInvoice, roundMoney, storedStatus, withoutDerived
} from '../src/utils/invoiceData.js';

const items = [{ quantity: 2, unitPrice: 100, tax: 10 }, { quantity: 1, unitPrice: 50, tax: 0 }];

test('money is rounded to cents', () => {
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(1.005), 1.01);
  assert.equal(calculateTotals([{ quantity: 3, unitPrice: 0.1, tax: 0 }]).total, 0.3);
});

test('a percent discount comes off before tax and reduces tax in proportion', () => {
  assert.deepEqual(calculateTotals(items, { type: 'percent', value: 10 }),
    { subtotal: 250, discountTotal: 25, totalTax: 18, total: 243 });
});

test('a fixed discount never exceeds the subtotal, and blank or negative discounts do nothing', () => {
  assert.equal(calculateTotals(items, { type: 'amount', value: 1000 }).total, 0);
  assert.equal(calculateTotals(items, { type: 'amount', value: '' }).total, 270);
  assert.equal(adjustmentAmount(100, { type: 'amount', value: -5 }), 0);
  assert.equal(adjustmentAmount(100, null), 0);
});

test('a deposit is worked out from the total', () => {
  const quote = normalizeInvoice({ type: 'quote', lineItems: items, deposit: { type: 'percent', value: 50 } });
  assert.equal(quote.depositDue, 135);
  assert.equal(normalizeInvoice({ lineItems: items, deposit: { type: 'amount', value: 500 } }).depositDue, 270);
});

test('payments give partly paid, paid, and overdue statuses and a balance due', () => {
  const base = { lineItems: items, status: 'pending', dueDate: '2999-01-01' };
  const partial = normalizeInvoice({ ...base, payments: [{ amount: 100 }] });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.amountPaid, 100);
  assert.equal(partial.balanceDue, 170);
  assert.equal(normalizeInvoice({ ...base, payments: [{ amount: 100 }, { amount: 170 }] }).status, 'paid');
  assert.equal(normalizeInvoice({ ...base, dueDate: '2000-01-01', payments: [{ amount: 100 }] }).status, 'overdue');
});

test('invoices marked paid before payments existed count as paid in full', () => {
  const legacy = normalizeInvoice({ lineItems: items, status: 'paid', dueDate: '2000-01-01' });
  assert.equal(legacy.status, 'paid');
  assert.equal(legacy.amountPaid, 270);
  assert.equal(legacy.balanceDue, 0);
});

test('raising the total of a paid invoice makes it partly paid again', () => {
  const invoice = normalizeInvoice({ lineItems: [{ quantity: 3, unitPrice: 100, tax: 10 }], status: 'paid', payments: [{ amount: 270 }] });
  assert.equal(invoice.status, 'partial');
  assert.equal(invoice.balanceDue, 60);
});

test('only quote, paid, or pending is stored, and derived fields are not written back', () => {
  assert.equal(storedStatus({ lineItems: items, status: 'partial', payments: [{ amount: 1 }] }), 'pending');
  assert.equal(storedStatus({ lineItems: items, status: 'overdue', payments: [{ amount: 270 }] }), 'paid');
  assert.equal(storedStatus({ type: 'quote', status: 'pending' }), 'quote');
  assert.deepEqual(Object.keys(withoutDerived({ a: 1, amountPaid: 1, balanceDue: 2, depositDue: 3 })), ['a']);
});

test('currency formatting uses the local symbol and falls back for unknown codes', () => {
  assert.equal(formatMoney(1234.5, 'USD'), '$1,234.50');
  assert.equal(formatMoney(1234.5, 'EUR'), '€1,234.50');
  assert.equal(formatMoney(-20, 'CAD'), '-$20.00');
  assert.equal(formatMoney(5, 'NOPE'), 'NOPE 5.00');
});

test('repeat dates keep their day of the month and handle short months', () => {
  assert.equal(addPeriod('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(addPeriod('2026-02-28', 'monthly', 31), '2026-03-31');
  assert.equal(addPeriod('2028-01-31', 'monthly'), '2028-02-29');
  assert.equal(addPeriod('2026-11-15', 'quarterly'), '2027-02-15');
  assert.equal(addPeriod('2026-12-30', 'weekly'), '2027-01-06');
  assert.equal(addPeriod('2026-12-30', 'biweekly'), '2027-01-13');
  assert.equal(addPeriod('2028-02-29', 'yearly'), '2029-02-28');
  assert.throws(() => addPeriod('2026-01-01', 'daily'), /Unknown frequency/);
});
