/**
 * Pak Hen Farm - Live Authoritative Wallet Balance & Session Sanitization
 *
 * Pure, deterministic helpers (zero React dependency, 100% unit-testable via node:test):
 * - Strips live financial fields (walletBalance, activeHens, packages, capital adjustments)
 *   before writing session identity to localStorage so stale balances (e.g. Rs. 575 instead
 *   of Rs. 3,219) can NEVER be persisted or shown on slow/unstable networks.
 * - Sanitizes legacy localStorage session records from earlier app versions on read.
 * - Provides authoritative display & sync-state transitions across all user views.
 */

import { UserAccount } from '../types/farm';

export type WalletSyncStatus = 'syncing' | 'synced' | 'error';

export interface LocalSessionUserStub {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserAccount['role'];
  referralCode: string;
  createdAt: string;
  status?: UserAccount['status'];
  referredBy?: string;
  easypaisaTitle?: string;
  easypaisaNumber?: string;
  paymentGateway?: string;
  paymentAccountTitle?: string;
  paymentAccountNumber?: string;
  paymentBankName?: string;
  lockedPayoutAccountNumber?: string;
  lockedPayoutAccountKey?: string;
  lockedPayoutAccountTitle?: string;
  lockedPayoutGateway?: string;
  lockedPayoutBankName?: string;
  lockedPayoutAccountSetAt?: string;
  mudarabahAgreementAcceptedAt?: string;
  mudarabahAgreementVersion?: string;
  sessionOnly: true;
}

export const FORBIDDEN_SESSION_FINANCIAL_FIELDS = [
  'walletBalance',
  'activeHens',
  'packages',
  'lastEggCollectionAt',
  'lastCollectionDate',
  'shedId',
  'totalDeposits',
  'totalWithdrawn',
  'totalInvestment',
  'capitalLossAdjustmentsTotal',
  'capitalLossAdjustmentsPkr',
  'claimedMilestoneTargets',
  'milestoneBonusesEarned',
  'staffInviteWalletBalance',
  'staffSosWalletBalance',
  'staffSolvedTicketsCount',
  'agencyStatus',
  'agencyWalletBalance',
  'agencyActivatedAt',
  'agencyCycleStartedAt',
  'agencyCycleEndsAt',
  'agencyCycleQualifyingPurchasesCount',
  'agencyExpiredAt',
  'agencyPendingRequestId',
  'verificationStatus',
  'verificationRejectionReason',
  'profilePhotoUrl',
  'liveCaptureUrl',
  'verificationSubmittedAt',
  'verificationReviewedAt',
  'verificationReviewedBy',
  'password',
] as const;

/**
 * Strips ALL live financial & sensitive fields before saving a session identity stub
 * to localStorage. Never persists walletBalance, activeHens, packages, or password.
 */
export function sanitizeUserForLocalSession(user: UserAccount): LocalSessionUserStub {
  const stub: LocalSessionUserStub = {
    id: String(user.id || '').trim(),
    email: String(user.email || '').trim(),
    fullName: String(user.fullName || '').trim(),
    phone: String(user.phone || '').trim(),
    role: user.role === 'admin' || user.role === 'staff' ? user.role : 'user',
    referralCode: String(user.referralCode || '').trim(),
    createdAt: String(user.createdAt || new Date().toISOString()),
    sessionOnly: true,
  };

  if (user.status) stub.status = user.status;
  if (user.referredBy) stub.referredBy = user.referredBy;
  if (user.easypaisaTitle) stub.easypaisaTitle = user.easypaisaTitle;
  if (user.easypaisaNumber) stub.easypaisaNumber = user.easypaisaNumber;
  if (user.paymentGateway) stub.paymentGateway = user.paymentGateway;
  if (user.paymentAccountTitle) stub.paymentAccountTitle = user.paymentAccountTitle;
  if (user.paymentAccountNumber) stub.paymentAccountNumber = user.paymentAccountNumber;
  if (user.paymentBankName) stub.paymentBankName = user.paymentBankName;
  if (user.lockedPayoutAccountNumber) stub.lockedPayoutAccountNumber = user.lockedPayoutAccountNumber;
  if (user.lockedPayoutAccountKey) stub.lockedPayoutAccountKey = user.lockedPayoutAccountKey;
  if (user.lockedPayoutAccountTitle) stub.lockedPayoutAccountTitle = user.lockedPayoutAccountTitle;
  if (user.lockedPayoutGateway) stub.lockedPayoutGateway = user.lockedPayoutGateway;
  if (user.lockedPayoutBankName) stub.lockedPayoutBankName = user.lockedPayoutBankName;
  if (user.lockedPayoutAccountSetAt) {
    stub.lockedPayoutAccountSetAt = user.lockedPayoutAccountSetAt;
  }
  if (user.mudarabahAgreementAcceptedAt) {
    stub.mudarabahAgreementAcceptedAt = user.mudarabahAgreementAcceptedAt;
  }
  if (user.mudarabahAgreementVersion) {
    stub.mudarabahAgreementVersion = user.mudarabahAgreementVersion;
  }

  return stub;
}

/**
 * Checks whether a raw parsed localStorage session object still contains legacy
 * financial fields from older app versions (so storage.ts can immediately scrub it).
 */
export function hasLegacyFinancialFieldsInSession(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return FORBIDDEN_SESSION_FINANCIAL_FIELDS.some((field) => field in obj);
}

