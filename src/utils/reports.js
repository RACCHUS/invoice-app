import { isQuote, localDate, roundMoney } from './invoiceData.js';

const inRange = (date, { from = '', to = '' } = {}) => Boolean(date) && (!from || date >= from) && (!to || date <= to);

// Money received for an invoice, by date. Invoices marked paid before payments were recorded count
// as paid on their invoice date.
export const paymentsOf = invoice => (invoice.payments?.length
  ? invoice.payments.map(payment => ({ date: payment.date, amount: Number(payment.amount || 0), method: payment.method || '', note: payment.note || '' }))
  : invoice.status === 'paid' ? [{ date: invoice.date, amount: Number(invoice.total || 0), method: '', note: 'Marked paid' }] : []);

export const currencyOf = (invoice, fallback = 'USD') => invoice.currency || fallback;

// invoices: normalized invoices in one currency (quotes are ignored).
// Invoiced and tax count invoices dated in the range; collected counts payments received in the range;
// outstanding and overdue are what is owed today, whatever the range.
export function summarize(invoices, range = {}) {
  const bills = invoices.filter(invoice => !isQuote(invoice));
  const dated = bills.filter(invoice => inRange(invoice.date, range));
  const sum = (list, pick) => roundMoney(list.reduce((total, item) => total + Number(pick(item) || 0), 0));
  const unpaid = bills.filter(invoice => invoice.status !== 'paid' && invoice.balanceDue > 0);
  const overdue = unpaid.filter(invoice => invoice.status === 'overdue');
  const received = bills.flatMap(invoice => paymentsOf(invoice).map(payment => ({ ...payment, invoice })))
    .filter(payment => inRange(payment.date, range));

  const months = new Map();
  const month = key => {
    if (!months.has(key)) months.set(key, { month: key, invoiced: 0, tax: 0, collected: 0, count: 0 });
    return months.get(key);
  };
  dated.forEach(invoice => {
    const row = month(invoice.date.slice(0, 7));
    row.invoiced += invoice.total || 0;
    row.tax += invoice.totalTax || 0;
    row.count += 1;
  });
  received.forEach(payment => { month(payment.date.slice(0, 7)).collected += payment.amount; });

  const clients = new Map();
  dated.forEach(invoice => {
    const name = invoice.recipient?.name?.trim() || 'No client name';
    if (!clients.has(name)) clients.set(name, { client: name, invoiced: 0, paid: 0, outstanding: 0, count: 0 });
    const row = clients.get(name);
    row.invoiced += invoice.total || 0;
    row.paid += invoice.amountPaid || 0;
    row.outstanding += invoice.status === 'paid' ? 0 : Math.max(invoice.balanceDue || 0, 0);
    row.count += 1;
  });
  const rounded = row => Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key, typeof value === 'number' && key !== 'count' ? roundMoney(value) : value]));

  return {
    invoiced: sum(dated, invoice => invoice.total),
    tax: sum(dated, invoice => invoice.totalTax),
    discounts: sum(dated, invoice => invoice.discountTotal),
    invoiceCount: dated.length,
    collected: sum(received, payment => payment.amount),
    outstanding: sum(unpaid, invoice => invoice.balanceDue),
    outstandingCount: unpaid.length,
    overdue: sum(overdue, invoice => invoice.balanceDue),
    overdueCount: overdue.length,
    byMonth: [...months.values()].map(rounded).sort((a, b) => a.month.localeCompare(b.month)),
    byClient: [...clients.values()].map(rounded).sort((a, b) => b.invoiced - a.invoiced)
  };
}

export const yearStart = (today = localDate()) => `${today.slice(0, 4)}-01-01`;
export const monthStart = (today = localDate()) => `${today.slice(0, 7)}-01`;

// CSV with quoting, plus protection against spreadsheet formula injection in text cells
// (a client name like "=HYPERLINK(...)" is written as text, not run as a formula).
const csvCell = (value, text) => {
  let cell = value === null || value === undefined ? '' : String(value);
  if (text && /^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
};

export function toCsv(rows, columns) {
  const header = columns.map(column => csvCell(column.label, true)).join(',');
  const lines = rows.map(row => columns.map(column => csvCell(column.value(row), !column.number)).join(','));
  return [header, ...lines].join('\r\n');
}

const amount = value => roundMoney(value).toFixed(2);

export const invoicesCsv = (invoices, fallbackCurrency = 'USD') => toCsv(invoices.filter(invoice => !isQuote(invoice)), [
  { label: 'Invoice number', value: invoice => invoice.invoiceNumber },
  { label: 'Date', value: invoice => invoice.date },
  { label: 'Due date', value: invoice => invoice.dueDate },
  { label: 'Client', value: invoice => invoice.recipient?.name },
  { label: 'Client email', value: invoice => invoice.recipient?.email },
  { label: 'Job site', value: invoice => invoice.jobSite },
  { label: 'Status', value: invoice => invoice.status },
  { label: 'Currency', value: invoice => currencyOf(invoice, fallbackCurrency) },
  { label: 'Subtotal', value: invoice => amount(invoice.subtotal), number: true },
  { label: 'Discount', value: invoice => amount(invoice.discountTotal), number: true },
  { label: 'Tax', value: invoice => amount(invoice.totalTax), number: true },
  { label: 'Total', value: invoice => amount(invoice.total), number: true },
  { label: 'Paid', value: invoice => amount(invoice.amountPaid), number: true },
  { label: 'Balance due', value: invoice => amount(invoice.status === 'paid' ? 0 : invoice.balanceDue), number: true }
]);

export const paymentsCsv = (invoices, fallbackCurrency = 'USD') => toCsv(
  invoices.filter(invoice => !isQuote(invoice))
    .flatMap(invoice => paymentsOf(invoice).map(payment => ({ ...payment, invoice })))
    .sort((a, b) => String(a.date).localeCompare(String(b.date))),
  [
    { label: 'Payment date', value: payment => payment.date },
    { label: 'Invoice number', value: payment => payment.invoice.invoiceNumber },
    { label: 'Client', value: payment => payment.invoice.recipient?.name },
    { label: 'Currency', value: payment => currencyOf(payment.invoice, fallbackCurrency) },
    { label: 'Amount', value: payment => amount(payment.amount), number: true },
    { label: 'Method', value: payment => payment.method },
    { label: 'Note', value: payment => payment.note }
  ]
);

// Starts a browser download of the text as a file.
export function downloadText(text, fileName, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
