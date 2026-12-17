import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { useProfile } from '../contexts/profile';
import { invoiceService } from '../services/InvoiceServices';
import { formatMoney, isQuote, localDate, statusLabel } from '../utils/invoiceData';
import { currencyOf, monthStart, summarize, yearStart } from '../utils/reports';
import { formatDate } from '../utils/formatters';
import { friendlyError } from '../utils/errors';

function StatCard({ label, value, detail, tone, to }) {
  return (
    <Link to={to} className={`card stat-card ${tone}`}>
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      {detail && <p className="stat-detail">{detail}</p>}
    </Link>
  );
}

const QUICK_ACTIONS = [
  ['/invoices/new', 'Create invoice'],
  ['/quotes/new', 'Create quote'],
  ['/invoices', 'All invoices'],
  ['/clients', 'Clients'],
  ['/reports', 'Reports & export'],
  ['/settings', 'Business profile']
];

export default function Dashboard() {
  const { currentUser } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const [state, setState] = useState({ uid: null, invoices: [], error: '' });
  const loading = state.uid !== currentUser.uid;

  useEffect(() => {
    let active = true;
    invoiceService.getInvoices(currentUser.uid)
      .then(all => active && setState({ uid: currentUser.uid, invoices: all.filter(invoice => !isQuote(invoice)), error: '' }))
      .catch(error => {
        console.error('Error fetching invoices:', error);
        if (active) setState({ uid: currentUser.uid, invoices: [], error: friendlyError('load your invoices', error) });
      });
    return () => { active = false; };
  }, [currentUser.uid]);

  if (loading) return <div className="centered-screen"><div className="loading-container"><div className="spinner"></div><p className="loading-text">Loading dashboard...</p></div></div>;

  const currency = profile.currency || 'USD';
  const money = amount => formatMoney(amount, currency);
  const invoices = state.invoices.filter(invoice => currencyOf(invoice, currency) === currency);
  const otherCurrencies = state.invoices.length - invoices.length;
  const today = localDate();
  const thisMonth = summarize(invoices, { from: monthStart(today), to: today });
  const thisYear = summarize(invoices, { from: yearStart(today), to: today });
  const recent = [...state.invoices].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6);

  return (
    <div className="container wide">
      {state.error && <p role="alert">{state.error}</p>}
      <h1 className="page-title">Dashboard</h1>
      {!profileLoading && !profile.businessName?.trim() && (
        <div className="card setup-card">
          <div>
            <strong>Set up your business profile</strong>
            <p className="form-help">Add your business details, logo or letterhead, payment instructions, and default terms once, and every new invoice uses them.</p>
          </div>
          <Link to="/settings" className="btn-primary">Set up profile</Link>
        </div>
      )}
      <div className="stat-grid">
        <StatCard to="/invoices" tone="blue" label="Outstanding" value={money(thisYear.outstanding)}
          detail={`${thisYear.outstandingCount} unpaid invoice${thisYear.outstandingCount === 1 ? '' : 's'}`} />
        <StatCard to="/invoices" tone="red" label="Overdue" value={money(thisYear.overdue)}
          detail={`${thisYear.overdueCount} overdue invoice${thisYear.overdueCount === 1 ? '' : 's'}`} />
        <StatCard to="/reports" tone="green" label="Collected this month" value={money(thisMonth.collected)}
          detail={`${money(thisYear.collected)} this year`} />
        <StatCard to="/reports" tone="purple" label="Invoiced this year" value={money(thisYear.invoiced)}
          detail={`${thisYear.invoiceCount} invoice${thisYear.invoiceCount === 1 ? '' : 's'}`} />
      </div>
      {otherCurrencies > 0 && <p className="form-help">Totals are in {currency} and leave out {otherCurrencies} invoice{otherCurrencies === 1 ? '' : 's'} in other currencies (see Reports).</p>}

      <div className="card">
        <h2 className="section-title">Quick actions</h2>
        <div className="quick-actions">
          {QUICK_ACTIONS.map(([to, label]) => <Link key={to} to={to} className="quick-action">{label}</Link>)}
        </div>
      </div>

      <div className="card">
        <div className="section-header">
          <h2 className="section-title">Recent invoices</h2>
          <Link to="/invoices">View all</Link>
        </div>
        {recent.length === 0 ? (
          <div className="table-empty">
            <p className="table-empty-text">No invoices yet</p>
            <Link to="/invoices/new" className="btn-primary">Create your first invoice</Link>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="invoice-table">
              <thead><tr><th>Invoice #</th><th>Client</th><th>Total</th><th>Balance</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {recent.map(invoice => (
                  <tr key={invoice.id}>
                    <td data-label="Invoice #"><Link to={`/invoices/${invoice.id}`}>#{invoice.invoiceNumber || invoice.id.slice(-6)}</Link></td>
                    <td data-label="Client">{invoice.recipient?.name || invoice.clientName || 'Unknown client'}</td>
                    <td data-label="Total">{formatMoney(invoice.total, currencyOf(invoice, currency))}</td>
                    <td data-label="Balance">{formatMoney(invoice.status === 'paid' ? 0 : invoice.balanceDue, currencyOf(invoice, currency))}</td>
                    <td data-label="Status"><span className={`status-badge ${invoice.status}`}>{statusLabel(invoice)}</span></td>
                    <td data-label="Date">{formatDate(invoice.date || invoice.createdAt)}</td>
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
