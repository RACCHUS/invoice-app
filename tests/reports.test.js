import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInvoice } from '../src/utils/invoiceData.js';
import { invoicesCsv, paymentsCsv, summarize, toCsv } from '../src/utils/reports.js';

const make = overrides => normalizeInvoice({
  type: 'invoice', status: 'pending', invoiceNumber: 'INV-1', date: '2026-01-10', dueDate: '2999-01-01',
  recipient: { name: 'Acme' }, lineItems: [{ description: 'Work', quantity: 1, unitPrice: 100, tax: 10 }], ...overrides
});
const invoices = [
  make({ invoiceNumber: 'INV-1', payments: [{ amount: 50, date: '2026-01-20' }] }),
  make({ invoiceNumber: 'INV-2', date: '2026-02-05', recipient: { name: 'Bolt Co' }, status: 'paid' }),
  make({ invoiceNumber: 'INV-3', date: '2025-12-01', dueDate: '2000-01-01', payments: [{ amount: 10, date: '2026-01-02' }] }),
  make({ invoiceNumber: 'Q-1', type: 'quote', status: 'quote' })
];

test('summaries count invoices by date, payments by payment date, and what is owed today', () => {
  const report = summarize(invoices, { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(report.invoiceCount, 2);
  assert.equal(report.invoiced, 220);
  assert.equal(report.tax, 20);
  assert.equal(report.collected, 50 + 110 + 10);
  assert.equal(report.outstanding, 60 + 100);
  assert.equal(report.outstandingCount, 2);
  assert.equal(report.overdue, 100);
  assert.equal(report.overdueCount, 1);
  assert.deepEqual(report.byMonth.map(row => [row.month, row.invoiced, row.collected]),
    [['2026-01', 110, 60], ['2026-02', 110, 110]]);
  assert.deepEqual(report.byClient.map(row => [row.client, row.invoiced, row.paid, row.outstanding]),
    [['Acme', 110, 50, 60], ['Bolt Co', 110, 110, 0]]);
});

test('CSV cells are quoted and spreadsheet formulas in text are neutralised', () => {
  const csv = toCsv([{ name: '=HYPERLINK("x")', note: 'a,b', amount: '-5.00' }], [
    { label: 'Name', value: row => row.name },
    { label: 'Note', value: row => row.note },
    { label: 'Amount', value: row => row.amount, number: true }
  ]);
  assert.equal(csv, 'Name,Note,Amount\r\n"\'=HYPERLINK(""x"")","a,b",-5.00');
});

test('invoice and payment exports leave out quotes and include legacy paid invoices', () => {
  const rows = invoicesCsv(invoices).split('\r\n');
  assert.equal(rows.length, 4);
  assert.match(rows[0], /^Invoice number,Date,Due date,Client/);
  assert.match(rows[1], /^INV-1,2026-01-10,2999-01-01,Acme,,,partial,USD,100.00,0.00,10.00,110.00,50.00,60.00$/);
  const payments = paymentsCsv(invoices).split('\r\n');
  assert.deepEqual(payments.slice(1).map(row => row.split(',').slice(0, 2)),
    [['2026-01-02', 'INV-3'], ['2026-01-20', 'INV-1'], ['2026-02-05', 'INV-2']]);
});
