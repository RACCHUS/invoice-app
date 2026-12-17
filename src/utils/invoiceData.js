export const isQuote = invoice => invoice.type === 'quote' || invoice.status === 'quote';

export const cleanText = value => (value === null || value === undefined ? '' : String(value).trim());

// Trimmed, non-empty values only, so blank optional fields are never printed.
export const presentLines = (...values) => values.map(cleanText).filter(Boolean);

export const localDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseDate = value => {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Date(year, month - 1, day);
};

export const addDays = (value, days) => {
  if (!value || days === '' || days === null || days === undefined || Number.isNaN(Number(days))) return '';
  const date = parseDate(value);
  date.setDate(date.getDate() + Number(days));
  return localDate(date);
};

export const daysBetween = (from, to) => (from && to
  ? Math.round((parseDate(to) - parseDate(from)) / 86400000) : null);

export const PAYMENT_TERMS = [
  { value: '', label: 'No default due date' },
  { value: '0', label: 'Due on receipt' },
  { value: '7', label: 'Net 7 (7 days)' },
  { value: '14', label: 'Net 14' },
  { value: '15', label: 'Net 15' },
  { value: '30', label: 'Net 30' },
  { value: '45', label: 'Net 45' },
  { value: '60', label: 'Net 60' }
];

export const FREQUENCIES = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  yearly: 'Yearly'
};

// Next occurrence after `value`. Monthly schedules keep their anchor day (the 31st falls back to the
// last day of shorter months, then returns to the 31st) instead of drifting earlier each month.
export function addPeriod(value, frequency, anchorDay = parseDate(value).getDate()) {
  if (frequency === 'weekly') return addDays(value, 7);
  if (frequency === 'biweekly') return addDays(value, 14);
  const months = { monthly: 1, quarterly: 3, yearly: 12 }[frequency];
  if (!months) throw new Error(`Unknown frequency: ${frequency}`);
  const date = parseDate(value);
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(anchorDay, lastDay));
  return localDate(target);
}

// Money is rounded to cents at each total so sums match what is printed.
export const roundMoney = value => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

export const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'JMD', 'TTD', 'GYD', 'BBD', 'BSD', 'XCD', 'MXN', 'INR', 'ZAR', 'NGN', 'PHP'];

export const formatMoney = (amount, currency = 'USD') => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', currencyDisplay: 'narrowSymbol' })
      .format(roundMoney(amount));
  } catch {
    return `${currency} ${roundMoney(amount).toFixed(2)}`;
  }
};

// An adjustment is { type: 'percent' | 'amount', value }. It never exceeds the base it applies to.
export function adjustmentAmount(base, adjustment) {
  const value = Number(adjustment?.value || 0);
  if (!value || base <= 0) return 0;
  const amount = adjustment.type === 'percent' ? base * value / 100 : value;
  return roundMoney(Math.min(Math.max(amount, 0), base));
}

// The discount comes off the subtotal before tax, so each line's tax shrinks in proportion.
export function calculateTotals(lineItems = [], discount = null) {
  const subtotal = roundMoney(lineItems.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unitPrice), 0));
  const lineTax = lineItems.reduce((sum, item) =>
    sum + Number(item.quantity) * Number(item.unitPrice) * Number(item.tax || 0) / 100, 0);
  const discountTotal = adjustmentAmount(subtotal, discount);
  const ratio = subtotal > 0 ? discountTotal / subtotal : 0;
  const totalTax = roundMoney(lineTax * (1 - ratio));
  return { subtotal, discountTotal, totalTax, total: roundMoney(subtotal - discountTotal + totalTax) };
}

export const lineTotal = item => roundMoney(Number(item.quantity) * Number(item.unitPrice) * (1 + Number(item.tax || 0) / 100));

export const sumPayments = payments => roundMoney((payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0));

