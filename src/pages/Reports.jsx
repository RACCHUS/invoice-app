import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/auth';
import { useProfile } from '../contexts/profile';
import { invoiceService } from '../services/InvoiceServices';
import { formatMoney, isQuote, localDate } from '../utils/invoiceData';
import { currencyOf, downloadText, invoicesCsv, paymentsCsv, summarize, yearStart } from '../utils/reports';
import { friendlyError } from '../utils/errors';

const monthName = key => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

const PRESETS = {
  thisYear: () => ({ from: yearStart(), to: localDate() }),
  lastYear: () => {
    const year = Number(localDate().slice(0, 4)) - 1;
    return { from: `${year}-01-01`, to: `${year}-12-31` };
  },
  all: () => ({ from: '', to: '' })
};

export default function Reports() {
  const { currentUser } = useAuth();
  const { profile } = useProfile();
  const [state, setState] = useState({ uid: null, invoices: [], error: '' });
  const [range, setRange] = useState(PRESETS.thisYear);
  const [chosenCurrency, setChosenCurrency] = useState('');

  useEffect(() => {
    let active = true;
    invoiceService.getInvoices(currentUser.uid)
      .then(all => active && setState({ uid: currentUser.uid, invoices: all.filter(invoice => !isQuote(invoice)), error: '' }))
      .catch(error => active && setState({ uid: currentUser.uid, invoices: [], error: friendlyError('load your invoices', error) }));
    return () => { active = false; };
  }, [currentUser.uid]);

  if (state.uid !== currentUser.uid) return <div className="centered-screen"><div className="spinner"></div></div>;

  const fallback = profile.currency || 'USD';
  const currencies = [...new Set([fallback, ...state.invoices.map(invoice => currencyOf(invoice, fallback))])];
  const currency = currencies.includes(chosenCurrency) ? chosenCurrency : fallback;
  const money = amount => formatMoney(amount, currency);
  const invoices = state.invoices.filter(invoice => currencyOf(invoice, fallback) === currency);
  const report = summarize(invoices, range);
  const inRange = invoices.filter(invoice => (!range.from || invoice.date >= range.from) && (!range.to || invoice.date <= range.to));
  const suffix = `${range.from || 'start'}_to_${range.to || 'today'}`;

  return (
    <div className="container wide">
      <h1 className="page-title">Reports</h1>
      {state.error && <p role="alert">{state.error}</p>}
      <div className="filter-card">
        <div className="filter-row">
          <label className="form-label">From
            <input className="form-input" type="date" value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} />
          </label>
          <label className="form-label">To
            <input className="form-input" type="date" value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} />
          </label>
          {currencies.length > 1 && <label className="form-label">Currency
            <select className="form-input" value={currency} onChange={e => setChosenCurrency(e.target.value)}>
              {currencies.map(code => <option key={code}>{code}</option>)}
            </select>
          </label>}
        </div>
        <div className="filter-btn-group">
          <button type="button" className="filter-btn" onClick={() => setRange(PRESETS.thisYear())}>This year</button>
          <button type="button" className="filter-btn" onClick={() => setRange(PRESETS.lastYear())}>Last year</button>
          <button type="button" className="filter-btn" onClick={() => setRange(PRESETS.all())}>All time</button>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card stat-card purple"><p className="stat-label">Invoiced</p><p className="stat-value">{money(report.invoiced)}</p>
          <p className="stat-detail">{report.invoiceCount} invoices dated in this period</p></div>
        <div className="card stat-card green"><p className="stat-label">Collected</p><p className="stat-value">{money(report.collected)}</p>
          <p className="stat-detail">Payments received in this period</p></div>
        <div className="card stat-card blue"><p className="stat-label">Tax on invoices</p><p className="stat-value">{money(report.tax)}</p>
          <p className="stat-detail">Discounts given: {money(report.discounts)}</p></div>
        <div className="card stat-card red"><p className="stat-label">Owed to you now</p><p className="stat-value">{money(report.outstanding)}</p>
          <p className="stat-detail">{money(report.overdue)} overdue</p></div>
      </div>

      <div className="card">
        <div className="section-header">
          <h2 className="section-title">Export for your accountant</h2>
        </div>
        <p className="form-help">Spreadsheet (CSV) files that open in Excel, Google Sheets, or Numbers. Invoices dated in the chosen period, in {currency}.</p>
        <div className="form-actions">
          <button type="button" className="btn-primary" disabled={!inRange.length}
            onClick={() => downloadText(invoicesCsv(inRange, fallback), `invoices_${suffix}.csv`)}>Download invoices CSV</button>
          <button type="button" className="btn-secondary" disabled={!inRange.length}
            onClick={() => downloadText(paymentsCsv(inRange, fallback), `payments_${suffix}.csv`)}>Download payments CSV</button>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">By month</h2>
        {report.byMonth.length === 0 ? <p className="form-help">No invoices or payments in this period.</p> : (
          <div className="table-responsive">
            <table className="invoice-table">
              <thead><tr><th>Month</th><th>Invoices</th><th>Invoiced</th><th>Tax</th><th>Collected</th></tr></thead>
              <tbody>
                {report.byMonth.map(row => (
                  <tr key={row.month}>
                    <td data-label="Month">{monthName(row.month)}</td>
                    <td data-label="Invoices">{row.count}</td>
                    <td data-label="Invoiced">{money(row.invoiced)}</td>
                    <td data-label="Tax">{money(row.tax)}</td>
                    <td data-label="Collected">{money(row.collected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="section-title">By client</h2>
        {report.byClient.length === 0 ? <p className="form-help">No invoices in this period.</p> : (
          <div className="table-responsive">
            <table className="invoice-table">
              <thead><tr><th>Client</th><th>Invoices</th><th>Invoiced</th><th>Paid</th><th>Outstanding</th></tr></thead>
              <tbody>
                {report.byClient.map(row => (
                  <tr key={row.client}>
                    <td data-label="Client">{row.client}</td>
                    <td data-label="Invoices">{row.count}</td>
                    <td data-label="Invoiced">{money(row.invoiced)}</td>
                    <td data-label="Paid">{money(row.paid)}</td>
                    <td data-label="Outstanding">{money(row.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
