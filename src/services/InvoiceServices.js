import {
  collection,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  getDoc,
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import { db } from './firebase';
import { clientService } from './clientService';
import { itemService } from './itemService';
import {
  addDays, calculateTotals, isQuote, localDate, normalizeInvoice, roundMoney, storedStatus, suggestNextNumber, withoutDerived
} from '../utils/invoiceData';
import { getClientDetails, mergeClientDetails } from '../utils/clientDetails';
import { settled } from '../utils/offline';

const COLLECTION_NAME = 'invoices';

const duplicateNumberError = (number, quote) => Object.assign(
  new Error(`${quote ? 'Quote' : 'Invoice'} number ${number} is already used. Choose a different number.`),
  { code: 'duplicate-number' }
);

// The quote's ref when it still exists and still points at this invoice; otherwise null.
async function linkedQuote(quoteId, invoiceId) {
  const quoteRef = doc(db, COLLECTION_NAME, quoteId);
  try {
    const snapshot = await getDoc(quoteRef);
    return snapshot.exists() && snapshot.data().convertedInvoiceId === invoiceId ? quoteRef : null;
  } catch {
    return null; // Offline with the quote not cached: delete the invoice anyway.
  }
}

export const invoiceService = {
  async getInvoices(userId) {
    try {
      const q = query(collection(db, COLLECTION_NAME), where('userId', '==', userId));
      const querySnapshot = await getDocs(q);
      const invoices = [];
      querySnapshot.forEach((doc) => {
        invoices.push(normalizeInvoice({ id: doc.id, ...doc.data() }));
      });
      return invoices.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    } catch (error) {
      console.error('Error fetching invoices:', error);
      throw error;
    }
  },

  async getInvoiceById(invoiceId) {
    try {
      const docSnap = await getDoc(doc(db, COLLECTION_NAME, invoiceId));
      return docSnap.exists() ? normalizeInvoice({ id: docSnap.id, ...docSnap.data() }) : null;
    } catch (error) {
      console.error('Error fetching invoice by ID:', error);
      throw error;
    }
  },

  // Invoice numbers and quote numbers are separate sequences; each must be unique for the user.
  async assertNumberAvailable(userId, invoiceNumber, quote, excludeId) {
    const number = String(invoiceNumber || '').trim();
    if (!number) throw new Error(`${quote ? 'Quote' : 'Invoice'} number is required.`);
    const snapshot = await getDocs(query(collection(db, COLLECTION_NAME),
      where('userId', '==', userId), where('invoiceNumber', '==', number)));
    const taken = snapshot.docs.some(docSnap => docSnap.id !== excludeId && isQuote(docSnap.data()) === quote);
    if (taken) throw duplicateNumberError(number, quote);
  },

  // Low-level update used for simple field changes; totals are recalculated when line items change.
  async updateInvoice(invoiceId, updateData) {
    try {
      await settled(updateDoc(doc(db, COLLECTION_NAME, invoiceId), {
        ...withoutDerived(updateData),
        ...(updateData.lineItems ? calculateTotals(updateData.lineItems, updateData.discount) : {}),
        updatedAt: serverTimestamp()
      }));
    } catch (error) {
      console.error('Error updating invoice:', error);
      throw error;
    }
  },

  async saveWithDetails(invoiceData, { id, saveClient = true, saveItems = true } = {}) {
    try {
      const quote = isQuote(invoiceData);
      const invoiceNumber = String(invoiceData.invoiceNumber || '').trim();
      await this.assertNumberAvailable(invoiceData.userId, invoiceNumber, quote, id);
      const batch = writeBatch(db);
      const invoiceRef = id ? doc(db, COLLECTION_NAME, id) : doc(collection(db, COLLECTION_NAME));
      const data = {
        ...withoutDerived(invoiceData),
        invoiceNumber,
        ...calculateTotals(invoiceData.lineItems, invoiceData.discount),
        status: storedStatus(invoiceData),
        updatedAt: serverTimestamp()
      };
      delete data.id;
      if (!id) data.createdAt = serverTimestamp();
      if (saveClient && invoiceData.recipient?.name?.trim()) {
        const clients = await clientService.getClients(invoiceData.userId);
        const recipient = invoiceData.recipient;
        const existing = clients.find(client => client.id === invoiceData.clientId)
          || clients.find(client => client.name.trim().toLowerCase() === recipient.name.trim().toLowerCase()
            && (!recipient.email || getClientDetails(client, 'emails').some(detail =>
              detail.value.toLowerCase() === recipient.email.trim().toLowerCase())));
        const clientRef = existing ? doc(db, 'clients', existing.id) : doc(collection(db, 'clients'));
        data.clientId = clientRef.id;
        const details = mergeClientDetails(existing || {}, recipient, invoiceData.jobSite || '');
        batch.set(clientRef, {
          ...details, userId: invoiceData.userId, updatedAt: serverTimestamp(),
          ...(!existing ? { createdAt: serverTimestamp() } : {})
        }, { merge: true });
      }
      if (saveItems) {
        const items = await itemService.getItems(invoiceData.userId);
        for (const item of invoiceData.lineItems) {
          if (!item.description.trim()) continue;
          const exists = items.some(saved => saved.description === item.description
            && Number(saved.unitPrice) === item.unitPrice && Number(saved.tax || 0) === item.tax);
          if (!exists) {
            const saved = { description: item.description, unitPrice: item.unitPrice, tax: item.tax };
            batch.set(doc(collection(db, 'items')), {
              ...saved, userId: invoiceData.userId,
              createdAt: serverTimestamp(), updatedAt: serverTimestamp()
            });
            items.push(saved);
          }
        }
      }
      if (id) batch.update(invoiceRef, data);
      else batch.set(invoiceRef, data);
      await settled(batch.commit());
      return invoiceRef.id;
    } catch (error) {
      if (error.code !== 'duplicate-number') console.error('Error saving invoice and reusable details:', error);
      throw error;
    }
  },

  async setPayments(invoice, payments) {
    // Status follows the payments: paid once they cover the total, otherwise pending.
    const status = storedStatus({ ...invoice, payments, status: 'pending' });
    await settled(updateDoc(doc(db, COLLECTION_NAME, invoice.id), { payments, status, updatedAt: serverTimestamp() }));
    return normalizeInvoice({ ...invoice, payments, status });
  },

  // A payment is { amount, date, method, note }. Returns the updated invoice.
  async recordPayment(invoice, payment) {
    const amount = roundMoney(payment.amount);
    if (!(amount > 0)) throw new Error('Enter a payment amount greater than zero.');
    // Legacy invoices marked paid without a recorded payment have no payments to add to.
    const base = invoice.payments?.length || invoice.status !== 'paid' ? invoice.payments || [] : [];
    return this.setPayments(invoice, [...base, {
      id: crypto.randomUUID(), amount, date: payment.date || localDate(),
      method: (payment.method || '').trim(), note: (payment.note || '').trim()
    }]);
  },

  async removePayment(invoice, paymentId) {
    return this.setPayments(invoice, (invoice.payments || []).filter(payment => payment.id !== paymentId));
  },

  // Records a payment for whatever is still owed.
  async markPaid(invoice) {
    const current = normalizeInvoice(invoice);
    if (current.balanceDue <= 0) return current;
    return this.recordPayment(current, { amount: current.balanceDue, date: localDate(), note: 'Marked paid' });
  },

  async markUnpaid(invoice) {
    return this.setPayments({ ...invoice, status: 'pending' }, []);
  },

  // Creates a new invoice from the quote (the quote is kept and linked to it). The invoice is dated
  // today and its due date comes from the payment terms, not from the quote's "valid until" date.
  async convertToInvoice(quote, { paymentTerms = '', paymentInstructions = '' } = {}) {
    if (quote.convertedInvoiceId) throw new Error(`This quote was already converted to invoice ${quote.convertedInvoiceNumber || ''}.`.replace(' .', '.'));
    const invoices = await this.getInvoices(quote.userId);
    const invoiceNumber = suggestNextNumber(invoices);
    await this.assertNumberAvailable(quote.userId, invoiceNumber, false);
    const today = localDate();
    const source = withoutDerived(quote);
    ['id', 'createdAt', 'updatedAt', 'convertedInvoiceId', 'convertedInvoiceNumber', 'convertedAt'].forEach(field => delete source[field]);
    const invoiceRef = doc(collection(db, COLLECTION_NAME));
    const batch = writeBatch(db);
    batch.set(invoiceRef, {
      ...source,
      type: 'invoice', status: 'pending', invoiceNumber, date: today, dueDate: addDays(today, paymentTerms),
      paymentInstructions: quote.paymentInstructions || paymentInstructions,
      payments: [], quoteId: quote.id, quoteNumber: quote.invoiceNumber,
      ...calculateTotals(quote.lineItems, quote.discount),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    batch.update(doc(db, COLLECTION_NAME, quote.id), {
      convertedInvoiceId: invoiceRef.id, convertedInvoiceNumber: invoiceNumber,
      convertedAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    await settled(batch.commit());
    return { id: invoiceRef.id, invoiceNumber };
  },

  // Pass the invoice's quoteId so the quote it came from stops linking to it and can be converted again.
  async deleteInvoice(invoiceId, { quoteId } = {}) {
    if (!invoiceId) throw new Error('Missing invoice id to delete.');
    const invoiceRef = doc(db, COLLECTION_NAME, invoiceId);
    try {
      const quoteRef = quoteId && await linkedQuote(quoteId, invoiceId);
      if (!quoteRef) {
        await settled(deleteDoc(invoiceRef));
        return;
      }
      const batch = writeBatch(db);
      batch.delete(invoiceRef);
      batch.update(quoteRef, { convertedInvoiceId: null, convertedInvoiceNumber: null, convertedAt: null, updatedAt: serverTimestamp() });
      await settled(batch.commit());
    } catch (error) {
      console.error('Error deleting invoice:', error);
      throw error;
    }
  }
};
