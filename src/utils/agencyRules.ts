/**
 * Pak Hen Farm - Pure Agency System Rules
 *
 * Zero React/Firebase runtime dependencies — 100% deterministic & unit-tested via node:test:
 * - Rs. 5,000 Agency activation fee validation (Main Wallet deduction without negative balance OR JazzCash Merchant proof)
 * - Live Agency status & 7-day rolling Weekly Maintenance Rule (1+ invited purchase of Rs. 1,000+ per 7-day window)
 * - Automatic expiry after 7 days without a qualifying purchase while strictly preserving earned Agency Wallet balance
 * - 30% Agency Invite Commission (separate Agency Commission Wallet) vs 10% Standard Invite Commission (Main Wallet)
 * - JazzCash Merchant selection from existing Buy Hens payment methods
 * - Invited members & per-purchase 30% commission breakdown builder
 */

import {
  AgencyCommissionRecord,
  AgencyPaymentMethod,
  AgencyStatus,
  PaymentAccount,
  UserAccount,
} from '../types/farm';
import {
  filterActivePaymentMethods,
  getReferralCommissionRateForPackage,
} from './farmRules';

export const AGENCY_ACTIVATION_FEE_PKR = 5000;
export const AGENCY_COMMISSION_RATE_PCT = 30;
export const STANDARD_INVITE_COMMISSION_RATE_PCT = 10;
export const AGENCY_WEEKLY_CYCLE_DAYS = 7;
export const AGENCY_WEEKLY_CYCLE_MS = AGENCY_WEEKLY_CYCLE_DAYS * 24 * 60 * 60 * 1000;
export const AGENCY_WEEKLY_MIN_PURCHASE_PKR = 1000;

export interface AgencyEvaluation {
  status: AgencyStatus;
  isActive: boolean;
  isPending: boolean;
  isExpired: boolean;
  didAutoExpire: boolean;
  didRollOverWeek: boolean;
  agencyWalletBalance: number;
  commissionRatePct: number;
  cycleStartedAt: string | null;
  cycleEndsAt: string | null;
  remainingMs: number;
  qualifyingPurchasesThisWeek: number;
  weeklyTargetMet: boolean;
}

/**
 * Evaluates a user's live Agency status & 7-day rolling maintenance cycle deterministically.
 *
 * Rules:
 * - If agencyStatus !== 'active', returns exact non-active status ('none' | 'pending' | 'expired')
 *   and preserves any previously earned agencyWalletBalance.
 * - While agencyStatus === 'active':
 *   1. If now < cycleEndsAt: remains ACTIVE in the current 7-day window; weeklyTargetMet = count >= 1.
 *   2. If now >= cycleEndsAt AND count >= 1 AND now < cycleEndsAt + 7 days:
 *      Automatically rolls over into the next 7-day window [cycleEndsAt, cycleEndsAt + 7 days]
 *      with count = 0 (needs 1 new Rs. 1,000+ purchase in this new week).
 *   3. Otherwise (count === 0 after deadline, OR 7+ days passed after a completed cycle with no new purchase):
 *      Automatically transitions to EXPIRED (`didAutoExpire: true`) while preserving agencyWalletBalance!
 */
