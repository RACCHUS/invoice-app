import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { useProfile } from '../contexts/profile';
import { invoiceService } from '../services/InvoiceServices';
import { recurringService } from '../services/recurringService';
import { generateInvoicePDF, pdfFileName } from '../utils/pdfGenerator';
import {
  FREQUENCIES, addPeriod, cleanText, daysBetween, formatMoney, isQuote, lineTotal, localDate, locationGroupHeading,
  presentLines, statusLabel
} from '../utils/invoiceData';
import { formatDate } from '../utils/formatters';
import { friendlyError } from '../utils/errors';
import DetailBlock from '../components/DetailBlock';

const PAYMENT_METHODS = ['Cash', 'Cheque', 'Bank transfer', 'E-transfer', 'Card', 'Other'];

function Letterhead({ profile, sender }) {
  const { letterhead } = profile;
  if (!letterhead?.image || letterhead.style === 'none') return null;
  if (letterhead.style === 'banner') return <img className="view-letterhead-banner" src={letterhead.image} alt="Letterhead" />;
  const lines = presentLines(sender?.businessName, sender?.name, sender?.address, sender?.phone, sender?.email, sender?.website, sender?.taxId);
  return (
    <div className="view-letterhead-logo">
      <img src={letterhead.image} alt="Logo" />
      <div>{lines.map((line, index) => <div key={index} className={index === 0 ? 'strong' : ''}>{line}</div>)}</div>
    </div>
  );
}

// Matches the PDF: the From block is left out when the letterhead already shows the business details.
function senderInLetterhead(profile) {
  const letterhead = profile?.letterhead;
  if (!letterhead?.image) return false;
  return letterhead.style === 'logo' || (letterhead.style === 'banner' && letterhead.showSenderDetails === false);
}

