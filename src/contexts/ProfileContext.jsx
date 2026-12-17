import React, { useCallback, useEffect, useState } from 'react';
import { ProfileContext } from './profile';
import { useAuth } from './auth';
import { profileService, withProfileDefaults } from '../services/profileService';
import { recurringService } from '../services/recurringService';

// Loads the signed-in user's business profile once, and creates any recurring invoices that are due.
export function ProfileProvider({ children }) {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const [state, setState] = useState({ uid: null, profile: withProfileDefaults({}), error: '' });
  const [generated, setGenerated] = useState([]);
  const [generationError, setGenerationError] = useState('');

  useEffect(() => {
    if (!uid) return;
    let active = true;
    profileService.getProfile(uid)
      .then(profile => active && setState({ uid, profile, error: '' }))
      .catch(error => {
        console.error('Error loading business profile:', error);
        if (active) setState({ uid, profile: withProfileDefaults({}), error: error.message });
      });
    recurringService.generateDue(uid)
      .then(created => active && created.length && setGenerated(created))
      .catch(error => {
        console.error('Error creating recurring invoices:', error);
        if (active) setGenerationError(error.message);
      });
    return () => { active = false; };
  }, [uid]);

  const saveProfile = useCallback(async profile => {
    const saved = await profileService.saveProfile(uid, profile);
    setState({ uid, profile: saved, error: '' });
    return saved;
  }, [uid]);

  const value = {
    profile: state.profile,
    loading: Boolean(uid) && state.uid !== uid,
    error: state.error,
    saveProfile,
    generated,
    generationError,
    dismissGenerated: () => { setGenerated([]); setGenerationError(''); }
  };
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
