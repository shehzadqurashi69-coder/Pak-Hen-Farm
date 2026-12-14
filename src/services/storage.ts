/**
 * Pak Hen Farm - Client Session & Preference State
 * All application business and financial data (wallet balances, active hens, orders,
 * withdrawals, distributions, stats) is 100% managed live by Firebase Cloud Database (Firestore).
 *
 * CRITICAL: NEVER store live wallet balances, active hens, or packages in localStorage.
 * Only non-financial session identity metadata is persisted locally so users stay signed in
 * while their authoritative wallet balance always loads fresh from Firestore.
 */

import { UserAccount } from '../types/farm';
import {
  sanitizeUserForLocalSession,
  hydrateSessionUserFromStorage,
  hasLegacyFinancialFieldsInSession,
} from '../utils/liveBalance';

const SESSION_KEY = 'pakhenfarm_active_session_user';
const LANG_KEY = 'pakhenfarm_app_language';

export function getCurrentUser(): UserAccount | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const hydrated = hydrateSessionUserFromStorage(parsed);
    if (!hydrated) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    // Proactively scrub any legacy cached walletBalance/packages from existing users' browsers
    if (hasLegacyFinancialFieldsInSession(parsed)) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(sanitizeUserForLocalSession(hydrated)));
    }
    return hydrated;
  } catch {
    return null;
  }
}

export function setCurrentUser(user: UserAccount | null): void {
  try {
    if (user) {
      const sanitized = sanitizeUserForLocalSession(user);
      localStorage.setItem(SESSION_KEY, JSON.stringify(sanitized));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch (e) {
    console.error('Error saving session:', e);
  }
}

export function getLanguagePreference(): 'en' | 'ur' {
  try {
    const lang = localStorage.getItem(LANG_KEY);
    return lang === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

export function setLanguagePreference(lang: 'en' | 'ur'): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch (e) {
    console.error('Error saving language:', e);
  }
}