function PaymentsPanel({ invoice, onChange, disabled }) {
  const money = amount => formatMoney(amount, invoice.currency);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const payments = invoice.payments || [];

  const run = async action => {
    setBusy(true);
    setError('');
    try {
      onChange(await action());
      setForm(null);
    } catch (error) {
      setError(error.code ? friendlyError('update the payments', error) : error.message);
    } finally {
      setBusy(false);
    }
  };
  const handleRecord = e => {
    e.preventDefault();
    run(() => invoiceService.recordPayment(invoice, form));
  };
  const handleRemove = payment => {
    if (!window.confirm(`Remove the ${money(payment.amount)} payment from ${formatDate(payment.date)}?`)) return;
    run(() => invoiceService.removePayment(invoice, payment.id));
  };

  return (
    <div className="invoice-details-section payments-panel">
      <div className="payments-header">
        <strong>Payments</strong>
        <span>Paid {money(invoice.amountPaid)} of {money(invoice.total)} · <strong>Balance due {money(invoice.balanceDue)}</strong></span>
      </div>
      {payments.length > 0 ? (
        <table className="invoice-table payments-table">
          <thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Note</th><th></th></tr></thead>
          <tbody>
            {payments.map(payment => (
              <tr key={payment.id}>
                <td data-label="Date">{formatDate(payment.date)}</td>
                <td data-label="Amount">{money(payment.amount)}</td>
                <td data-label="Method">{payment.method || '—'}</td>
                <td data-label="Note" className="wrap-cell">{payment.note || '—'}</td>
                <td data-label="Remove"><button type="button" className="action-btn delete" disabled={busy || disabled} onClick={() => handleRemove(payment)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : invoice.status === 'paid'
        ? <p className="form-help">Marked paid (no individual payments were recorded).</p>
        : <p className="form-help">No payments recorded yet.</p>}
      {form ? (
        <form className="payment-form" onSubmit={handleRecord}>
          <fieldset className="document-fields" disabled={busy}>
            <div className="form-grid">
              <label className="form-label">Amount
                <input className="form-input" type="number" step="0.01" min="0.01" required value={form.amount}
                  onChange={e => setForm({ ...form, amount: e.target.value })} />
              </label>
              <label className="form-label">Date
                <input className="form-input" type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="form-label">Method
                <select className="form-input" value={form.method} onChange={e => setForm({ ...form, method: e.target.value })}>
                  <option value="">—</option>
                  {PAYMENT_METHODS.map(method => <option key={method}>{method}</option>)}
                </select>
              </label>
              <label className="form-label">Note
                <input className="form-input" value={form.note} placeholder="e.g. Deposit, cheque #123" onChange={e => setForm({ ...form, note: e.target.value })} />
              </label>
            </div>
            <div className="form-actions">
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
              <button type="submit" className="btn-primary">{busy ? 'Saving...' : 'Save payment'}</button>
            </div>
          </fieldset>
        </form>
      ) : invoice.balanceDue > 0 && (
        <button type="button" className="btn-secondary" disabled={disabled}
          onClick={() => setForm({ amount: invoice.balanceDue.toFixed(2), date: localDate(), method: '', note: '' })}>
          Record a payment
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function RecurringModal({ invoice, profile, userId, onClose, onCreated }) {
  const gap = daysBetween(invoice.date, invoice.dueDate);
  const [form, setForm] = useState({
    frequency: 'monthly',
    startDate: addPeriod(invoice.date || localDate(), 'monthly'),
    endDate: '',
    termsDays: gap !== null && gap >= 0 ? String(gap) : String(profile.paymentTerms ?? '')
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const handleSubmit = async e => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await recurringService.createSchedule(userId, invoice, form);
      onCreated();
    } catch (error) {
      setError(error.code ? friendlyError('set up the repeat', error) : error.message);
      setSaving(false);
    }
  };
  return (
    <div className="modal-backdrop">
      <form className="modal" role="dialog" aria-modal="true" aria-label="Repeat this invoice" onSubmit={handleSubmit}>
        <h3>Repeat this invoice</h3>
        <p className="form-help">A copy of this invoice (same client, items, and prices) is created on each date with the next invoice number.
          Copies are created when you open the app on or after that date, and use this invoice as it is now (later edits to it aren't copied).</p>
        <fieldset className="document-fields" disabled={saving}>
          <label className="form-label">How often
            <select className="form-input" value={form.frequency} onChange={e => setForm({
              ...form, frequency: e.target.value, startDate: addPeriod(invoice.date || localDate(), e.target.value)
            })}>
              {Object.entries(FREQUENCIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="form-label">First repeat on
            <input className="form-input" type="date" required value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
          </label>
          <label className="form-label">Stop after (optional)
            <input className="form-input" type="date" min={form.startDate} value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
          </label>
          <label className="form-label">Due date
            <select className="form-input" value={form.termsDays} onChange={e => setForm({ ...form, termsDays: e.target.value })}>
              <option value="">No due date</option>
              {[0, 7, 14, 15, 30, 45, 60].map(days => <option key={days} value={String(days)}>{days === 0 ? 'Due on receipt' : `${days} days after the invoice date`}</option>)}
              {form.termsDays !== '' && ![0, 7, 14, 15, 30, 45, 60].includes(Number(form.termsDays)) &&
                <option value={form.termsDays}>{form.termsDays} days after the invoice date</option>}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary">{saving ? 'Saving...' : 'Start repeating'}</button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

export default function DocumentView({ type = 'invoice' }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { profile } = useProfile();
  const [state, setState] = useState({ id: null, document: null, error: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const quoteView = type === 'quote';
  const basePath = quoteView ? '/quotes' : '/invoices';
  const document = state.id === id ? state.document : null;
  const loading = state.id !== id;

  useEffect(() => {
    let active = true;
    invoiceService.getInvoiceById(id).then(found => {
      if (!active) return;
      if (found && isQuote(found) !== quoteView) {
        navigate(`${isQuote(found) ? '/quotes' : '/invoices'}/${id}`, { replace: true });
        return;
      }
      setState({ id, document: found, error: found ? '' : `${quoteView ? 'Quote' : 'Invoice'} not found. It may have been deleted.` });
    }).catch(error => {
      console.error('Error loading document:', error);
      if (active) setState({ id, document: null, error: friendlyError(`load this ${type}`, error) });
    });
    return () => { active = false; };
  }, [id, navigate, quoteView, type]);

  const setDocument = updated => setState(prev => ({ ...prev, document: updated }));
  const run = async (action, failure) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (error) {
      setError(error.code ? friendlyError(failure, error) : `Couldn't ${failure}: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePaid = () => {
    if (document.status === 'paid') {
      if (document.payments?.length && !window.confirm('Mark unpaid? This removes all recorded payments for this invoice.')) return;
      run(async () => setDocument(await invoiceService.markUnpaid(document)), 'mark the invoice unpaid');
    } else {
      run(async () => setDocument(await invoiceService.markPaid(document)), 'mark the invoice paid');
    }
  };
  const handleExportPDF = () => {
    try {
      generateInvoicePDF(document, profile).save(pdfFileName(document));
    } catch (error) {
      console.error('Error generating PDF:', error);
      setError(`Couldn't create the PDF: ${error.message}`);
    }
  };
  const handleConvert = () => {
    if (!window.confirm('Create an invoice from this quote? The quote is kept and linked to the new invoice.')) return;
    run(async () => {
      const created = await invoiceService.convertToInvoice(document, { paymentTerms: profile.paymentTerms, paymentInstructions: profile.paymentInstructions });
      navigate(`/invoices/${created.id}`);
    }, 'convert the quote');
  };
  const handleDelete = () => {
    const what = `${quoteView ? 'quote' : 'invoice'} #${document.invoiceNumber}`;
    if (!window.confirm(`Delete ${what}? This can't be undone.`)) return;
    run(async () => {
      await invoiceService.deleteInvoice(id, { quoteId: document.quoteId });
      navigate(basePath);
    }, `delete the ${quoteView ? 'quote' : 'invoice'}`);
  };

  if (loading) return <div className="centered-screen"><div className="spinner"></div></div>;
  if (!document) return <div className="container"><Link to={basePath}>Back</Link><p role="alert">{state.error}</p></div>;

  const money = amount => formatMoney(amount, document.currency || profile.currency);
  const label = quoteView ? 'Quote' : 'Invoice';
  return (
    <div className="container">
      <Link to={basePath}>Back to {quoteView ? 'quotes' : 'invoices'}</Link>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="success-text">{notice}</p>}
      <div className="invoice-details-card">
        <Letterhead profile={profile} sender={document.sender} />
        <div className="invoice-details-header">
          <h2 className="page-title">{label} #{document.invoiceNumber}
            <span className={`status-badge ${quoteView ? 'quote' : document.status}`}>{statusLabel(document)}</span>
          </h2>
          <div className="view-actions">
            {!quoteView && <button className="btn-primary" disabled={busy} onClick={handleTogglePaid}>
              {document.status === 'paid' ? 'Mark Unpaid' : 'Mark Paid'}
            </button>}
            <Link className="btn-secondary" to={`${basePath}/${id}/edit`}>Edit</Link>
            {quoteView && (document.convertedInvoiceId
              ? <Link className="btn-secondary" to={`/invoices/${document.convertedInvoiceId}`}>View invoice #{document.convertedInvoiceNumber}</Link>
              : <button className="btn-secondary" disabled={busy} onClick={handleConvert}>Convert to Invoice</button>)}
            {!quoteView && <button className="btn-secondary" disabled={busy} onClick={() => setRepeating(true)}>Repeat…</button>}
            <button className="btn-primary" onClick={handleExportPDF}>Export to PDF</button>
            <button className="btn-secondary danger" disabled={busy} onClick={handleDelete}>Delete</button>
          </div>
        </div>
        <div className="invoice-details-content">
          {document.quoteId && <p className="form-help">Created from <Link to={`/quotes/${document.quoteId}`}>quote #{document.quoteNumber}</Link>.</p>}
          {document.recurringId && <p className="form-help">Created by a <Link to="/recurring">repeating invoice</Link>.</p>}
          {(cleanText(document.date) || cleanText(document.dueDate)) && <div className="invoice-details-section">
            {cleanText(document.date) && <><strong>Date:</strong> {formatDate(document.date)}</>}
            {cleanText(document.date) && cleanText(document.dueDate) && <br />}
            {cleanText(document.dueDate) && <><strong>{quoteView ? 'Valid Until' : 'Due Date'}:</strong> {formatDate(document.dueDate)}</>}
          </div>}
          {!senderInLetterhead(profile) && <DetailBlock title="From" values={[document.sender?.businessName, document.sender?.name, document.sender?.address,
            document.sender?.phone, document.sender?.email, document.sender?.website, document.sender?.taxId]} />}
          <DetailBlock title="To" values={[document.recipient?.name, document.recipient?.address, document.recipient?.email]} />
          <DetailBlock title="Job Site" values={[document.jobSite]} />
          <div className="invoice-details-section">
            <strong>Line Items:</strong>
            <table className="invoice-table" style={{ marginTop: 8 }}>
              <thead>
                <tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Tax (%)</th><th>Total</th></tr>
              </thead>
              <tbody>
                {document.lineItems?.map((item, idx) => (
                  <React.Fragment key={idx}>
                    {locationGroupHeading(document.lineItems, idx) && <tr className="location-row">
                      <td colSpan={5}><strong>{locationGroupHeading(document.lineItems, idx)}</strong></td>
                    </tr>}
                    <tr>
                      <td data-label="Description" className="wrap-cell">{item.description}</td>
                      <td data-label="Qty">{item.quantity}</td>
                      <td data-label="Unit Price">{money(item.unitPrice)}</td>
                      <td data-label="Tax (%)">{item.tax || 0}</td>
                      <td data-label="Total">{money(lineTotal(item))}</td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="form-totals">
            {(document.totalTax > 0 || document.discountTotal > 0) && <div><span>Subtotal</span><span>{money(document.subtotal)}</span></div>}
            {document.discountTotal > 0 && <div><span>Discount{document.discount?.type === 'percent' ? ` (${document.discount.value}%)` : ''}</span><span>-{money(document.discountTotal)}</span></div>}
            {document.totalTax > 0 && <div><span>Tax</span><span>{money(document.totalTax)}</span></div>}
            <div className="form-totals-total"><span>Total</span><span>{money(document.total)}</span></div>
            {document.depositDue > 0 && <div><span>Deposit required</span><span>{money(document.depositDue)}</span></div>}
          </div>
          {!quoteView && <PaymentsPanel invoice={document} disabled={busy} onChange={setDocument} />}
          {!quoteView && <DetailBlock title="Payment instructions" values={[document.paymentInstructions]} />}
          <DetailBlock title="Notes" values={[document.notes]} />
        </div>
      </div>
      {repeating && <RecurringModal invoice={document} profile={profile} userId={currentUser.uid}
        onClose={() => setRepeating(false)}
        onCreated={() => { setRepeating(false); setNotice('This invoice will now repeat. Manage repeats on the Recurring page.'); }} />}
    </div>
  );
}