export function evaluateAgencyStatus(
  user: Partial<UserAccount> | null | undefined,
  nowMs: number = Date.now()
): AgencyEvaluation {
  const preservedWallet = Math.max(0, Number(user?.agencyWalletBalance ?? 0) || 0);
  const storedStatus: AgencyStatus =
    user?.agencyStatus === 'active' ||
    user?.agencyStatus === 'pending' ||
    user?.agencyStatus === 'expired'
      ? user.agencyStatus
      : 'none';

  if (storedStatus !== 'active') {
    return {
      status: storedStatus,
      isActive: false,
      isPending: storedStatus === 'pending',
      isExpired: storedStatus === 'expired',
      didAutoExpire: false,
      didRollOverWeek: false,
      agencyWalletBalance: preservedWallet,
      commissionRatePct: STANDARD_INVITE_COMMISSION_RATE_PCT,
      cycleStartedAt: user?.agencyCycleStartedAt || null,
      cycleEndsAt: user?.agencyCycleEndsAt || null,
      remainingMs: 0,
      qualifyingPurchasesThisWeek: 0,
      weeklyTargetMet: false,
    };
  }

  const startMs = Date.parse(user?.agencyCycleStartedAt || user?.agencyActivatedAt || '');
  const rawEndMs = Date.parse(user?.agencyCycleEndsAt || '');
  const cycleStartMs = Number.isFinite(startMs) ? startMs : nowMs;
  const cycleEndMs = Number.isFinite(rawEndMs) ? rawEndMs : cycleStartMs + AGENCY_WEEKLY_CYCLE_MS;
  const count = Math.max(0, Number(user?.agencyCycleQualifyingPurchasesCount ?? 0) || 0);

  const resolvedActiveRate =
    Number(user?.agencyCommissionRatePct) > 0
      ? Number(user?.agencyCommissionRatePct)
      : AGENCY_COMMISSION_RATE_PCT;

  // Case 1: Still inside the current 7-day cycle
  if (nowMs < cycleEndMs) {
    return {
      status: 'active',
      isActive: true,
      isPending: false,
      isExpired: false,
      didAutoExpire: false,
      didRollOverWeek: false,
      agencyWalletBalance: preservedWallet,
      commissionRatePct: resolvedActiveRate,
      cycleStartedAt: new Date(cycleStartMs).toISOString(),
      cycleEndsAt: new Date(cycleEndMs).toISOString(),
      remainingMs: Math.max(0, cycleEndMs - nowMs),
      qualifyingPurchasesThisWeek: count,
      weeklyTargetMet: count >= 1,
    };
  }

  // Case 2: Previous 7-day cycle met the 1-purchase target -> roll over cleanly into the next 7-day cycle
  const nextCycleEndMs = cycleEndMs + AGENCY_WEEKLY_CYCLE_MS;
  if (count >= 1 && nowMs < nextCycleEndMs) {
    return {
      status: 'active',
      isActive: true,
      isPending: false,
      isExpired: false,
      didAutoExpire: false,
      didRollOverWeek: true,
      agencyWalletBalance: preservedWallet,
      commissionRatePct: resolvedActiveRate,
      cycleStartedAt: new Date(cycleEndMs).toISOString(),
      cycleEndsAt: new Date(nextCycleEndMs).toISOString(),
      remainingMs: Math.max(0, nextCycleEndMs - nowMs),
      qualifyingPurchasesThisWeek: 0,
      weeklyTargetMet: false,
    };
  }

  // Case 3: 7-day window elapsed without a qualifying Rs. 1,000+ invited purchase -> EXPIRED
  return {
    status: 'expired',
    isActive: false,
    isPending: false,
    isExpired: true,
    didAutoExpire: true,
    didRollOverWeek: false,
    agencyWalletBalance: preservedWallet,
    commissionRatePct: STANDARD_INVITE_COMMISSION_RATE_PCT,
    cycleStartedAt: new Date(cycleStartMs).toISOString(),
    cycleEndsAt: new Date(cycleEndMs).toISOString(),
    remainingMs: 0,
    qualifyingPurchasesThisWeek: 0,
    weeklyTargetMet: false,
  };
}

/**
 * Calculates 30% Agency invite commission (credited strictly to the separate Agency Commission Wallet).
 */
export function calculateAgencyInviteCommission(
  purchaseAmountPkr: number,
  commissionRatePct: number = AGENCY_COMMISSION_RATE_PCT
): number {
  const amt = Math.max(0, Number(purchaseAmountPkr) || 0);
  const pct = Math.max(0, Math.min(100, Number(commissionRatePct) || AGENCY_COMMISSION_RATE_PCT));
  if (amt <= 0 || pct <= 0) return 0;
  return Math.round((amt * pct) / 100);
}

