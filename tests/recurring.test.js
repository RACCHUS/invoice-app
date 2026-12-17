import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/loader.mjs', import.meta.url);
const { invoiceService } = await import('../src/services/InvoiceServices.js');
const { recurringService } = await import('../src/services/recurringService.js');
const { store, resetStore } = await import('./helpers/firestoreMock.js');

const userId = 'user-1';
const source = {
  id: 'source', userId, invoiceNumber: 'INV-0005', date: '2026-01-31', dueDate: '2026-02-14',
  recipient: { name: 'Acme' }, currency: 'CAD', notes: 'Monthly maintenance',
  lineItems: [{ description: 'Maintenance', quantity: 1, unitPrice: 200, tax: 13, rowKey: 'x' }],
  discount: { type: 'amount', value: 20 }, payments: [{ amount: 1 }]
};
const invoices = async () => (await invoiceService.getInvoices(userId)).sort((a, b) => a.date.localeCompare(b.date));

beforeEach(async () => {
  resetStore();
  await invoiceService.saveWithDetails({ ...source, id: undefined, type: 'invoice', status: 'pending' }, { saveClient: false, saveItems: false });
});

test('due repeats are created with the next numbers, their own dates and due dates, and no payments', async () => {
  const id = await recurringService.createSchedule(userId, source, { frequency: 'monthly', startDate: '2026-02-28', termsDays: 14 });
  const schedule = store.get('recurring').get(id);
  assert.equal(schedule.anchorDay, 28);
  assert.equal(schedule.template.lineItems[0].rowKey, undefined);
  assert.equal(schedule.template.payments, undefined);

  const created = await recurringService.generateDue(userId, '2026-04-30');
  assert.deepEqual(created.map(item => [item.invoiceNumber, item.date]),
    [['INV-0006', '2026-02-28'], ['INV-0007', '2026-03-28'], ['INV-0008', '2026-04-28']]);
  const repeats = (await invoices()).filter(invoice => invoice.recurringId === id);
  assert.equal(repeats.length, 3);
  assert.deepEqual(repeats.map(invoice => invoice.dueDate), ['2026-03-14', '2026-04-11', '2026-05-12']);
  assert.ok(repeats.every(invoice => invoice.total === 203.4 && invoice.currency === 'CAD'));
  assert.ok(repeats.every(invoice => store.get('invoices').get(invoice.id).status === 'pending'));
  assert.ok(repeats.every(invoice => invoice.payments.length === 0));
  assert.equal(store.get('recurring').get(id).nextDate, '2026-05-28');
  assert.equal(store.get('recurring').get(id).createdCount, 3);
});

test('running again creates nothing new until the next date', async () => {
  await recurringService.createSchedule(userId, source, { frequency: 'weekly', startDate: '2026-02-02' });
  assert.equal((await recurringService.generateDue(userId, '2026-02-03')).length, 1);
  assert.equal((await recurringService.generateDue(userId, '2026-02-03')).length, 0);
  assert.equal((await recurringService.generateDue(userId, '2026-02-09')).length, 1);
});

test('paused schedules are skipped and schedules stop after their end date', async () => {
  const paused = await recurringService.createSchedule(userId, source, { frequency: 'monthly', startDate: '2026-02-01' });
  await recurringService.updateSchedule(paused, { active: false });
  const ending = await recurringService.createSchedule(userId, source, { frequency: 'monthly', startDate: '2026-02-01', endDate: '2026-03-15' });
  const created = await recurringService.generateDue(userId, '2026-12-31');
  assert.deepEqual(created.map(item => item.scheduleId), [ending, ending]);
  assert.equal(store.get('recurring').get(ending).active, false);
});

test('a long absence creates at most 24 invoices in one run', async () => {
  await recurringService.createSchedule(userId, source, { frequency: 'weekly', startDate: '2020-01-06' });
  assert.equal((await recurringService.generateDue(userId, '2026-01-01')).length, 24);
});

test('a schedule needs a start date, and deleting it keeps the invoices it made', async () => {
  await assert.rejects(() => recurringService.createSchedule(userId, source, { frequency: 'monthly', startDate: '' }), /first repeat/);
  const id = await recurringService.createSchedule(userId, source, { frequency: 'monthly', startDate: '2026-02-01' });
  await recurringService.generateDue(userId, '2026-02-01');
  await recurringService.deleteSchedule(id);
  assert.equal(store.get('recurring').size, 0);
  assert.equal((await invoices()).length, 2);
});
