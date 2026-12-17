import React, { useEffect, useState } from 'react';
import { useProfile } from '../contexts/profile';
import { senderFromProfile, withProfileDefaults } from '../services/profileService';
import { compressImage } from '../utils/image';
import { generateInvoicePDF } from '../utils/pdfGenerator';
import { CURRENCIES, PAYMENT_TERMS, addDays, localDate } from '../utils/invoiceData';
import { friendlyError } from '../utils/errors';

const sampleInvoice = profile => ({
  type: 'invoice', status: 'pending', invoiceNumber: 'INV-0001', currency: profile.currency,
  date: localDate(), dueDate: addDays(localDate(), profile.paymentTerms === '' ? 30 : profile.paymentTerms),
  sender: senderFromProfile(profile),
  recipient: { name: 'Sample Client Ltd.', address: '123 Client Street\nSpringfield', email: 'accounts@client.example' },
  jobSite: '500 Site Road',
  lineItems: [
    { description: 'Labour', quantity: 8, unitPrice: 65, tax: Number(profile.defaultTax || 0) },
    { description: 'Materials', quantity: 1, unitPrice: 240, tax: Number(profile.defaultTax || 0) }
  ],
  paymentInstructions: profile.paymentInstructions,
  notes: profile.defaultNotes
});

function ImageField({ label, help, value, onChange, maxWidth }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const handleFile = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const { dataUrl } = await compressImage(file, { maxWidth });
      onChange(dataUrl);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="letterhead-field">
      <span className="form-label">{label}</span>
      {help && <p className="form-help">{help}</p>}
      {value && <img className="letterhead-thumb" src={value} alt={`${label} preview`} />}
      <div className="letterhead-actions">
        <label className="btn-secondary file-button">
          {busy ? 'Processing...' : value ? 'Replace image' : 'Upload image'}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFile} disabled={busy} hidden />
        </label>
        {value && <button type="button" className="btn-secondary" onClick={() => onChange('')}>Remove</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function Settings() {
  const { profile, loading, saveProfile, error: loadError } = useProfile();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const current = form || (loading ? null : withProfileDefaults(profile));

  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  if (!current) return <div className="centered-screen"><div className="spinner"></div></div>;

  const update = changes => { setForm({ ...current, ...changes }); setMessage(''); };
  const updateLetterhead = changes => update({ letterhead: { ...current.letterhead, ...changes } });
  const handleChange = e => update({ [e.target.name]: e.target.value });

  const handlePreview = () => {
    setError('');
    try {
      const pdf = generateInvoicePDF(sampleInvoice(current), current);
      setPreviewUrl(URL.createObjectURL(pdf.output('blob')));
    } catch (error) {
      console.error('Error building preview:', error);
      setError(`Couldn't build the preview: ${error.message}`);
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await saveProfile(current);
      setForm(null);
      setMessage('Business profile saved. New invoices and quotes will use it.');
    } catch (error) {
      setError(friendlyError('save your business profile', error));
    } finally {
      setSaving(false);
    }
  };

  const { letterhead } = current;
  return (
    <div className="container">
      <h1 className="page-title">Business Profile</h1>
      <p className="form-help">These details fill in new invoices and quotes, and your letterhead is printed on every PDF.</p>
      {loadError && <p role="alert">Your saved profile couldn't be loaded ({loadError}). Saving will overwrite it.</p>}
      <form className="form-card" onSubmit={handleSubmit}>
        <fieldset className="document-fields" disabled={saving}>
          <h3 className="form-section-title">Business details</h3>
          <div className="form-grid">
            <label className="form-label">Business name
              <input className="form-input" name="businessName" value={current.businessName} onChange={handleChange} />
            </label>
            <label className="form-label">Your name
              <input className="form-input" name="contactName" value={current.contactName} onChange={handleChange} />
            </label>
            <label className="form-label form-grid-full">Address
              <textarea className="form-input" name="address" rows={2} value={current.address} onChange={handleChange} />
            </label>
            <label className="form-label">Phone
              <input className="form-input" name="phone" type="tel" value={current.phone} onChange={handleChange} />
            </label>
            <label className="form-label">Email
              <input className="form-input" name="email" type="email" value={current.email} onChange={handleChange} />
            </label>
            <label className="form-label">Website
              <input className="form-input" name="website" value={current.website} onChange={handleChange} />
            </label>
            <label className="form-label">Tax / registration number
              <input className="form-input" name="taxId" placeholder="e.g. GST/HST 123456789" value={current.taxId} onChange={handleChange} />
            </label>
          </div>

          <h3 className="form-section-title">Letterhead</h3>
          <div className="letterhead-styles" role="radiogroup" aria-label="Letterhead style">
            {[
              ['none', 'No letterhead', 'Plain layout with your details in the From section.'],
              ['logo', 'Logo', 'Your logo top-left with your business details beside it.'],
              ['banner', 'Full letterhead', 'Your own letterhead design printed across the top of the page.']
            ].map(([value, title, description]) => (
              <label key={value} className={`letterhead-style${letterhead.style === value ? ' active' : ''}`}>
                <input type="radio" name="letterheadStyle" value={value} checked={letterhead.style === value}
                  onChange={() => updateLetterhead({ style: value })} />
                <strong>{title}</strong>
                <span>{description}</span>
              </label>
            ))}
          </div>
          {letterhead.style !== 'none' && <>
            <ImageField
              label={letterhead.style === 'logo' ? 'Logo' : 'Letterhead image'}
              help={letterhead.style === 'logo'
                ? 'PNG with a transparent background works best.'
                : 'A wide image of your letterhead (for example exported from Word or Canva). It is printed edge to edge at the top of the first page.'}
              value={letterhead.image}
              maxWidth={letterhead.style === 'logo' ? 600 : 1800}
              onChange={image => updateLetterhead({ image })}
            />
            {letterhead.style === 'banner' && <label className="checkbox-row">
              <input type="checkbox" checked={letterhead.showSenderDetails !== false}
                onChange={e => updateLetterhead({ showSenderDetails: e.target.checked })} />
              Also print my business details in a From section (untick if your letterhead already shows them)
            </label>}
          </>}
          <ImageField
            label="Footer image (optional)"
            help="Printed along the bottom of every page, e.g. the footer strip of your letterhead."
            value={letterhead.footerImage}
            maxWidth={1800}
            onChange={footerImage => updateLetterhead({ footerImage })}
          />

          <h3 className="form-section-title">Invoice defaults</h3>
          <div className="form-grid">
            <label className="form-label">Currency
              <select className="form-input" name="currency" value={current.currency} onChange={handleChange}>
                {CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
            <label className="form-label">Payment terms
              <select className="form-input" name="paymentTerms" value={String(current.paymentTerms)} onChange={handleChange}>
                {PAYMENT_TERMS.map(term => <option key={term.value} value={term.value}>{term.label}</option>)}
              </select>
            </label>
            <label className="form-label">Default tax (%)
              <input className="form-input" name="defaultTax" type="number" step="0.01" min="0" value={current.defaultTax} onChange={handleChange} />
            </label>
            <label className="form-label form-grid-full">Payment instructions
              <textarea className="form-input" name="paymentInstructions" rows={3} value={current.paymentInstructions} onChange={handleChange}
                placeholder="How clients should pay you, e.g. bank transfer details, e-transfer email, cheques payable to..." />
              <span className="form-help">Printed on unpaid invoices.</span>
            </label>
            <label className="form-label form-grid-full">Default notes
              <textarea className="form-input" name="defaultNotes" rows={2} value={current.defaultNotes} onChange={handleChange}
                placeholder="e.g. Thank you for your business!" />
            </label>
          </div>

          {error && <p role="alert">{error}</p>}
          {message && <p role="status" className="success-text">{message}</p>}
          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={handlePreview}>Preview sample PDF</button>
            <button type="submit" className="btn-primary">{saving ? 'Saving...' : 'Save profile'}</button>
          </div>
        </fieldset>
      </form>
      {previewUrl && <div className="card pdf-preview">
        <div className="pdf-preview-header">
          <strong>Sample invoice preview</strong>
          <a href={previewUrl} target="_blank" rel="noreferrer">Open in a new tab</a>
        </div>
        <iframe title="Sample invoice PDF" src={previewUrl} />
      </div>}
    </div>
  );
}