export function normalizeInvoice(invoice) {
  const lineItems = invoice.lineItems?.map(item => ({
    ...item,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    tax: Number(item.tax || 0)
  }));
  const totals = lineItems ? calculateTotals(lineItems, invoice.discount) : {};
  const total = totals.total ?? Number(invoice.total || 0);
  const payments = invoice.payments || [];
  // Invoices marked paid before payments were recorded count as paid in full.
  const amountPaid = payments.length ? sumPayments(payments) : invoice.status === 'paid' ? total : 0;
  const balanceDue = roundMoney(total - amountPaid);
  const settled = payments.length ? balanceDue <= 0 && (total > 0 || invoice.status === 'paid') : invoice.status === 'paid';
  const status = isQuote(invoice) ? 'quote' : settled ? 'paid'
    : invoice.dueDate && invoice.dueDate < localDate() ? 'overdue'
    : amountPaid > 0 ? 'partial'
    : 'pending';
  return {
    ...invoice,
    status,
    ...(lineItems ? { lineItems, ...totals } : {}),
    amountPaid: isQuote(invoice) ? 0 : amountPaid,
    balanceDue: isQuote(invoice) ? total : balanceDue,
    depositDue: adjustmentAmount(total, invoice.deposit)
  };
}

// The status written to the database: only quote, paid, or pending. Overdue and partial are derived on read.
export const storedStatus = invoice => {
  if (isQuote(invoice)) return 'quote';
  return normalizeInvoice(invoice).status === 'paid' ? 'paid' : 'pending';
};

// Fields computed on read that should not be written back.
export const DERIVED_FIELDS = ['amountPaid', 'balanceDue', 'depositDue'];
export const withoutDerived = data => {
  const copy = { ...data };
  DERIVED_FIELDS.forEach(field => delete copy[field]);
  return copy;
};

export const statusLabel = invoice => {
  if (isQuote(invoice)) return invoice.convertedInvoiceId ? 'Converted' : 'Quote';
  return { paid: 'Paid', overdue: 'Overdue', partial: 'Partly paid', pending: 'Unpaid' }[invoice.status] || 'Unpaid';
};

const prefixed = (value, pattern, word) => {
  const text = String(value || '').trim();
  if (!text) return '';
  return pattern.test(text) ? text : `${word} ${text}`;
};

export const locationLabel = item => [
  prefixed(item.building, /^(building|bldg)\b/i, 'Building'),
  prefixed(item.unit, /^(unit|apt|apartment|suite|ste|#)/i, 'Unit')
].filter(Boolean).join(' · ');

// Heading for a row that starts a new building/unit group, or '' if it continues the previous group.
// Items without a location that follow located items get a "General" heading so they don't look like part of the previous building.
export const locationGroupHeading = (items, index) => {
  const label = locationLabel(items[index]);
  const previous = index > 0 ? locationLabel(items[index - 1]) : '';
  if (label === previous) return '';
  return label || 'General';
};

export const startsLocationGroup = (items, index) => Boolean(locationGroupHeading(items, index));

export function locationHistory(invoices, { clientId = '', clientName = '', jobSite = '', building = '' } = {}) {
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const unique = values => [...new Set(values.map(value => String(value || '').trim()).filter(Boolean))];
  const forClient = invoices.filter(invoice => clientId
    ? invoice.clientId === clientId
    : clientName.trim() && same(invoice.recipient?.name, clientName));
  const items = forClient
    .filter(invoice => !jobSite.trim() || same(invoice.jobSite, jobSite))
    .flatMap(invoice => invoice.lineItems || []);
  return {
    jobSites: unique(forClient.map(invoice => invoice.jobSite)),
    buildings: unique(items.map(item => item.building)),
    units: unique(items.filter(item => !building.trim() || same(item.building, building)).map(item => item.unit))
  };
}

export function suggestNextNumber(invoices, type = 'invoice') {
  const matching = invoices.filter(invoice => isQuote(invoice) === (type === 'quote'));
  const numbered = matching.map(invoice => {
    const match = String(invoice.invoiceNumber || '').match(/^(.*?)(\d+)$/);
    return match ? { prefix: match[1], digits: match[2], value: Number(match[2]) } : null;
  }).filter(Boolean);
  if (!numbered.length) return type === 'quote' ? 'QUO-0001' : 'INV-0001';
  // The most recent numbered document determines the active prefix.
  const prefix = numbered[0].prefix;
  const sequence = numbered.filter(number => number.prefix === prefix);
  const highest = sequence.reduce((max, number) => number.value > max.value ? number : max);
  return `${prefix}${String(highest.value + 1).padStart(highest.digits.length, '0')}`;
}