/**
 * Restores a type-safe UserAccount shell from localStorage while explicitly discarding
 * ANY legacy cached walletBalance, activeHens, or packages so stale numbers can NEVER
 * be shown as real user balances while live Firestore sync is in progress.
 */
export function hydrateSessionUserFromStorage(raw: unknown): UserAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const email = typeof obj.email === 'string' ? obj.email.trim() : '';
  if (!id || !email) return null;

  const role: UserAccount['role'] =
    obj.role === 'admin' || obj.role === 'staff' ? obj.role : 'user';

  return {
    id,
    email,
    password: '',
    fullName: typeof obj.fullName === 'string' ? obj.fullName : '',
    phone: typeof obj.phone === 'string' ? obj.phone : '',
    easypaisaTitle: typeof obj.easypaisaTitle === 'string' ? obj.easypaisaTitle : '',
    easypaisaNumber: typeof obj.easypaisaNumber === 'string' ? obj.easypaisaNumber : '',
    role,
    // Always neutralized in restored session; UI MUST gate display on walletSyncStatus === 'synced'
    walletBalance: 0,
    activeHens: 0,
    packages: [],
    referralCode: typeof obj.referralCode === 'string' ? obj.referralCode : '',
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    status:
      obj.status === 'active' || obj.status === 'suspended' || obj.status === 'banned'
        ? obj.status
        : 'active',
    referredBy: typeof obj.referredBy === 'string' ? obj.referredBy : undefined,
    paymentGateway: typeof obj.paymentGateway === 'string' ? obj.paymentGateway : undefined,
    paymentAccountTitle:
      typeof obj.paymentAccountTitle === 'string' ? obj.paymentAccountTitle : undefined,
    paymentAccountNumber:
      typeof obj.paymentAccountNumber === 'string' ? obj.paymentAccountNumber : undefined,
    paymentBankName: typeof obj.paymentBankName === 'string' ? obj.paymentBankName : undefined,
    lockedPayoutAccountNumber:
      typeof obj.lockedPayoutAccountNumber === 'string' ? obj.lockedPayoutAccountNumber : undefined,
    lockedPayoutAccountKey:
      typeof obj.lockedPayoutAccountKey === 'string' ? obj.lockedPayoutAccountKey : undefined,
    lockedPayoutAccountTitle:
      typeof obj.lockedPayoutAccountTitle === 'string' ? obj.lockedPayoutAccountTitle : undefined,
    lockedPayoutGateway:
      typeof obj.lockedPayoutGateway === 'string' ? obj.lockedPayoutGateway : undefined,
    lockedPayoutBankName:
      typeof obj.lockedPayoutBankName === 'string' ? obj.lockedPayoutBankName : undefined,
    lockedPayoutAccountSetAt:
      typeof obj.lockedPayoutAccountSetAt === 'string'
        ? obj.lockedPayoutAccountSetAt
        : undefined,
    mudarabahAgreementAcceptedAt:
      typeof obj.mudarabahAgreementAcceptedAt === 'string'
        ? obj.mudarabahAgreementAcceptedAt
        : undefined,
    mudarabahAgreementVersion:
      typeof obj.mudarabahAgreementVersion === 'string'
        ? obj.mudarabahAgreementVersion
        : undefined,
  };
}

/**
 * Determines the initial wallet sync status when the app boots.
 * - Restored investor & staff sessions MUST start in `'syncing'` until live Firestore confirms balances.
 * - Admin portal or unauthenticated visitors do not need personal wallet sync.
 */
export function resolveInitialWalletSyncStatus(
  restoredUser: UserAccount | null
): WalletSyncStatus {
  if (!restoredUser) return 'synced';
  if (restoredUser.role === 'admin') return 'synced';
  return 'syncing';
}

/**
 * Formats an authoritative wallet balance strictly when synced, or returns clean
 * non-numeric loading/error labels so an outdated or fallback Rs. 0 figure is never shown.
 */
export function formatWalletBalanceDisplay(params: {
  balance: number;
  syncStatus: WalletSyncStatus;
  lang: 'en' | 'ur';
}): {
  text: string;
  isLiveNumber: boolean;
  isNegative: boolean;
  isSyncing: boolean;
  isError: boolean;
} {
  const { balance, syncStatus, lang } = params;
  const isUr = lang === 'ur';

  if (syncStatus === 'syncing') {
    return {
      text: isUr ? 'بیلنس لوڈ ہو رہا ہے...' : 'Syncing...',
      isLiveNumber: false,
      isNegative: false,
      isSyncing: true,
      isError: false,
    };
  }

  if (syncStatus === 'error') {
    return {
      text: isUr ? 'بیلنس لوڈ نہیں ہو سکا' : 'Sync Needed',
      isLiveNumber: false,
      isNegative: false,
      isSyncing: false,
      isError: true,
    };
  }

  const numericBalance = Number.isFinite(Number(balance)) ? Number(balance) : 0;
  const isNegative = numericBalance < 0;
  const text = isNegative
    ? `-Rs. ${Math.abs(numericBalance).toLocaleString()}`
    : `Rs. ${numericBalance.toLocaleString()}`;

  return {
    text,
    isLiveNumber: true,
    isNegative,
    isSyncing: false,
    isError: false,
  };
}
