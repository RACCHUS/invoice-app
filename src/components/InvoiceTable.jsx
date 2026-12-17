import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useProfile } from '../contexts/profile';
import { generateInvoicePDF, pdfFileName } from '../utils/pdfGenerator';
import { invoiceService } from '../services/InvoiceServices';
import { formatDate } from '../utils/formatters';
import { formatMoney, isQuote, statusLabel } from '../utils/invoiceData';
import { friendlyError } from '../utils/errors';

export default function InvoiceTable({ invoices, onDelete, onChange, deletingId = null, documentType = 'invoice' }) {
  const { profile } = useProfile();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const quotes = documentType === 'quote';
  const basePath = quotes ? '/quotes' : '/invoices';

  const run = async (invoice, action, failure) => {
    if (busyId) return;
    setBusyId(invoice.id);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(error.code ? friendlyError(failure, error) : `Couldn't ${failure}: ${error.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePayment = invoice => {
    if (invoice.status === 'paid' && invoice.payments?.length
      && !window.confirm(`Mark #${invoice.invoiceNumber} unpaid? This removes its recorded payments.`)) return;
    run(invoice, async () => {
      const updated = invoice.status === 'paid' ? await invoiceService.markUnpaid(invoice) : await invoiceService.markPaid(invoice);
      onChange?.(updated);
    }, 'update the payment status');
  };

  const handleExportPDF = invoice => {
    try {
      generateInvoicePDF(invoice, profile).save(pdfFileName(invoice));
    } catch (error) {
      console.error('Error generating PDF:', error);
      setError(`Couldn't create the PDF: ${error.message}`);
    }
  };

  const handleConvertToInvoice = invoice => {
    if (!window.confirm('Create an invoice from this quote? The quote is kept and linked to the new invoice.')) return;
    run(invoice, async () => {
      const created = await invoiceService.convertToInvoice(invoice, { paymentTerms: profile.paymentTerms, paymentInstructions: profile.paymentInstructions });
      navigate(`/invoices/${created.id}`);
    }, 'convert the quote');
  };

  if (invoices.length === 0) {
    return (
      <div className="table-empty">
        <svg className="table-empty-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <p className="table-empty-text">No {quotes ? 'quotes' : 'invoices'} found</p>
        <Link to={`${basePath}/new`} className="primary-btn">Create {quotes ? 'Quote' : 'Invoice'}</Link>
      </div>
    );
  }

  return (
    <div className="table-responsive">
      {error && <p role="alert">{error}</p>}
      <table className="invoice-table">
        <thead>
          <tr>
            <th>{quotes ? 'Quote' : 'Invoice'} #</th>
            <th>Client</th>
            <th>{quotes ? 'Amount' : 'Total / Balance'}</th>
            <th>Status</th>
            <th>Date</th>
            <th>{quotes ? 'Valid Until' : 'Due Date'}</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => {
            const money = amount => formatMoney(amount, invoice.currency || profile.currency);
            return (
              <tr key={invoice.id}>
                <td data-label="Number"><Link to={`${basePath}/${invoice.id}`}>#{invoice.invoiceNumber || invoice.id.slice(-6)}</Link></td>
                <td data-label="Client">
                  <div className="client-details">
                    <div className="client-name">{invoice.recipient?.name || invoice.clientName || 'Unknown Client'}</div>
                    <div className="client-email">{invoice.recipient?.email || invoice.clientEmail}</div>
                  </div>
                </td>
                <td data-label="Amount">
                  {money(invoice.total || 0)}
                  {!quotes && invoice.status !== 'paid' && invoice.amountPaid > 0 && <div className="client-email">{money(invoice.balanceDue)} due</div>}
                </td>
                <td data-label="Status">
                  <span className={`status-badge ${isQuote(invoice) ? (invoice.convertedInvoiceId ? 'converted' : 'quote') : invoice.status}`}>{statusLabel(invoice)}</span>
                </td>
                <td data-label="Date">{formatDate(invoice.date || invoice.createdAt)}</td>
                <td data-label={quotes ? 'Valid Until' : 'Due Date'}>{formatDate(invoice.dueDate)}</td>
                <td data-label="Actions" className="text-right">
                  <div className="table-actions">
                    {!quotes && (
                      <button className="action-btn edit" disabled={busyId !== null} onClick={() => handlePayment(invoice)}>
                        {busyId === invoice.id ? 'Saving...' : invoice.status === 'paid' ? 'Mark Unpaid' : 'Mark Paid'}
                      </button>
                    )}
                    <button onClick={() => handleExportPDF(invoice)} className="action-btn export" title="Export to PDF">Export</button>
                    {quotes && !invoice.convertedInvoiceId && (
                      <button onClick={() => handleConvertToInvoice(invoice)} disabled={busyId !== null} className="action-btn convert" title="Convert to Invoice">
                        {busyId === invoice.id ? 'Converting...' : 'Convert'}
                      </button>
                    )}
                    <Link to={`${basePath}/${invoice.id}`} className="action-btn view">View</Link>
                    <Link to={`${basePath}/${invoice.id}/edit`} className="action-btn edit">Edit</Link>
                    <button
                      onClick={() => onDelete(invoice)}
                      disabled={deletingId === invoice.id}
                      className="action-btn delete"
                      title={deletingId === invoice.id ? 'Deleting...' : 'Delete'}
                    >
                      <span className="sr-only">Delete</span>
                      <span className="delete-icon" aria-hidden="true">
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M6 8V14M10 8V14M14 8V14M3 5H17M5 5V4C5 2.89543 5.89543 2 7 2H13C14.1046 2 15 2.89543 15 4V5M8 10V14M12 10V14" stroke="#b91c1c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </span>
                      <span className="delete-text">Delete</span>
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
