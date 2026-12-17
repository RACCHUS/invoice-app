import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { settled } from '../utils/offline';

// One business profile per account, stored at profiles/{uid}.
export const EMPTY_PROFILE = {
  businessName: '',
  contactName: '',
  address: '',
  phone: '',
  email: '',
  website: '',
  taxId: '',
  currency: 'USD',
  paymentTerms: '',
  defaultTax: '',
  defaultNotes: '',
  paymentInstructions: '',
  letterhead: { style: 'none', image: '', showSenderDetails: true, footerImage: '' }
};

export const withProfileDefaults = data => ({
  ...EMPTY_PROFILE,
  ...data,
  letterhead: { ...EMPTY_PROFILE.letterhead, ...data?.letterhead }
});

// Sender details as stored on each invoice, so an invoice keeps the details it was sent with.
export const senderFromProfile = profile => ({
  businessName: profile.businessName || '',
  name: profile.contactName || '',
  address: profile.address || '',
  phone: profile.phone || '',
  email: profile.email || '',
  website: profile.website || '',
  taxId: profile.taxId || ''
});

export const profileService = {
  async getProfile(userId) {
    const snapshot = await getDoc(doc(db, 'profiles', userId));
    return snapshot.exists() ? withProfileDefaults(snapshot.data()) : withProfileDefaults({});
  },

  async saveProfile(userId, profile) {
    const data = { ...withProfileDefaults(profile), userId, updatedAt: serverTimestamp() };
    await settled(setDoc(doc(db, 'profiles', userId), data));
    return withProfileDefaults(data);
  }
};