/**
 * Returns true if an invited user's approved package qualifies to satisfy the Weekly 1-Purchase Rule (Rs. 1,000+).
 */
export function isQualifyingAgencyWeeklyPurchase(purchaseAmountPkr: number): boolean {
  return Number(purchaseAmountPkr) >= AGENCY_WEEKLY_MIN_PURCHASE_PKR;
}

/**
 * Computes updated Agency cycle fields when an invited user completes an approved purchase
 * while the agency is active.
 */
export function applyInvitedPurchaseToAgencyCycle(
  user: Partial<UserAccount>,
  purchaseAmountPkr: number,
  nowMs: number = Date.now()
): {
  isActiveAgency: boolean;
  commissionRatePct: number;
  commissionPkr: number;
  qualifiesForWeeklyRule: boolean;
  nextCycleStartedAt?: string;
  nextCycleEndsAt?: string;
  nextQualifyingCount?: number;
  didAutoExpire: boolean;
} {
  const evalResult = evaluateAgencyStatus(user, nowMs);
  if (!evalResult.isActive) {
    return {
      isActiveAgency: false,
      commissionRatePct: STANDARD_INVITE_COMMISSION_RATE_PCT,
      commissionPkr: 0,
      qualifiesForWeeklyRule: false,
      didAutoExpire: evalResult.didAutoExpire,
    };
  }

  const commissionPkr = calculateAgencyInviteCommission(
    purchaseAmountPkr,
    evalResult.commissionRatePct
  );
  const qualifiesForWeeklyRule = isQualifyingAgencyWeeklyPurchase(purchaseAmountPkr);
  const nextCount = evalResult.qualifyingPurchasesThisWeek + (qualifiesForWeeklyRule ? 1 : 0);

  return {
    isActiveAgency: true,
    commissionRatePct: evalResult.commissionRatePct,
    commissionPkr,
    qualifiesForWeeklyRule,
    nextCycleStartedAt: evalResult.cycleStartedAt || new Date(nowMs).toISOString(),
    nextCycleEndsAt:
      evalResult.cycleEndsAt || new Date(nowMs + AGENCY_WEEKLY_CYCLE_MS).toISOString(),
    nextQualifyingCount: nextCount,
    didAutoExpire: false,
  };
}

export interface EffectiveInviteCommissionPlan {
  mode: 'agency_active' | 'agency_expired' | 'standard';
  isAgencyActive: boolean;
  isAgencyExpired: boolean;
  isAgencyPending: boolean;
  activeRatePct: number;
  targetWallet: 'agency_wallet' | 'main_wallet';
  preservedAgencyWalletBalance: number;
  agencyEval: AgencyEvaluation;
}

/**
 * Single source of truth for Invite & Earn commission rate & wallet destination:
 * - Active Agency -> 30% credited to separate Agency Commission Wallet
 * - Expired Agency -> automatically reverts to 10% (Main Wallet) while strictly preserving Agency Wallet balance
 * - Standard / Pending -> 10% (Main Wallet)
 */
export function resolveEffectiveInviteCommissionPlan(
  user: Partial<UserAccount> | null | undefined,
  nowMs: number = Date.now()
): EffectiveInviteCommissionPlan {
  const agencyEval = evaluateAgencyStatus(user, nowMs);

  if (agencyEval.isActive) {
    return {
      mode: 'agency_active',
      isAgencyActive: true,
      isAgencyExpired: false,
      isAgencyPending: false,
      activeRatePct: agencyEval.commissionRatePct,
      targetWallet: 'agency_wallet',
      preservedAgencyWalletBalance: agencyEval.agencyWalletBalance,
      agencyEval,
    };
  }

  if (agencyEval.isExpired) {
    return {
      mode: 'agency_expired',
      isAgencyActive: false,
      isAgencyExpired: true,
      isAgencyPending: false,
      activeRatePct: STANDARD_INVITE_COMMISSION_RATE_PCT,
      targetWallet: 'main_wallet',
      preservedAgencyWalletBalance: agencyEval.agencyWalletBalance,
      agencyEval,
    };
  }

  return {
    mode: 'standard',
    isAgencyActive: false,
    isAgencyExpired: false,
    isAgencyPending: agencyEval.isPending,
    activeRatePct: STANDARD_INVITE_COMMISSION_RATE_PCT,
    targetWallet: 'main_wallet',
    preservedAgencyWalletBalance: agencyEval.agencyWalletBalance,
    agencyEval,
  };
}

