import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { useProfile } from '../contexts/profile';
import { recurringService } from '../services/recurringService';
import { FREQUENCIES, calculateTotals, formatMoney } from '../utils/invoiceData';
import { formatDate } from '../utils/formatters';
import { friendlyError } from '../utils/errors';

export default function Recurring() {
  const { currentUser } = useAuth();
  // Repeats created when the app opens update these schedules, so reload once that finishes.
  const { generated } = useProfile();
  const [state, setState] = useState({ uid: null, schedules: [], error: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    recurringService.getSchedules(currentUser.uid)
      .then(schedules => active && setState({ uid: currentUser.uid, schedules, error: '' }))
      .catch(error => active && setState({ uid: currentUser.uid, schedules: [], error: friendlyError('load your repeating invoices', error) }));
    return () => { active = false; };
  }, [currentUser.uid, reload, generated]);

  const run = async (id, action, failure) => {
    if (busyId) return;
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await action();
      setReload(count => count + 1);
    } catch (error) {
      setError(error.code ? friendlyError(failure, error) : `Couldn't ${failure}: ${error.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = schedule => {
    if (!window.confirm(`Stop repeating the invoice for ${schedule.template?.recipient?.name || 'this client'}? Invoices already created are kept.`)) return;
    run(schedule.id, () => recurringService.deleteSchedule(schedule.id), 'delete the repeat');
  };
  const handleGenerate = () => run('generate', async () => {
    const created = await recurringService.generateDue(currentUser.uid);
    setNotice(created.length ? `Created ${created.length} invoice${created.length === 1 ? '' : 's'}: ${created.map(item => `#${item.invoiceNumber}`).join(', ')}.`
      : 'No repeating invoices are due yet.');
  }, 'create the due invoices');

  if (state.uid !== currentUser.uid) return <div className="centered-screen"><div className="spinner"></div></div>;

  return (
    <div className="container wide">
      <div className="page-header">
        <h1 className="page-title">Repeating invoices</h1>
        <button type="button" className="btn-secondary" disabled={busyId !== null} onClick={handleGenerate}>Create due invoices now</button>
      </div>
      <p className="form-help">To repeat an invoice, open it and choose <strong>Repeat…</strong>. Due copies are created automatically when you open the app,
        each with the next invoice number. Nothing is sent to clients automatically.</p>
      {(state.error || error) && <p role="alert">{state.error || error}</p>}
      {notice && <p role="status" className="success-text">{notice}</p>}
      <div className="table-card">
        {state.schedules.length === 0 ? (
          <div className="table-empty">
            <p className="table-empty-text">No repeating invoices yet</p>
            <Link to="/invoices" className="primary-btn">Choose an invoice to repeat</Link>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="invoice-table">
              <thead><tr><th>Client</th><th>Amount</th><th>How often</th><th>Next invoice</th><th>Created</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {state.schedules.map(schedule => {
                  const template = schedule.template || {};
                  const { total } = calculateTotals(template.lineItems || [], template.discount);
                  const finished = schedule.endDate && schedule.nextDate > schedule.endDate;
                  return (
                    <tr key={schedule.id}>
                      <td data-label="Client">{template.recipient?.name || 'No client name'}</td>
                      <td data-label="Amount">{formatMoney(total, template.currency)}</td>
                      <td data-label="How often">{FREQUENCIES[schedule.frequency] || schedule.frequency}</td>
                      <td data-label="Next invoice">
                        {finished ? '—' : <input className="form-input compact" type="date" aria-label="Next invoice date" value={schedule.nextDate}
                          disabled={busyId !== null}
                          onChange={e => e.target.value && run(schedule.id, () => recurringService.updateSchedule(schedule.id, { nextDate: e.target.value }), 'change the date')} />}
                        {schedule.endDate && <div className="client-email">until {formatDate(schedule.endDate)}</div>}
                      </td>
                      <td data-label="Created">
                        {schedule.createdCount || 0}
                        {schedule.lastInvoiceId && <div className="client-email">last: <Link to={`/invoices/${schedule.lastInvoiceId}`}>#{schedule.lastInvoiceNumber}</Link></div>}
                      </td>
                      <td data-label="Status">
                        <span className={`status-badge ${schedule.active && !finished ? 'paid' : 'quote'}`}>{finished ? 'Finished' : schedule.active ? 'Active' : 'Paused'}</span>
                      </td>
                      <td data-label="Actions" className="text-right">
                        <div className="table-actions">
                          {!finished && <button type="button" className="action-btn edit" disabled={busyId !== null}
                            onClick={() => run(schedule.id, () => recurringService.updateSchedule(schedule.id, { active: !schedule.active }), 'update the repeat')}>
                            {schedule.active ? 'Pause' : 'Resume'}
                          </button>}
                          {schedule.sourceInvoiceId && <Link className="action-btn view" to={`/invoices/${schedule.sourceInvoiceId}`}>Original</Link>}
                          <button type="button" className="action-btn delete" disabled={busyId !== null} onClick={() => handleDelete(schedule)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
