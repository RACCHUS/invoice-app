import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/loader.mjs', import.meta.url);
const { invoiceService } = await import('../src/services/InvoiceServices.js');
const { store, resetStore } = await import('./helpers/firestoreMock.js');

const userId = 'user-1';
const invoice = (overrides = {}) => ({
  userId, type: 'invoice', status: 'pending', invoiceNumber: 'INV-0001', date: '2026-01-10', dueDate: '2999-01-01',
  recipient: { name: 'Acme' }, lineItems: [{ description: 'Framing', quantity: 1, unitPrice: 1000, tax: 0 }],
  ...overrides
});
const save = (data, options = {}) => invoiceService.saveWithDetails(data, { saveClient: false, saveItems: false, ...options });
const stored = id => store.get('invoices').get(id);

beforeEach(() => resetStore());

test('a number already used by another invoice is refused, but quotes have their own numbers', async () => {
  await save(invoice());
  await assert.rejects(() => save(invoice()), { code: 'duplicate-number', message: /INV-0001 is already used/ });
  await assert.rejects(() => save(invoice({ invoiceNumber: '  INV-0001 ' })), { code: 'duplicate-number' });
  await save(invoice({ type: 'quote', status: 'quote' }));
  assert.equal(store.get('invoices').size, 2);
});

test('editing an invoice can keep its own number', async () => {
  const id = await save(invoice());
  await save(invoice({ notes: 'edited' }), { id });
  assert.equal(stored(id).notes, 'edited');
});

test('a blank number is refused', async () => {
  await assert.rejects(() => save(invoice({ invoiceNumber: '  ' })), /number is required/);
});

test('recording part payments tracks the balance, and the final payment marks it paid', async () => {
  const id = await save(invoice());
  let current = await invoiceService.getInvoiceById(id);
  current = await invoiceService.recordPayment(current, { amount: '250', date: '2026-01-15', method: 'Cheque', note: ' Deposit ' });
  assert.equal(current.status, 'partial');
  assert.equal(current.balanceDue, 750);
  assert.equal(stored(id).status, 'pending');
  assert.deepEqual(stored(id).payments.map(p => [p.amount, p.method, p.note]), [[250, 'Cheque', 'Deposit']]);

  current = await invoiceService.markPaid(current);
  assert.equal(current.status, 'paid');
  assert.equal(stored(id).status, 'paid');
  assert.deepEqual(stored(id).payments.map(p => p.amount), [250, 750]);
});

test('removing a payment reopens the balance; marking unpaid clears all payments', async () => {
  const id = await save(invoice());
  let current = await invoiceService.markPaid(await invoiceService.getInvoiceById(id));
  current = await invoiceService.removePayment(current, current.payments[0].id);
  assert.equal(current.status, 'pending');
  assert.equal(current.balanceDue, 1000);
  current = await invoiceService.recordPayment(current, { amount: 1000 });
  current = await invoiceService.markUnpaid(current);
  assert.deepEqual(stored(id).payments, []);
  assert.equal(stored(id).status, 'pending');
});

test('zero or negative payments are refused', async () => {
  const id = await save(invoice());
  const current = await invoiceService.getInvoiceById(id);
  await assert.rejects(() => invoiceService.recordPayment(current, { amount: 0 }), /greater than zero/);
  await assert.rejects(() => invoiceService.recordPayment(current, { amount: -5 }), /greater than zero/);
});

test('a legacy paid invoice can be marked unpaid, and paying it again records one full payment', async () => {
  const id = await save(invoice({ status: 'paid' }));
  let current = await invoiceService.getInvoiceById(id);
  assert.equal(current.status, 'paid');
  current = await invoiceService.markUnpaid(current);
  assert.equal(current.balanceDue, 1000);
  current = await invoiceService.markPaid(current);
  assert.deepEqual(stored(id).payments.map(p => p.amount), [1000]);
});

test('saving a paid invoice keeps it paid and does not store derived fields', async () => {
  const id = await save(invoice());
  const paid = await invoiceService.markPaid(await invoiceService.getInvoiceById(id));
  await save({ ...paid, notes: 'edited' }, { id });
  assert.equal(stored(id).status, 'paid');
  assert.equal(stored(id).amountPaid, undefined);
  assert.equal(stored(id).balanceDue, undefined);
});

test('paid invoices can be deleted', async () => {
  const id = await save(invoice());
  await invoiceService.markPaid(await invoiceService.getInvoiceById(id));
  await invoiceService.deleteInvoice(id);
  assert.equal(await invoiceService.getInvoiceById(id), null);
});

test('a discount is saved and reflected in the stored totals', async () => {
  const id = await save(invoice({ discount: { type: 'percent', value: 10 } }));
  assert.equal(stored(id).total, 900);
  assert.equal(stored(id).discountTotal, 100);
});