/**
 * Calculates total commission earned for a single referred member across both:
 * - Recorded 30% Agency Commission logs (credited to separate Agency Commission Wallet while Agency was active)
 * - Standard 10% / 15% referral commissions (credited to Main Wallet for orders placed outside active Agency)
 *
 * Preserves historical earnings accurately without overwriting past Agency or Main Wallet commissions.
 */
export function calculateReferralRowCommission(
  refUser: UserAccount,
  agencyCommissionLogs: AgencyCommissionRecord[],
  unlockedTargetIds: string[] = []
): {
  totalEarnedPkr: number;
  agencyEarnedPkr: number;
  standardEarnedPkr: number;
} {
  const buyerLogs = (agencyCommissionLogs || []).filter(
    (log) => log && log.buyerUserId === refUser.id
  );
  const loggedOrderIds = new Set<string>();
  let agencyEarnedPkr = 0;

  for (const log of buyerLogs) {
    if (log.orderId) loggedOrderIds.add(log.orderId);
    agencyEarnedPkr += Math.max(0, Number(log.commissionAmountPkr) || 0);
  }

  let standardEarnedPkr = 0;
  const pkgs = Array.isArray(refUser.packages) ? refUser.packages : [];
  for (const pkg of pkgs) {
    if (pkg.id && loggedOrderIds.has(pkg.id)) {
      // Already credited via 30% Agency Commission Wallet
      continue;
    }
    const price = Number(pkg.purchasePrice) || 0;
    if (price <= 0) continue;
    const rate = getReferralCommissionRateForPackage(price, pkg.hens, unlockedTargetIds);
    standardEarnedPkr += Math.round((price * rate) / 100);
  }

  return {
    totalEarnedPkr: agencyEarnedPkr + standardEarnedPkr,
    agencyEarnedPkr,
    standardEarnedPkr,
  };
}

/**
 * Validates Join Agency Rs. 5,000 fee submission for both Main Wallet and JazzCash Merchant methods.
 */
