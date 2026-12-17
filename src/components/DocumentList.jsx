import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { invoiceService } from '../services/InvoiceServices';
import InvoiceTable from './InvoiceTable';
import { isQuote } from '../utils/invoiceData';
import { friendlyError } from '../utils/errors';

const INVOICE_FILTERS = [
  ['all', 'All'], ['pending', 'Unpaid'], ['partial', 'Partly paid'], ['overdue', 'Overdue'], ['paid', 'Paid']
];
const QUOTE_FILTERS = [['all', 'All'], ['open', 'Open'], ['converted', 'Converted']];

const clientOf = document => document.recipient?.name || document.clientName || '';

// Searchable, filterable list of invoices or quotes.
export default function DocumentList({ type = 'invoice' }) {
  const { currentUser } = useAuth();
  const quotes = type === 'quote';
  const [state, setState] = useState({ key: null, documents: [], error: '' });
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [clientFilter, setClientFilter] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [deletingId, setDeletingId] = useState(null);
  const key = `${currentUser.uid}-${type}`;
  const loading = state.key !== key;
  const documents = loading ? [] : state.documents;

  useEffect(() => {
    let active = true;
    invoiceService.getInvoices(currentUser.uid)
      .then(all => active && setState({ key, documents: all.filter(document => isQuote(document) === quotes), error: '' }))
      .catch(error => {
        console.error(`Error loading ${type}s:`, error);
        if (active) setState({ key, documents: [], error: friendlyError(`load your ${type}s`, error) });
      });
    return () => { active = false; };
  }, [currentUser.uid, key, quotes, type]);

  const setDocuments = update => setState(prev => ({ ...prev, documents: update(prev.documents) }));

  const handleDelete = async document => {
    const label = `${quotes ? 'quote' : 'invoice'} #${document.invoiceNumber}`;
    const paidNote = !quotes && document.amountPaid > 0 ? ' Its payment records will be deleted too.' : '';
    if (deletingId || !window.confirm(`Delete ${label}?${paidNote} This can't be undone.`)) return;
    setDeletingId(document.id);
    setError('');
    try {
      await invoiceService.deleteInvoice(document.id, { quoteId: document.quoteId });
      setDocuments(prev => prev.filter(item => item.id !== document.id));
    } catch (error) {
      setError(friendlyError(`delete the ${quotes ? 'quote' : 'invoice'}`, error));
    } finally {
      setDeletingId(null);
    }
  };

  const matchesFilter = document => {
    if (filter === 'all') return true;
    if (quotes) return filter === 'converted' ? Boolean(document.convertedInvoiceId) : !document.convertedInvoiceId;
    return document.status === filter;
  };
  const clientNames = [...new Set(documents.map(clientOf).filter(Boolean))].sort();
  const text = search.trim().toLowerCase();
  const visible = documents.filter(document => {
    if (!matchesFilter(document)) return false;
    if (clientFilter && clientOf(document) !== clientFilter) return false;
    if (dateRange.from && String(document.date) < dateRange.from) return false;
    if (dateRange.to && String(document.date) > dateRange.to) return false;
    if (text) {
      const fields = [document.invoiceNumber, clientOf(document), document.recipient?.email, document.clientEmail, document.jobSite];
      if (!fields.some(field => field && String(field).toLowerCase().includes(text))) return false;
    }
    return true;
  }).sort((a, b) => {
    const value = document => sortBy === 'client' ? clientOf(document).toLowerCase()
      : sortBy === 'amount' ? document.total || 0
      : String(document.date || '');
    const [x, y] = [value(a), value(b)];
    if (x < y) return sortDir === 'asc' ? -1 : 1;
    if (x > y) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });

  if (loading) return (
    <div className="centered-screen">
      <div className="loading-container">
        <div className="spinner"></div>
        <p className="loading-text">Loading {type}s...</p>
      </div>
    </div>
  );

  const filters = quotes ? QUOTE_FILTERS : INVOICE_FILTERS;
  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{quotes ? 'Quotes' : 'Invoices'}</h1>
        <Link to={quotes ? '/quotes/new' : '/invoices/new'} className="primary-btn">Create {quotes ? 'Quote' : 'Invoice'}</Link>
      </div>
      {(state.error || error) && <p role="alert">{state.error || error}</p>}
      <div className="filter-card">
        <div className="filter-row">
          <input className="form-input" type="search" aria-label="Search" placeholder="Search number, client, email, job site..."
            value={search} onChange={e => setSearch(e.target.value)} />
          <select className="form-input" aria-label="Client" value={clientFilter} onChange={e => setClientFilter(e.target.value)}>
            <option value="">All clients</option>
            {clientNames.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <input className="form-input" type="date" aria-label="From date" value={dateRange.from}
            onChange={e => setDateRange(range => ({ ...range, from: e.target.value }))} />
          <input className="form-input" type="date" aria-label="To date" value={dateRange.to}
            onChange={e => setDateRange(range => ({ ...range, to: e.target.value }))} />
          <select className="form-input" aria-label="Sort by" value={sortBy} onChange={e => setSortBy(e.target.value)}>
            <option value="date">Sort by date</option>
            <option value="client">Sort by client</option>
            <option value="amount">Sort by amount</option>
          </select>
          <button type="button" className="btn-secondary" aria-label={sortDir === 'asc' ? 'Ascending' : 'Descending'}
            onClick={() => setSortDir(dir => dir === 'asc' ? 'desc' : 'asc')}>
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>
        </div>
        <div className="filter-btn-group">
          {filters.map(([value, label]) => {
            const count = value === 'all' ? documents.length
              : documents.filter(document => quotes ? (value === 'converted') === Boolean(document.convertedInvoiceId) : document.status === value).length;
            return (
              <button key={value} type="button" onClick={() => setFilter(value)}
                className={`filter-btn${filter === value ? ` active ${value}` : ''}`}>
                {label} ({count})
              </button>
            );
          })}
        </div>
      </div>
      <div className="table-card">
        <InvoiceTable
          documentType={type}
          invoices={visible}
          onDelete={handleDelete}
          onChange={updated => setDocuments(prev => prev.map(item => item.id === updated.id ? updated : item))}
          deletingId={deletingId}
        />
      </div>
    </div>
  );
}
