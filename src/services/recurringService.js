import {
  addDoc, collection, deleteDoc, doc, getDocs, query, runTransaction, serverTimestamp, updateDoc, where
} from 'firebase/firestore';
import { db } from './firebase';
import { invoiceService } from './InvoiceServices';
import { addDays, addPeriod, calculateTotals, localDate, suggestNextNumber } from '../utils/invoiceData';
import { settled } from '../utils/offline';

const COLLECTION_NAME = 'recurring';
// Limits how many invoices one catch-up run can create, e.g. after months without opening the app.
const MAX_PER_RUN = 24;

// The parts of an invoice that are copied into each repeat.
export const templateFromInvoice = invoice => ({
  sender: invoice.sender || {},
  recipient: invoice.recipient || {},
  clientId: invoice.clientId || '',
  jobSite: invoice.jobSite || '',
  lineItems: (invoice.lineItems || []).map(({ description, quantity, unitPrice, tax, building = '', unit = '' }) =>
    ({ description, quantity: Number(quantity), unitPrice: Number(unitPrice), tax: Number(tax || 0), building, unit })),
  discount: invoice.discount || null,
  notes: invoice.notes || '',
  paymentInstructions: invoice.paymentInstructions || '',
  currency: invoice.currency || 'USD'
});

const dayOf = value => Number(String(value).split('-')[2]);

export const recurringService = {
  async getSchedules(userId) {
    const snapshot = await getDocs(query(collection(db, COLLECTION_NAME), where('userId', '==', userId)));
    const schedules = [];
    snapshot.forEach(docSnap => schedules.push({ id: docSnap.id, ...docSnap.data() }));
    return schedules.sort((a, b) => String(a.nextDate).localeCompare(String(b.nextDate)));
  },

  // termsDays: days from each invoice's date to its due date ('' for no due date).
  async createSchedule(userId, invoice, { frequency, startDate, endDate = '', termsDays = '' }) {
    if (!startDate) throw new Error('Choose the date of the first repeat.');
    const template = templateFromInvoice(invoice);
    const ref = await addDoc(collection(db, COLLECTION_NAME), {
      userId, template, frequency, nextDate: startDate, anchorDay: dayOf(startDate), endDate,
      termsDays: termsDays === '' ? '' : Number(termsDays), active: true, createdCount: 0,
      sourceInvoiceId: invoice.id || '', lastInvoiceId: '', lastInvoiceNumber: '',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    return ref.id;
  },

  async updateSchedule(id, changes) {
    const update = { ...changes, updatedAt: serverTimestamp() };
    if (changes.nextDate) update.anchorDay = dayOf(changes.nextDate);
    await settled(updateDoc(doc(db, COLLECTION_NAME, id), update));
  },

  async deleteSchedule(id) {
    if (!id) throw new Error('Missing schedule id to delete.');
    await settled(deleteDoc(doc(db, COLLECTION_NAME, id)));
  },

  // Creates every invoice whose date has arrived and moves each schedule to its next date. Each
  // invoice is created in a transaction with the schedule update, so two open tabs cannot both
  // create the same repeat. Returns the invoices created.
  async generateDue(userId, today = localDate()) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
    const isDue = (schedule, date) => schedule.active && date && date <= today && (!schedule.endDate || date <= schedule.endDate);
    const due = (await this.getSchedules(userId)).filter(schedule => isDue(schedule, schedule.nextDate));
    if (!due.length) return [];
    let invoices = await invoiceService.getInvoices(userId);
    const created = [];
    for (const schedule of due) {
      const scheduleRef = doc(db, COLLECTION_NAME, schedule.id);
      let date = schedule.nextDate;
      while (isDue(schedule, date) && created.length < MAX_PER_RUN) {
        const occurrence = date;
        const following = addPeriod(occurrence, schedule.frequency, schedule.anchorDay);
        const invoiceNumber = suggestNextNumber(invoices);
        const invoiceRef = doc(collection(db, 'invoices'));
        const made = await runTransaction(db, async transaction => {
          const current = await transaction.get(scheduleRef);
          if (!current.exists() || !current.data().active || current.data().nextDate !== occurrence) return false;
          const template = current.data().template;
          transaction.set(invoiceRef, {
            ...template, userId, type: 'invoice', status: 'pending', invoiceNumber,
            date: occurrence, dueDate: addDays(occurrence, current.data().termsDays), payments: [],
            recurringId: schedule.id,
            ...calculateTotals(template.lineItems, template.discount),
            createdAt: serverTimestamp(), updatedAt: serverTimestamp()
          });
          const finished = current.data().endDate && following > current.data().endDate;
          transaction.update(scheduleRef, {
            nextDate: following, createdCount: (current.data().createdCount || 0) + 1,
            lastInvoiceId: invoiceRef.id, lastInvoiceNumber: invoiceNumber,
            ...(finished ? { active: false } : {}), updatedAt: serverTimestamp()
          });
          return true;
        });
        if (!made) break;
        created.push({ id: invoiceRef.id, invoiceNumber, scheduleId: schedule.id, date: occurrence });
        invoices = [{ invoiceNumber, type: 'invoice' }, ...invoices];
        date = following;
      }
    }
    return created;
  }
};