export function validateAgencyRequestSubmission(params: {
  user: Pick<UserAccount, 'walletBalance' | 'agencyStatus' | 'agencyCycleStartedAt' | 'agencyCycleEndsAt' | 'agencyCycleQualifyingPurchasesCount' | 'agencyActivatedAt' | 'agencyWalletBalance'>;
  paymentMethod: AgencyPaymentMethod;
  tid?: string;
  proofSlipUrl?: string;
  paymentAccountId?: string;
  nowMs?: number;
}): {
  valid: boolean;
  errorEn?: string;
  errorUr?: string;
} {
  const evalStatus = evaluateAgencyStatus(params.user, params.nowMs ?? Date.now());

  if (evalStatus.isActive) {
    return {
      valid: false,
      errorEn: 'Your Agency is already active.',
      errorUr: 'آپ کی ایجنسی پہلے سے فعال (Active) ہے۔',
    };
  }

  if (evalStatus.isPending) {
    return {
      valid: false,
      errorEn: 'You already have a pending Agency Request awaiting Admin approval.',
      errorUr: 'آپ کی ایجنسی درخواست پہلے ہی ایڈمن منظوری کے لیے زیرِ جائزہ ہے۔',
    };
  }

  if (params.paymentMethod === 'main_wallet') {
    const balance = Number(params.user.walletBalance ?? 0);
    if (!Number.isFinite(balance) || balance < AGENCY_ACTIVATION_FEE_PKR) {
      return {
        valid: false,
        errorEn: `Insufficient Main Wallet balance. You need at least Rs. ${AGENCY_ACTIVATION_FEE_PKR.toLocaleString()} to pay via Main Wallet (available: Rs. ${Math.max(0, balance).toLocaleString()}).`,
        errorUr: `مین والٹ میں ناکافی بیلنس ہے۔ مین والٹ سے ادائیگی کے لیے کم از کم ${AGENCY_ACTIVATION_FEE_PKR.toLocaleString()} روپے درکار ہیں (موجودہ بیلنس: ${Math.max(0, balance).toLocaleString()} روپے)۔`,
      };
    }
    return { valid: true };
  }

  // JazzCash Merchant validation
  if (!params.paymentAccountId || !params.paymentAccountId.trim()) {
    return {
      valid: false,
      errorEn: 'No active JazzCash Merchant payment account is selected.',
      errorUr: 'کوئی فعال جاز کیش مرچنٹ اکاؤنٹ منتخب نہیں ہے۔',
    };
  }

  const cleanTid = String(params.tid || '').trim();
  if (cleanTid.length < 3) {
    return {
      valid: false,
      errorEn: 'Please enter a valid JazzCash Transaction ID (TID) / Reference number (at least 3 characters).',
      errorUr: 'براہ کرم کم از کم 3 حروف یا ہندسوں پر مشتمل درست جاز کیش ٹرانزیکشن آئی ڈی (TID) درج کریں۔',
    };
  }

  if (!params.proofSlipUrl || !params.proofSlipUrl.trim()) {
    return {
      valid: false,
      errorEn: 'Please upload your Rs. 5,000 payment proof screenshot before submitting.',
      errorUr: 'جمع کروانے سے پہلے 5,000 روپے ادائیگی کی رسید / اسکرین شاٹ لازمی اپ لوڈ کریں۔',
    };
  }

  return { valid: true };
}

/**
 * Selects the JazzCash Merchant payment account(s) configured in Buy Hens (prioritizing JazzCash
 * accounts, falling back gracefully to any enabled Buy Hens account if none is explicitly labeled JazzCash).
 */
export function selectAgencyJazzCashMethods(methods: PaymentAccount[]): PaymentAccount[] {
  const active = filterActivePaymentMethods(methods || []);
  const jazzCashMatches = active.filter((m) => {
    const type = String(m.type || '').toLowerCase();
    const title = String(m.title || '').toLowerCase();
    const bank = String(m.bankName || '').toLowerCase();
    return (
      type === 'jazzcash' ||
      title.includes('jazz') ||
      title.includes('merchant') ||
      bank.includes('jazz')
    );
  });
  return jazzCashMatches.length > 0 ? jazzCashMatches : active;
}

/**
 * Formats remaining milliseconds in the 7-day weekly agency cycle cleanly.
 */
