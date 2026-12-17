import { formatMoney } from './invoiceData.js';

export const formatCurrency = (amount, currency = 'USD') => formatMoney(amount, currency);

// Date-only strings (YYYY-MM-DD) are shown as that calendar day, not shifted by the UTC offset.
export const formatDate = (date, options = {}) => {
  if (!date) return 'N/A';

  const dateObj = typeof date.seconds === 'number' ? new Date(date.seconds * 1000)
    : typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00`) : new Date(date);

  return dateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', ...options });
};