export function formatRemainingCycleDuration(remainingMs: number, lang: 'en' | 'ur'): string {
  const safeMs = Math.max(0, Number(remainingMs) || 0);
  const totalMinutes = Math.floor(safeMs / (60 * 1000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (lang === 'ur') {
    if (days > 0) return `${days} دن ${hours} گھنٹے ${minutes} منٹ`;
    if (hours > 0) return `${hours} گھنٹے ${minutes} منٹ`;
    return `${minutes} منٹ`;
  }
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export interface AgencyInvitedMemberRow {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  joinedAt: string;
  packagesCount: number;
  totalPurchasedPkr: number;
  commissionEarnedPkr: number;
  purchases: Array<{
    id: string;
    date: string;
    amountPkr: number;
    hensCount: number;
    commissionPkr: number;
    qualifiesWeekly: boolean;
  }>;
}

/**
 * Builds the My Agency Hub invited members list combining referrals & recorded 30% agency commission logs.
 */
export function buildAgencyInvitedMembersSummary(
  referrals: UserAccount[],
  commissionLogs: AgencyCommissionRecord[]
): AgencyInvitedMemberRow[] {
  const logsByBuyer = new Map<string, AgencyCommissionRecord[]>();
  for (const log of commissionLogs || []) {
    if (!log || !log.buyerUserId) continue;
    const arr = logsByBuyer.get(log.buyerUserId) || [];
    arr.push(log);
    logsByBuyer.set(log.buyerUserId, arr);
  }

  const rows: AgencyInvitedMemberRow[] = [];
  const seenUserIds = new Set<string>();

  for (const refUser of referrals || []) {
    if (!refUser?.id) continue;
    seenUserIds.add(refUser.id);
    const logs = logsByBuyer.get(refUser.id) || [];
    const pkgs = Array.isArray(refUser.packages) ? refUser.packages : [];

    // Prefer recorded AgencyCommissionRecords; also surface any package purchases without log yet
    const loggedOrderIds = new Set(logs.map((l) => l.orderId));
    const purchases: AgencyInvitedMemberRow['purchases'] = logs.map((l) => ({
      id: l.id,
      date: l.createdAt,
      amountPkr: Number(l.packageAmountPkr || 0),
      hensCount: Number(l.hensCount || 0),
      commissionPkr: Number(l.commissionAmountPkr || 0),
      qualifiesWeekly: Boolean(l.qualifiesForWeeklyMaintenance),
    }));

    for (const pkg of pkgs) {
      if (pkg.id && loggedOrderIds.has(pkg.id)) continue;
      const amt = Number(pkg.purchasePrice || 0);
      if (amt <= 0) continue;
      purchases.push({
        id: pkg.id || `pkg-${pkg.purchasedAt}`,
        date: pkg.approvedAt || pkg.purchasedAt,
        amountPkr: amt,
        hensCount: Number(pkg.hens || 0),
        commissionPkr: 0, // Purchased prior to agency activation (credited at 10% to Main Wallet)
        qualifiesWeekly: isQualifyingAgencyWeeklyPurchase(amt),
      });
    }

    purchases.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

    const totalPurchasedPkr = purchases.reduce((sum, p) => sum + p.amountPkr, 0);
    const commissionEarnedPkr = logs.reduce((sum, l) => sum + Number(l.commissionAmountPkr || 0), 0);

    rows.push({
      userId: refUser.id,
      fullName: refUser.fullName || refUser.email,
      email: refUser.email || '',
      phone: refUser.phone || '',
      joinedAt: refUser.createdAt || '',
      packagesCount: purchases.length,
      totalPurchasedPkr,
      commissionEarnedPkr,
      purchases,
    });
  }

  // Include any buyer present in commission logs even if referrals query truncated
  for (const [buyerId, logs] of logsByBuyer.entries()) {
    if (seenUserIds.has(buyerId) || logs.length === 0) continue;
    const first = logs[0];
    const purchases = logs
      .map((l) => ({
        id: l.id,
        date: l.createdAt,
        amountPkr: Number(l.packageAmountPkr || 0),
        hensCount: Number(l.hensCount || 0),
        commissionPkr: Number(l.commissionAmountPkr || 0),
        qualifiesWeekly: Boolean(l.qualifiesForWeeklyMaintenance),
      }))
      .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

    rows.push({
      userId: buyerId,
      fullName: first.buyerName || first.buyerEmail || buyerId,
      email: first.buyerEmail || '',
      phone: '',
      joinedAt: first.createdAt,
      packagesCount: purchases.length,
      totalPurchasedPkr: purchases.reduce((s, p) => s + p.amountPkr, 0),
      commissionEarnedPkr: purchases.reduce((s, p) => s + p.commissionPkr, 0),
      purchases,
    });
  }

  rows.sort((a, b) => new Date(b.joinedAt || 0).getTime() - new Date(a.joinedAt || 0).getTime());
  return rows;
}
