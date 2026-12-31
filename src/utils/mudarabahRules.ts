/**
 * Pak Hen Farm - Part 1: 50/50 Mudarabah Accounting, Loss Sharing,
 * One-User-One-Account Enforcement & 2-Month Capital Exit Rules.
 *
 * Pure, deterministic TypeScript module (zero React or Firebase runtime dependencies)
 * so every financial rule is directly unit-testable via `node:test`.
 */

import {
  UserAccount,
  PurchasedPackage,
  MudarabahPeriodInput,
  MudarabahPeriodRecord,
  MudarabahReserveState,
  MudarabahInvestorAllocation,
  CapitalExitRequest,
  DailyFarmRecordInput,
  DailyFarmRecord,
  EggCollectionRecord,
  WithdrawalRequest,
  HenOrder,
} from '../types/farm';
import { isPackageActive, getPackageActivationTimestamp } from './farmRules';
import { normalizePackagesList } from './safeFormat';

export const MUDARIB_PROFIT_SHARE_RATIO = 0.5; // 50% Pak Hen Farm (Mudarib)
export const INVESTOR_POOL_PROFIT_SHARE_RATIO = 0.5; // 50% Investor Pool (Rab-ul-Maal)
export const CAPITAL_EXIT_NOTICE_MONTHS = 2; // Strict 2-month notice period for capital exit
export const MIN_CAPITAL_EXIT_PKR = 1000;
export const MUDARABAH_AGREEMENT_VERSION = 'v1.0-shariah-50-50';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ---------------- 1. REAL FARM NET PROFIT / LOSS CALCULATION ----------------

export interface MudarabahFinancialSummary {
  eggRevenuePkr: number;
  otherFarmIncomePkr: number;
  totalRevenuePkr: number;
  feedCostPkr: number;
  medicineVaccinesCostPkr: number;
  staffSalariesCostPkr: number;
  otherOperationalExpensesPkr: number;
  naturalMortalityLossAdjustmentPkr: number;
  totalExpensesPkr: number;
  netProfitOrLossPkr: number;
  outcome: 'profit' | 'loss' | 'breakeven';
}

/**
 * Calculates real farm Net Profit or Net Loss:
 * Revenue = (eggsSold * actualMarketPricePkr) + otherFarmIncomePkr
 * Expenses = feed + medicine/vaccines + staff salaries + other operational expenses + natural mortality/loss adjustments
 * Net Result = Revenue - Expenses
 */
export function calculateMudarabahPeriodFinancials(
  input: Pick<
    MudarabahPeriodInput,
    | 'eggsSold'
    | 'actualMarketPricePkr'
    | 'otherFarmIncomePkr'
    | 'feedCostPkr'
    | 'medicineVaccinesCostPkr'
    | 'staffSalariesCostPkr'
    | 'otherOperationalExpensesPkr'
    | 'naturalMortalityLossAdjustmentPkr'
  >
): MudarabahFinancialSummary {
  const eggsSold = Math.max(0, Number(input.eggsSold) || 0);
  const actualMarketPricePkr = Math.max(0, Number(input.actualMarketPricePkr) || 0);
  const otherFarmIncomePkr = Math.max(0, Number(input.otherFarmIncomePkr) || 0);

  const feedCostPkr = Math.max(0, Number(input.feedCostPkr) || 0);
  const medicineVaccinesCostPkr = Math.max(0, Number(input.medicineVaccinesCostPkr) || 0);
  const staffSalariesCostPkr = Math.max(0, Number(input.staffSalariesCostPkr) || 0);
  const otherOperationalExpensesPkr = Math.max(0, Number(input.otherOperationalExpensesPkr) || 0);
  const naturalMortalityLossAdjustmentPkr = Math.max(
    0,
    Number(input.naturalMortalityLossAdjustmentPkr) || 0
  );

  const eggRevenuePkr = Math.round(eggsSold * actualMarketPricePkr * 100) / 100;
  const totalRevenuePkr = Math.round((eggRevenuePkr + otherFarmIncomePkr) * 100) / 100;
  const totalExpensesPkr =
    Math.round(
      (feedCostPkr +
        medicineVaccinesCostPkr +
        staffSalariesCostPkr +
        otherOperationalExpensesPkr +
        naturalMortalityLossAdjustmentPkr) *
        100
    ) / 100;

  const netProfitOrLossPkr = Math.round((totalRevenuePkr - totalExpensesPkr) * 100) / 100;
  const outcome: 'profit' | 'loss' | 'breakeven' =
    netProfitOrLossPkr > 0 ? 'profit' : netProfitOrLossPkr < 0 ? 'loss' : 'breakeven';

  return {
    eggRevenuePkr,
    otherFarmIncomePkr,
    totalRevenuePkr,
    feedCostPkr,
    medicineVaccinesCostPkr,
    staffSalariesCostPkr,
    otherOperationalExpensesPkr,
    naturalMortalityLossAdjustmentPkr,
    totalExpensesPkr,
    netProfitOrLossPkr,
    outcome,
  };
}

// ---------------- 2. ACTIVE INVESTOR CAPITAL & DURATION WEIGHTING ----------------

/**
 * Computes an investor's active principal capital in PKR strictly from their active non-expired
 * packages, minus any cumulative Mudarabah capital loss adjustments (never mutating existing packages).
 */
export function calculateUserActivePrincipalCapital(
  user: Pick<UserAccount, 'packages' | 'activeHens' | 'capitalLossAdjustmentsTotal'>,
  now: Date = new Date()
): number {
  const pkgs = normalizePackagesList<PurchasedPackage>(user?.packages);
  let grossActiveCapital = 0;

  if (pkgs.length > 0) {
    for (const pkg of pkgs) {
      if (isPackageActive(pkg, now)) {
        grossActiveCapital += Math.max(0, Number(pkg.purchasePrice) || 0);
      }
    }
  } else if ((Number(user.activeHens) || 0) > 0) {
    // Legacy fallback if activeHens exist without package records (Rs. 1,000/hen baseline)
    grossActiveCapital = Math.max(0, Number(user.activeHens) || 0) * 1000;
  }

  const priorCapitalLoss = Math.max(0, Number(user.capitalLossAdjustmentsTotal) || 0);
  return Math.max(0, Math.round(grossActiveCapital - priorCapitalLoss));
}

/**
 * Computes exact overlap days between an ongoing active package [activatedAt..ongoing]
 * and the accounting period [periodStart..periodEnd]. Never counts days before package activation,
 * and never caps participation at 90 days.
 */
export function calculatePackageActiveDaysInPeriod(
  pkg: PurchasedPackage,
  periodStartMs: number,
  periodEndMs: number
): number {
  if (!pkg || pkg.active === false) return 0;
  if (!Number.isFinite(periodStartMs) || !Number.isFinite(periodEndMs) || periodEndMs <= periodStartMs) {
    return 0;
  }

  const startTs = getPackageActivationTimestamp(pkg);
  if (!Number.isFinite(startTs)) return 0;

  const overlapStart = Math.max(periodStartMs, startTs);
  const overlapEnd = periodEndMs;
  if (overlapEnd <= overlapStart) return 0;

  // Express active duration in fractional days (rounded to 2 decimals, min 0.01 day)
  const rawDays = (overlapEnd - overlapStart) / MS_PER_DAY;
  return Math.max(0.01, Math.round(rawDays * 100) / 100);
}

/**
 * Computes capital-time weight (capital * activeDays) for an investor over [periodStart..periodEnd].
 */
export function calculateUserCapitalWeightInPeriod(
  user: Pick<UserAccount, 'packages' | 'activeHens' | 'capitalLossAdjustmentsTotal'>,
  periodStartIso: string,
  periodEndIso: string
): { activeCapitalPkr: number; activeDaysInPeriod: number; capitalTimeWeight: number } {
  const periodStartMs = new Date(periodStartIso).getTime();
  const periodEndMs = new Date(periodEndIso).getTime();
  const nowRef = Number.isFinite(periodEndMs) ? new Date(periodEndMs) : new Date();

  const activeCapitalPkr = calculateUserActivePrincipalCapital(user, nowRef);
  if (activeCapitalPkr <= 0 || !Number.isFinite(periodStartMs) || !Number.isFinite(periodEndMs) || periodEndMs <= periodStartMs) {
    return { activeCapitalPkr: 0, activeDaysInPeriod: 0, capitalTimeWeight: 0 };
  }

  const pkgs = normalizePackagesList<PurchasedPackage>(user?.packages);
  if (pkgs.length === 0) {
    const periodDays = Math.max(1, Math.round(((periodEndMs - periodStartMs) / MS_PER_DAY) * 100) / 100);
    return {
      activeCapitalPkr,
      activeDaysInPeriod: periodDays,
      capitalTimeWeight: Math.round(activeCapitalPkr * periodDays * 100) / 100,
    };
  }

  let grossPkgCapital = 0;
  let grossWeightedSum = 0;

  for (const pkg of pkgs) {
    if (!isPackageActive(pkg, nowRef)) continue;
    const pkgCapital = Math.max(0, Number(pkg.purchasePrice) || 0);
    const days = calculatePackageActiveDaysInPeriod(pkg, periodStartMs, periodEndMs);
    if (pkgCapital > 0 && days > 0) {
      grossPkgCapital += pkgCapital;
      grossWeightedSum += pkgCapital * days;
    }
  }

  if (grossPkgCapital <= 0 || grossWeightedSum <= 0) {
    return { activeCapitalPkr: 0, activeDaysInPeriod: 0, capitalTimeWeight: 0 };
  }

  // Scale down proportionally if prior net capital loss reduced net active capital
  const effectiveScale = Math.min(1, activeCapitalPkr / grossPkgCapital);
  const capitalTimeWeight = Math.round(grossWeightedSum * effectiveScale * 100) / 100;
  const effectiveAvgDays = Math.round((grossWeightedSum / grossPkgCapital) * 100) / 100;

  return {
    activeCapitalPkr,
    activeDaysInPeriod: effectiveAvgDays,
    capitalTimeWeight,
  };
}

// ---------------- 3. 50/50 PROFIT SHARING & LOSS SHARING RULES ----------------

export interface MudarabahDistributionResult {
  financials: MudarabahFinancialSummary;
  reserveBeforePkr: number;
  reserveContributionPkr: number;
  reserveOffsetUsedPkr: number;
  reserveAfterPkr: number;
  distributableNetProfitPkr: number;
  mudaribSharePkr: number; // 50% of distributable net profit when Net Profit > 0; 0 on loss
  mudaribManagementFeePkr: number; // Strictly 0 on normal business loss
  mudaribLiabilityPkr: number; // Non-zero ONLY when negligence/breach is recorded on a loss
  investorPoolSharePkr: number; // 50% of distributable net profit when Net Profit > 0
  investorCapitalLossPoolPkr: number; // Loss exceeding reserve deducted proportionally from investor capital
  totalActiveCapitalPkr: number;
  allocations: MudarabahInvestorAllocation[];
}

/**
 * Core Shariah-Compliant 50/50 Mudarabah Settlement Engine:
 * - Profit (Net > 0):
 *     Optional reserve allocation (0%..30%, defaults to 0%) is placed into the Undistributed Profit Reserve.
 *     Remaining distributable Net Profit is split 50% Pak Hen Farm (Mudarib) / 50% Investor Pool,
 *     distributed proportionally by each investor's active capital * active duration.
 * - Normal Business Loss (Net < 0, no negligence):
 *     1) First offset against any Undistributed Profit Reserve.
 *     2) If loss exceeds the reserve, deduct remaining loss proportionally from investors' active capital.
 *     3) Pak Hen Farm receives Rs. 0 profit and Rs. 0 management fee.
 * - Mudarib Negligence / Breach Loss (Net < 0, mudaribNegligenceRecorded = true):
 *     Mudarib bears the negligence loss directly; investors' active capital and reserve are protected.
 */
export function calculateMudarabahDistribution(
  input: MudarabahPeriodInput,
  investors: Array<
    Pick<
      UserAccount,
      'id' | 'fullName' | 'email' | 'role' | 'packages' | 'activeHens' | 'capitalLossAdjustmentsTotal'
    >
  >,
  currentReserveBalancePkr: number = 0
): MudarabahDistributionResult {
  const financials = calculateMudarabahPeriodFinancials(input);
  const reserveBeforePkr = Math.max(0, Math.round((Number(currentReserveBalancePkr) || 0) * 100) / 100);
  const reservePct = Math.min(30, Math.max(0, Number(input.reserveAllocationPercent) || 0));

  // Eligible investors: role === 'user' with positive active capital & positive overlap in period
  const eligibleEntries = (investors || [])
    .filter((u) => u && u.role === 'user')
    .map((u) => {
      const weight = calculateUserCapitalWeightInPeriod(u, input.periodStart, input.periodEnd);
      return {
        userId: u.id,
        userName: u.fullName || 'Investor',
        userEmail: u.email || '',
        ...weight,
      };
    })
    .filter((e) => e.activeCapitalPkr > 0 && e.capitalTimeWeight > 0);

  const totalActiveCapitalPkr = eligibleEntries.reduce((sum, e) => sum + e.activeCapitalPkr, 0);
  const totalCapitalTimeWeight = eligibleEntries.reduce((sum, e) => sum + e.capitalTimeWeight, 0);

  // CASE A: NET PROFIT > 0 (50/50 Mudarabah Split)
  if (financials.netProfitOrLossPkr > 0) {
    const netProfit = financials.netProfitOrLossPkr;
    const reserveContributionPkr = Math.round(((netProfit * reservePct) / 100) * 100) / 100;
    const distributableNetProfitPkr = Math.round((netProfit - reserveContributionPkr) * 100) / 100;

    // Exact 50% Pak Hen Farm (Mudarib) / 50% Investor Pool
    const mudaribSharePkr = Math.round(distributableNetProfitPkr * MUDARIB_PROFIT_SHARE_RATIO);
    const investorPoolSharePkr = Math.round(distributableNetProfitPkr - mudaribSharePkr);
    const reserveAfterPkr = Math.round((reserveBeforePkr + reserveContributionPkr) * 100) / 100;

    const allocations: MudarabahInvestorAllocation[] = eligibleEntries.map((entry) => {
      const shareRatio =
        totalCapitalTimeWeight > 0 ? entry.capitalTimeWeight / totalCapitalTimeWeight : 0;
      const profitCreditPkr = Math.floor(investorPoolSharePkr * shareRatio);
      return {
        userId: entry.userId,
        userName: entry.userName,
        userEmail: entry.userEmail,
        activeCapitalPkr: entry.activeCapitalPkr,
        activeDaysInPeriod: entry.activeDaysInPeriod,
        capitalTimeWeight: entry.capitalTimeWeight,
        shareRatio: Math.round(shareRatio * 1000000) / 1000000,
        profitCreditPkr,
        capitalLossDeductionPkr: 0,
      };
    });

    // Distribute integer rounding remainder (at most a few PKR) deterministically to largest weight holders
    if (allocations.length > 0 && investorPoolSharePkr > 0) {
      const allocatedSum = allocations.reduce((s, a) => s + a.profitCreditPkr, 0);
      let remainder = Math.max(0, Math.round(investorPoolSharePkr - allocatedSum));
      const sortedIndices = allocations
        .map((a, idx) => ({ idx, weight: a.capitalTimeWeight }))
        .sort((a, b) => b.weight - a.weight);
      for (let i = 0; i < sortedIndices.length && remainder > 0; i++) {
        allocations[sortedIndices[i].idx].profitCreditPkr += 1;
        remainder -= 1;
      }
    }

    return {
      financials,
      reserveBeforePkr,
      reserveContributionPkr,
      reserveOffsetUsedPkr: 0,
      reserveAfterPkr,
      distributableNetProfitPkr,
      mudaribSharePkr,
      mudaribManagementFeePkr: 0,
      mudaribLiabilityPkr: 0,
      investorPoolSharePkr,
      investorCapitalLossPoolPkr: 0,
      totalActiveCapitalPkr,
      allocations,
    };
  }

  // CASE B: NET LOSS < 0
  if (financials.netProfitOrLossPkr < 0) {
    const grossLossPkr = Math.abs(financials.netProfitOrLossPkr);

    // Sub-case B1: Negligence or breach by Mudarib recorded -> Mudarib bears the loss, investors shielded
    if (input.mudaribNegligenceRecorded) {
      const allocations: MudarabahInvestorAllocation[] = eligibleEntries.map((entry) => ({
        userId: entry.userId,
        userName: entry.userName,
        userEmail: entry.userEmail,
        activeCapitalPkr: entry.activeCapitalPkr,
        activeDaysInPeriod: entry.activeDaysInPeriod,
        capitalTimeWeight: entry.capitalTimeWeight,
        shareRatio:
          totalActiveCapitalPkr > 0
            ? Math.round((entry.activeCapitalPkr / totalActiveCapitalPkr) * 1000000) / 1000000
            : 0,
        profitCreditPkr: 0,
        capitalLossDeductionPkr: 0,
      }));

      return {
        financials,
        reserveBeforePkr,
        reserveContributionPkr: 0,
        reserveOffsetUsedPkr: 0,
        reserveAfterPkr: reserveBeforePkr,
        distributableNetProfitPkr: 0,
        mudaribSharePkr: 0,
        mudaribManagementFeePkr: 0,
        mudaribLiabilityPkr: grossLossPkr,
        investorPoolSharePkr: 0,
        investorCapitalLossPoolPkr: 0,
        totalActiveCapitalPkr,
        allocations,
      };
    }

    // Sub-case B2: Normal business loss (no negligence)
    // 1. First offset against Undistributed Profit Reserve
    const reserveOffsetUsedPkr = Math.min(reserveBeforePkr, grossLossPkr);
    const reserveAfterPkr = Math.round((reserveBeforePkr - reserveOffsetUsedPkr) * 100) / 100;
    // 2. Remaining loss deducted proportionally from investors' active capital
    const rawRemainingLossPkr = Math.round((grossLossPkr - reserveOffsetUsedPkr) * 100) / 100;
    const investorCapitalLossPoolPkr = Math.min(totalActiveCapitalPkr, Math.round(rawRemainingLossPkr));

    const allocations: MudarabahInvestorAllocation[] = eligibleEntries.map((entry) => {
      const capitalShareRatio =
        totalActiveCapitalPkr > 0 ? entry.activeCapitalPkr / totalActiveCapitalPkr : 0;
      const lossDeduction = Math.min(
        entry.activeCapitalPkr,
        Math.floor(investorCapitalLossPoolPkr * capitalShareRatio)
      );
      return {
        userId: entry.userId,
        userName: entry.userName,
        userEmail: entry.userEmail,
        activeCapitalPkr: entry.activeCapitalPkr,
        activeDaysInPeriod: entry.activeDaysInPeriod,
        capitalTimeWeight: entry.capitalTimeWeight,
        shareRatio: Math.round(capitalShareRatio * 1000000) / 1000000,
        profitCreditPkr: 0,
        capitalLossDeductionPkr: lossDeduction,
      };
    });

    // Distribute rounding remainder deterministically while never exceeding any investor's active capital
    if (allocations.length > 0 && investorCapitalLossPoolPkr > 0) {
      const deductedSum = allocations.reduce((s, a) => s + a.capitalLossDeductionPkr, 0);
      let remainder = Math.max(0, Math.round(investorCapitalLossPoolPkr - deductedSum));
      const sortedIndices = allocations
        .map((a, idx) => ({ idx, capital: a.activeCapitalPkr }))
        .sort((a, b) => b.capital - a.capital);
      for (let i = 0; i < sortedIndices.length && remainder > 0; i++) {
        const target = allocations[sortedIndices[i].idx];
        if (target.capitalLossDeductionPkr < target.activeCapitalPkr) {
          target.capitalLossDeductionPkr += 1;
          remainder -= 1;
        }
      }
    }

    // 3. Pak Hen Farm receives Rs. 0 profit and Rs. 0 management fee
    return {
      financials,
      reserveBeforePkr,
      reserveContributionPkr: 0,
      reserveOffsetUsedPkr,
      reserveAfterPkr,
      distributableNetProfitPkr: 0,
      mudaribSharePkr: 0,
      mudaribManagementFeePkr: 0,
      mudaribLiabilityPkr: 0,
      investorPoolSharePkr: 0,
      investorCapitalLossPoolPkr,
      totalActiveCapitalPkr,
      allocations,
    };
  }

  // CASE C: BREAK-EVEN (Net === 0)
  return {
    financials,
    reserveBeforePkr,
    reserveContributionPkr: 0,
    reserveOffsetUsedPkr: 0,
    reserveAfterPkr: reserveBeforePkr,
    distributableNetProfitPkr: 0,
    mudaribSharePkr: 0,
    mudaribManagementFeePkr: 0,
    mudaribLiabilityPkr: 0,
    investorPoolSharePkr: 0,
    investorCapitalLossPoolPkr: 0,
    totalActiveCapitalPkr,
    allocations: eligibleEntries.map((entry) => ({
      userId: entry.userId,
      userName: entry.userName,
      userEmail: entry.userEmail,
      activeCapitalPkr: entry.activeCapitalPkr,
      activeDaysInPeriod: entry.activeDaysInPeriod,
      capitalTimeWeight: entry.capitalTimeWeight,
      shareRatio:
        totalCapitalTimeWeight > 0
          ? Math.round((entry.capitalTimeWeight / totalCapitalTimeWeight) * 1000000) / 1000000
          : 0,
      profitCreditPkr: 0,
      capitalLossDeductionPkr: 0,
    })),
  };
}

// ---------------- 4. ONE USER = ONE PERSONAL BANK / WALLET ACCOUNT ----------------

/**
 * Normalizes a bank account / IBAN / Pakistani mobile wallet number into a canonical Firestore doc key.
 * - Strips spaces, hyphens, slashes, and punctuation.
 * - Normalizes Pakistani mobile numbers (+923XXXXXXXXX, 923XXXXXXXXX, 00923XXXXXXXXX) to 03XXXXXXXXX.
 * - Uppercases alphanumeric IBANs (e.g. PK00MEZN0001234567890123).
 */
export function normalizePayoutAccountKey(accountNumber: string): string {
  const raw = (accountNumber || '').trim();
  if (!raw) return '';
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  // Pakistani mobile wallet normalization
  if (/^00923\d{9}$/.test(cleaned)) {
    return '0' + cleaned.slice(4);
  }
  if (/^923\d{9}$/.test(cleaned)) {
    return '0' + cleaned.slice(2);
  }
  if (/^3\d{9}$/.test(cleaned)) {
    return '0' + cleaned;
  }

  return cleaned;
}

export interface PayoutAccountBindingCheck {
  valid: boolean;
  normalizedKey: string;
  error?: string;
  errorUr?: string;
}

/**
 * Enforces: One User = One Personal Bank/Wallet Account.
 * - If the user already has a locked personal account, any withdrawal or profile save must match it.
 * - If another user already owns `normalizedKey` in `payoutAccountLocks`, reject to prevent shared/duplicate accounts.
 */
export function validatePersonalPayoutAccountBinding(params: {
  userId: string;
  requestedAccountNumber: string;
  userLockedAccountKey?: string;
  userLockedAccountNumber?: string;
  existingLockOwnerUserId?: string | null;
}): PayoutAccountBindingCheck {
  const normalizedKey = normalizePayoutAccountKey(params.requestedAccountNumber);
  if (!normalizedKey || normalizedKey.length < 7) {
    return {
      valid: false,
      normalizedKey,
      error: 'Please enter a valid personal Bank / Wallet account number or IBAN.',
      errorUr: 'براہ کرم درست ذاتی بینک یا والٹ اکاؤنٹ نمبر / IBAN درج کریں۔',
    };
  }

  const lockedKey = params.userLockedAccountKey
    ? normalizePayoutAccountKey(params.userLockedAccountKey)
    : params.userLockedAccountNumber
    ? normalizePayoutAccountKey(params.userLockedAccountNumber)
    : '';

  if (lockedKey && lockedKey !== normalizedKey) {
    return {
      valid: false,
      normalizedKey,
      error: `One User = One Personal Account Policy: Your account is bound to ${params.userLockedAccountNumber || lockedKey}. You cannot withdraw to a different bank/wallet account. Contact Admin if you need an account change.`,
      errorUr: `ایک صارف = ایک ذاتی اکاؤنٹ پالیسی: آپ کا اکاؤنٹ ${params.userLockedAccountNumber || lockedKey} کے ساتھ منسلک ہے۔ آپ کسی دوسرے بینک یا والٹ اکاؤنٹ میں رقم نہیں نکلوا سکتے۔ تبدیلی کے لیے ایڈمن سے رابطہ کریں۔`,
    };
  }

  if (params.existingLockOwnerUserId && params.existingLockOwnerUserId !== params.userId) {
    return {
      valid: false,
      normalizedKey,
      error:
        'One User = One Personal Account Policy: This bank/wallet account number is already registered to another member. Each member must use their own personal account.',
      errorUr:
        'ایک صارف = ایک ذاتی اکاؤنٹ پالیسی: یہ بینک یا والٹ اکاؤنٹ نمبر پہلے ہی کسی اور رکن کے نام رجسٹرڈ ہے۔ ہر صارف صرف اپنا ذاتی اکاؤنٹ استعمال کر سکتا ہے۔',
    };
  }

  return {
    valid: true,
    normalizedKey,
  };
}

// ---------------- 5. 2-MONTH CAPITAL EXIT NOTICE RULES ----------------

/**
 * Adds exactly `months` calendar months safely (clamping month-end overflow, e.g. Dec 31 + 2m -> Feb 28/29).
 */
export function addCalendarMonthsUtc(date: Date, months: number = CAPITAL_EXIT_NOTICE_MONTHS): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = date.getUTCSeconds();
  const ms = date.getUTCMilliseconds();

  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedTargetMonth = ((targetMonthIndex % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedTargetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(targetYear, normalizedTargetMonth, clampedDay, hours, minutes, seconds, ms)
  );
}

export interface CapitalExitNoticeSchedule {
  requestedAtIso: string;
  noticeEndsAtIso: string;
  noticeMonths: number;
  totalNoticeDays: number;
  daysRemaining: number;
  isMaturedForSettlement: boolean;
}

export function calculateCapitalExitNoticeSchedule(
  requestedAt: Date | string,
  now: Date = new Date(),
  noticeMonths: number = CAPITAL_EXIT_NOTICE_MONTHS
): CapitalExitNoticeSchedule {
  const startDate = typeof requestedAt === 'string' ? new Date(requestedAt) : requestedAt;
  const endDate = addCalendarMonthsUtc(startDate, noticeMonths);
  const totalNoticeDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / MS_PER_DAY));
  const remainingMs = Math.max(0, endDate.getTime() - now.getTime());
  const daysRemaining = remainingMs === 0 ? 0 : Math.ceil(remainingMs / MS_PER_DAY);

  return {
    requestedAtIso: startDate.toISOString(),
    noticeEndsAtIso: endDate.toISOString(),
    noticeMonths,
    totalNoticeDays,
    daysRemaining,
    isMaturedForSettlement: now.getTime() >= endDate.getTime(),
  };
}

export interface CapitalExitValidationResult {
  valid: boolean;
  availableCapitalForExitPkr: number;
  alreadyRequestedCapitalPkr: number;
  error?: string;
  errorUr?: string;
}

/**
 * Validates a principal/capital exit notice request against the investor's active principal capital
 * minus any already-active capital exit notices.
 */
export function validateCapitalExitRequest(params: {
  requestedCapitalPkr: number;
  activePrincipalCapitalPkr: number;
  existingExitRequests: Array<Pick<CapitalExitRequest, 'requestedCapitalPkr' | 'status'>>;
}): CapitalExitValidationResult {
  const activeCapital = Math.max(0, Math.round(Number(params.activePrincipalCapitalPkr) || 0));
  const alreadyRequested = (params.existingExitRequests || [])
    .filter((r) => r && (r.status === 'notice_active' || r.status === 'ready_for_settlement'))
    .reduce((sum, r) => sum + Math.max(0, Number(r.requestedCapitalPkr) || 0), 0);

  const availableCapitalForExitPkr = Math.max(0, activeCapital - alreadyRequested);
  const requested = Math.round(Number(params.requestedCapitalPkr) || 0);

  if (activeCapital <= 0) {
    return {
      valid: false,
      availableCapitalForExitPkr: 0,
      alreadyRequestedCapitalPkr: alreadyRequested,
      error: 'You do not have active principal capital eligible for a capital exit notice.',
      errorUr: 'آپ کے پاس سرمایہ واپسی کے نوٹس کے لیے کوئی فعال اصل سرمایہ موجود نہیں ہے۔',
    };
  }

  if (availableCapitalForExitPkr <= 0) {
    return {
      valid: false,
      availableCapitalForExitPkr: 0,
      alreadyRequestedCapitalPkr: alreadyRequested,
      error: 'Your entire active principal capital is already under an active 2-month exit notice.',
      errorUr: 'آپ کا تمام فعال سرمایہ پہلے ہی 2 ماہ کے ایگزٹ نوٹس کے تحت ہے۔',
    };
  }

  if (!Number.isFinite(requested) || requested <= 0) {
    return {
      valid: false,
      availableCapitalForExitPkr,
      alreadyRequestedCapitalPkr: alreadyRequested,
      error: 'Please enter a valid principal capital amount to exit.',
      errorUr: 'براہ کرم سرمایہ واپسی کی درست رقم درج کریں۔',
    };
  }

  const minAllowed = Math.min(MIN_CAPITAL_EXIT_PKR, availableCapitalForExitPkr);
  if (requested < minAllowed) {
    return {
      valid: false,
      availableCapitalForExitPkr,
      alreadyRequestedCapitalPkr: alreadyRequested,
      error: `Minimum capital exit notice amount is Rs. ${minAllowed.toLocaleString()}.`,
      errorUr: `سرمایہ واپسی کی کم از کم رقم ${minAllowed.toLocaleString()} روپے ہے۔`,
    };
  }

  if (requested > availableCapitalForExitPkr) {
    return {
      valid: false,
      availableCapitalForExitPkr,
      alreadyRequestedCapitalPkr: alreadyRequested,
      error: `Requested amount exceeds your available active capital (Rs. ${availableCapitalForExitPkr.toLocaleString()}).`,
      errorUr: `درخواست کردہ رقم آپ کے دستیاب فعال سرمایہ (${availableCapitalForExitPkr.toLocaleString()} روپے) سے زیادہ ہے۔`,
    };
  }

  return {
    valid: true,
    availableCapitalForExitPkr,
    alreadyRequestedCapitalPkr: alreadyRequested,
  };
}

/**
 * Computes final settlement payout at the end of the 2-month notice period.
 * Capital remains strictly subject to actual farm profit/loss accrued during the notice window
 * until settlement completes.
 */
export function calculateCapitalExitSettlement(
  requestedCapitalPkr: number,
  netPnLAdjustmentDuringNoticePkr: number = 0
): {
  requestedCapitalPkr: number;
  netPnLAdjustmentDuringNoticePkr: number;
  finalSettlementPkr: number;
} {
  const principal = Math.max(0, Math.round(Number(requestedCapitalPkr) || 0));
  const adjustment = Math.round(Number(netPnLAdjustmentDuringNoticePkr) || 0);
  const finalSettlementPkr = Math.max(0, principal + adjustment);

  return {
    requestedCapitalPkr: principal,
    netPnLAdjustmentDuringNoticePkr: adjustment,
    finalSettlementPkr,
  };
}

// ---------------- 6. PART 2: ADMIN DAILY / PERIODIC FARM RECORD & COLLECTION DISTRIBUTION ----------------

export interface DailyFarmRecordCalculation {
  aliveHensCount: number;
  naturalMortalityCount: number;
  eggsProduced: number;
  eggsSold: number;
  eggMarketPricePkr: number;
  otherFarmIncomePkr: number;
  eggSalesRevenuePkr: number;
  grossRevenuePkr: number;
  feedCostPkr: number;
  medicineVaccineCostPkr: number;
  staffSalariesPkr: number;
  otherFarmExpensesPkr: number;
  naturalMortalityLossAdjustmentPkr: number;
  totalExpensesPkr: number;
  netProfitOrLossPkr: number;
  outcome: 'profit' | 'loss' | 'breakeven';
  mudaribSharePkr: number; // 50% Pak Hen Farm (Mudarib) on Net Profit > 0; strictly Rs. 0 on Loss/Break-even
  investorPoolSharePkr: number; // 50% Investor Pool on Net Profit > 0; Rs. 0 on Loss/Break-even
  investorProfitPerAliveHenPkr: number;
  netProfitOrLossPerAliveHenPkr: number;
  netProfitOrLossPerEggPkr: number;
  investorProfitPerEggPkr: number;
  eggsProducedPerAliveHen: number;
}

/**
 * Automatically computes Gross Revenue, Total Expenses, Net Profit/Loss, per-hen/per-egg rates,
 * and 50/50 Mudarabah Shares from Admin's actual daily/periodic farm figures:
 *   Gross Revenue = (Eggs Sold * Actual Egg Market Price) + Other Farm Income
 *   Total Expenses = Feed + Medicine/Vaccines + Staff Salaries + Other Farm Expenses + Mortality Adjustment
 *   Net Profit/Loss = Gross Revenue - Total Expenses
 *   If Net Profit > 0 -> 50% Mudarib / 50% Investor Pool
 *   If Net Loss <= 0  -> Rs. 0 Mudarib share & fee, Rs. 0 profit pool (loss handled per Reserve-first Mudarabah rules)
 */
export function calculateDailyFarmRecordFinancials(
  input: Pick<
    DailyFarmRecordInput,
    | 'aliveHensCount'
    | 'naturalMortalityCount'
    | 'eggsProduced'
    | 'eggsSold'
    | 'eggMarketPricePkr'
    | 'otherFarmIncomePkr'
    | 'feedCostPkr'
    | 'medicineVaccineCostPkr'
    | 'staffSalariesPkr'
    | 'otherFarmExpensesPkr'
    | 'naturalMortalityLossAdjustmentPkr'
  >
): DailyFarmRecordCalculation {
  const aliveHensCount = Math.max(0, Math.floor(Number(input.aliveHensCount) || 0));
  const naturalMortalityCount = Math.max(0, Math.floor(Number(input.naturalMortalityCount) || 0));
  const eggsProduced = Math.max(0, Math.floor(Number(input.eggsProduced) || 0));
  const eggsSold = Math.max(0, Math.floor(Number(input.eggsSold) || 0));
  const eggMarketPricePkr = Math.max(0, Number(input.eggMarketPricePkr) || 0);
  const otherFarmIncomePkr = Math.max(0, Number(input.otherFarmIncomePkr) || 0);

  const feedCostPkr = Math.max(0, Number(input.feedCostPkr) || 0);
  const medicineVaccineCostPkr = Math.max(0, Number(input.medicineVaccineCostPkr) || 0);
  const staffSalariesPkr = Math.max(0, Number(input.staffSalariesPkr) || 0);
  const otherFarmExpensesPkr = Math.max(0, Number(input.otherFarmExpensesPkr) || 0);
  const naturalMortalityLossAdjustmentPkr = Math.max(
    0,
    Number(input.naturalMortalityLossAdjustmentPkr) || 0
  );

  const eggSalesRevenuePkr = Math.round(eggsSold * eggMarketPricePkr * 100) / 100;
  const grossRevenuePkr = Math.round((eggSalesRevenuePkr + otherFarmIncomePkr) * 100) / 100;
  const totalExpensesPkr =
    Math.round(
      (feedCostPkr +
        medicineVaccineCostPkr +
        staffSalariesPkr +
        otherFarmExpensesPkr +
        naturalMortalityLossAdjustmentPkr) *
        100
    ) / 100;

  const netProfitOrLossPkr = Math.round((grossRevenuePkr - totalExpensesPkr) * 100) / 100;
  const outcome: 'profit' | 'loss' | 'breakeven' =
    netProfitOrLossPkr > 0 ? 'profit' : netProfitOrLossPkr < 0 ? 'loss' : 'breakeven';

  let mudaribSharePkr = 0;
  let investorPoolSharePkr = 0;
  if (netProfitOrLossPkr > 0) {
    mudaribSharePkr = Math.round(netProfitOrLossPkr * MUDARIB_PROFIT_SHARE_RATIO);
    investorPoolSharePkr = Math.round(netProfitOrLossPkr - mudaribSharePkr);
  }

  const investorProfitPerAliveHenPkr =
    aliveHensCount > 0 && investorPoolSharePkr > 0
      ? Math.round((investorPoolSharePkr / aliveHensCount) * 100) / 100
      : 0;

  const netProfitOrLossPerAliveHenPkr =
    aliveHensCount > 0 ? Math.round((netProfitOrLossPkr / aliveHensCount) * 100) / 100 : 0;

  const eggDenominator = eggsSold > 0 ? eggsSold : eggsProduced;
  const netProfitOrLossPerEggPkr =
    eggDenominator > 0 ? Math.round((netProfitOrLossPkr / eggDenominator) * 100) / 100 : 0;

  const investorProfitPerEggPkr =
    eggDenominator > 0 && investorPoolSharePkr > 0
      ? Math.round((investorPoolSharePkr / eggDenominator) * 100) / 100
      : 0;

  const eggsProducedPerAliveHen =
    aliveHensCount > 0 && eggsProduced > 0
      ? Math.round((eggsProduced / aliveHensCount) * 100) / 100
      : 0;

  return {
    aliveHensCount,
    naturalMortalityCount,
    eggsProduced,
    eggsSold,
    eggMarketPricePkr,
    otherFarmIncomePkr,
    eggSalesRevenuePkr,
    grossRevenuePkr,
    feedCostPkr,
    medicineVaccineCostPkr,
    staffSalariesPkr,
    otherFarmExpensesPkr,
    naturalMortalityLossAdjustmentPkr,
    totalExpensesPkr,
    netProfitOrLossPkr,
    outcome,
    mudaribSharePkr,
    investorPoolSharePkr,
    investorProfitPerAliveHenPkr,
    netProfitOrLossPerAliveHenPkr,
    netProfitOrLossPerEggPkr,
    investorProfitPerEggPkr,
    eggsProducedPerAliveHen,
  };
}

export interface UserDailyMudarabahCollectionResult {
  hasFarmRecord: boolean;
  farmOutcome: 'profit' | 'loss' | 'breakeven' | 'pending';
  userEligibleHens: number;
  farmAliveHens: number;
  userFlockShareRatio: number; // 0..1
  eggsShare: number; // User's proportional actual eggs produced
  finalWalletCreditPkr: number; // User's proportional share of 50% Investor Pool (>0 only on Net Profit days; 0 on loss/break-even/pending)
  proportionalFarmLossPkr: number; // Transparent reporting of user's share of farm loss on loss days
  farmRecordId?: string;
  farmRecordDate?: string;
  farmEggMarketPricePkr?: number;
  farmNetProfitOrLossPkr?: number;
  farmInvestorPoolSharePkr?: number;
}

/**
 * Computes an investor's daily egg & profit share strictly from the latest Admin-recorded
 * actual DailyFarmRecord (50/50 Mudarabah — NEVER a fixed Rs. 30/egg guaranteed payout):
 * - If no farm record exists yet: returns Rs. 0 (`hasFarmRecord: false`, `farmOutcome: 'pending'`).
 * - If farm Net Profit > 0: investor receives proportional share of the 50% Investor Pool
 *   based on `userEligibleHens / max(farmAliveHens, userEligibleHens)`.
 * - If farm Net Loss <= 0: investor wallet credit is Rs. 0 (never credits fake guaranteed income on a loss day),
 *   and reports transparent proportional loss share.
 */
export function calculateUserDailyCollectionFromFarmRecord(
  userEligibleHens: number,
  latestRecord: DailyFarmRecord | null | undefined
): UserDailyMudarabahCollectionResult {
  const cleanUserHens = Math.max(0, Math.floor(Number(userEligibleHens) || 0));

  if (!latestRecord || !latestRecord.id) {
    return {
      hasFarmRecord: false,
      farmOutcome: 'pending',
      userEligibleHens: cleanUserHens,
      farmAliveHens: 0,
      userFlockShareRatio: 0,
      eggsShare: 0,
      finalWalletCreditPkr: 0,
      proportionalFarmLossPkr: 0,
    };
  }

  const recordAliveHens = Math.max(0, Math.floor(Number(latestRecord.aliveHensCount) || 0));
  const effectiveAliveHens = Math.max(recordAliveHens, cleanUserHens);

  if (cleanUserHens <= 0 || effectiveAliveHens <= 0) {
    return {
      hasFarmRecord: true,
      farmOutcome: latestRecord.outcome,
      userEligibleHens: cleanUserHens,
      farmAliveHens: recordAliveHens,
      userFlockShareRatio: 0,
      eggsShare: 0,
      finalWalletCreditPkr: 0,
      proportionalFarmLossPkr: 0,
      farmRecordId: latestRecord.id,
      farmRecordDate: latestRecord.recordDate,
      farmEggMarketPricePkr: latestRecord.eggMarketPricePkr,
      farmNetProfitOrLossPkr: latestRecord.netProfitOrLossPkr,
      farmInvestorPoolSharePkr: latestRecord.investorPoolSharePkr,
    };
  }

  const shareRatio = Math.min(1, cleanUserHens / effectiveAliveHens);
  const eggsProduced = Math.max(0, Math.floor(Number(latestRecord.eggsProduced) || 0));
  const eggsShare = Math.round(eggsProduced * shareRatio);

  if (latestRecord.netProfitOrLossPkr > 0 && latestRecord.investorPoolSharePkr > 0) {
    const rawCredit = Math.round(latestRecord.investorPoolSharePkr * shareRatio);
    const finalWalletCreditPkr = Math.min(latestRecord.investorPoolSharePkr, Math.max(0, rawCredit));
    return {
      hasFarmRecord: true,
      farmOutcome: 'profit',
      userEligibleHens: cleanUserHens,
      farmAliveHens: recordAliveHens,
      userFlockShareRatio: Math.round(shareRatio * 1000000) / 1000000,
      eggsShare,
      finalWalletCreditPkr,
      proportionalFarmLossPkr: 0,
      farmRecordId: latestRecord.id,
      farmRecordDate: latestRecord.recordDate,
      farmEggMarketPricePkr: latestRecord.eggMarketPricePkr,
      farmNetProfitOrLossPkr: latestRecord.netProfitOrLossPkr,
      farmInvestorPoolSharePkr: latestRecord.investorPoolSharePkr,
    };
  }

  const grossLoss = latestRecord.netProfitOrLossPkr < 0 ? Math.abs(latestRecord.netProfitOrLossPkr) : 0;
  const proportionalFarmLossPkr = grossLoss > 0 ? Math.round(grossLoss * shareRatio) : 0;

  return {
    hasFarmRecord: true,
    farmOutcome: latestRecord.outcome,
    userEligibleHens: cleanUserHens,
    farmAliveHens: recordAliveHens,
    userFlockShareRatio: Math.round(shareRatio * 1000000) / 1000000,
    eggsShare,
    finalWalletCreditPkr: 0,
    proportionalFarmLossPkr,
    farmRecordId: latestRecord.id,
    farmRecordDate: latestRecord.recordDate,
    farmEggMarketPricePkr: latestRecord.eggMarketPricePkr,
    farmNetProfitOrLossPkr: latestRecord.netProfitOrLossPkr,
    farmInvestorPoolSharePkr: 0,
  };
}

// ---------------- SHED-SPECIFIC FILTERING & AUTO-CREDIT ON DAILY ADMIN ENTRY ----------------

/**
 * Returns the sorted unique shed IDs where a user currently holds active hens.
 * Legacy users with activeHens > 0 and empty packages default to ['Shed-101'].
 * Users with 0 active hens return [].
 */
export function getUserAssignedShedIds(
  user: Pick<UserAccount, 'packages' | 'activeHens'> | null | undefined,
  now: Date = new Date()
): string[] {
  if (!user) return [];
  const pkgs = normalizePackagesList<PurchasedPackage>(user.packages);
  const shedTotals: Record<string, number> = {};

  for (const pkg of pkgs) {
    if (!isPackageActive(pkg, now)) continue;
    const hens = Math.max(0, Number(pkg.hens) || 0);
    if (hens <= 0) continue;
    const sid = (pkg.shedId || 'Shed-101').trim() || 'Shed-101';
    shedTotals[sid] = (shedTotals[sid] || 0) + hens;
  }

  const assigned = Object.keys(shedTotals)
    .filter((id) => shedTotals[id] > 0)
    .sort();

  if (assigned.length === 0 && pkgs.length === 0 && (Number(user.activeHens) || 0) > 0) {
    return ['Shed-101'];
  }
  return assigned;
}

/**
 * Filters a list of FarmSheds strictly to the shed(s) where the user holds active hens.
 * Never leaks unrelated sheds to an investor.
 */
export function filterShedsForUser<T extends { id: string }>(
  allSheds: T[],
  user: Pick<UserAccount, 'packages' | 'activeHens'> | null | undefined,
  now: Date = new Date()
): T[] {
  const assignedIds = getUserAssignedShedIds(user, now);
  if (assignedIds.length === 0) return [];
  const assignedSet = new Set(assignedIds);
  return (allSheds || []).filter((s) => assignedSet.has(s.id));
}

/**
 * Filters DailyFarmRecords strictly to records that apply to the user's assigned shed(s).
 * - If a record targets a specific shed (e.g. 'Shed-101'), ONLY users holding hens in 'Shed-101' see it.
 * - Records with shedId === 'ALL' or legacy records without shedId apply across all active sheds.
 */
export function filterDailyFarmRecordsForUserSheds(
  records: DailyFarmRecord[],
  assignedShedIds: string[]
): DailyFarmRecord[] {
  if (!records || records.length === 0 || !assignedShedIds || assignedShedIds.length === 0) {
    return [];
  }
  const assignedSet = new Set(assignedShedIds);
  return records
    .filter((r) => {
      if (!r || !r.id) return false;
      const sid = (r.shedId || 'ALL').trim();
      return sid === 'ALL' || assignedSet.has(sid);
    })
    .sort((a, b) => {
      const dateCmp = String(b.recordDate || '').localeCompare(String(a.recordDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''));
    });
}

export const HEAVY_MORTALITY_RATIO_THRESHOLD = 0.05; // >= 5% single-entry flock drop triggers proportional hen & capital reduction
export const HEAVY_MORTALITY_COUNT_THRESHOLD = 10; // OR >= 10 dead hens in a single shed entry
export const HEN_UNIT_CAPITAL_PKR = 1000; // Canonical capital unit per hen (Rs. 1,000)

export interface DailyAutoDistributionAllocation {
  userId: string;
  userName: string;
  userEmail: string;
  shedId: string;
  activeHensInShed: number;
  activeCapitalInShedPkr: number;
  activeDays: number;
  capitalTimeWeight: number;
  shareRatio: number; // 0..1 (strictly proportional to activeHensInShed / effectiveShedHens)
  eggsShare: number;
  walletCreditPkr: number; // > 0 on Net Profit days; 0 on Net Loss / Break-Even days
  walletDeductionPkr: number; // > 0 on Net Loss days (deducted from walletBalance first, may push wallet negative)
  walletDeltaPkr: number; // +walletCreditPkr on profit days, -walletDeductionPkr on loss days
  walletBalanceBeforePkr: number;
  walletBalanceAfterPkr: number; // Can be negative (-Rs. ...) when wallet reaches 0 or is already 0
  proportionalLossNotePkr: number; // Total transparent loss share for this date (wallet + capital)
  capitalLossDeductionPkr: number; // Principal capital deducted on heavy mortality or major uncovered loss
  hensReduced: number; // Active hens reduced proportionally in this shed on heavy mortality / major uncovered loss
  activeHensAfterInShed: number;
  capitalAdjustmentReason?: 'heavy_mortality' | 'uncovered_loss' | 'both';
}

export interface DailyAutoDistributionPlan {
  shedId: string;
  recordDate: string;
  eligibleInvestorsCount: number;
  totalEligibleHensInShed: number;
  effectiveShedHens: number;
  perHenInvestorProfitPkr: number;
  perEggInvestorProfitPkr: number;
  totalEligibleCapitalInShedPkr: number;
  totalCapitalTimeWeight: number;
  totalWalletCreditPkr: number;
  totalWalletDeductionPkr: number;
  reserveBeforePkr: number;
  reserveOffsetUsedPkr: number;
  reserveAfterPkr: number;
  investorCapitalLossPoolPkr: number;
  mudaribLiabilityPkr: number;
  heavyMortalityTriggered: boolean;
  mortalityDropRatio: number;
  totalCapitalLossDeductionPkr: number;
  totalHensReduced: number;
  allocations: DailyAutoDistributionAllocation[];
}

/**
 * Pure helper that proportionally reduces a user's active hens and active capital in a target shed
 * when heavy mortality or a major uncovered Mudarabah loss occurs.
 * - Preserves all packages in history (marks zeroed packages `status: 'settled'` instead of deleting).
 * - Never touches unrelated sheds, walletBalance, or transaction history.
 */
export function applyShedCapitalAndHenReductionToUser(
  user: Pick<UserAccount, 'packages' | 'activeHens'>,
  targetShedId: string,
  hensToReduce: number,
  capitalToReducePkr: number,
  now: Date = new Date()
): {
  updatedPackages: PurchasedPackage[];
  updatedActiveHens: number;
  actualHensReduced: number;
  actualCapitalReducedPkr: number;
} {
  const cleanShed = (targetShedId || 'ALL').trim() || 'ALL';
  const cleanHensTarget = Math.max(0, Math.floor(Number(hensToReduce) || 0));
  const cleanCapTarget = Math.max(0, Math.round(Number(capitalToReducePkr) || 0));
  const origPkgs = normalizePackagesList<PurchasedPackage>(user?.packages);

  if (cleanHensTarget <= 0 && cleanCapTarget <= 0) {
    const activeCount =
      origPkgs.length > 0
        ? origPkgs.filter((p) => isPackageActive(p, now)).reduce((s, p) => s + Math.max(0, Number(p.hens) || 0), 0)
        : Math.max(0, Math.floor(Number(user.activeHens) || 0));
    return {
      updatedPackages: origPkgs,
      updatedActiveHens: activeCount,
      actualHensReduced: 0,
      actualCapitalReducedPkr: 0,
    };
  }

  // Legacy user with empty packages array
  if (origPkgs.length === 0) {
    const legacyHens = Math.max(0, Math.floor(Number(user.activeHens) || 0));
    const canReduce = cleanShed === 'ALL' || cleanShed === 'Shed-101';
    const actualHensReduced = canReduce ? Math.min(legacyHens, cleanHensTarget) : 0;
    const actualCapitalReducedPkr = canReduce
      ? Math.min(legacyHens * HEN_UNIT_CAPITAL_PKR, Math.max(cleanCapTarget, actualHensReduced * HEN_UNIT_CAPITAL_PKR))
      : 0;
    return {
      updatedPackages: [],
      updatedActiveHens: Math.max(0, legacyHens - actualHensReduced),
      actualHensReduced,
      actualCapitalReducedPkr,
    };
  }

  let remainingHens = cleanHensTarget;
  let remainingCap = cleanCapTarget;
  let actualHensReduced = 0;
  let actualCapitalReducedPkr = 0;

  const updatedPackages: PurchasedPackage[] = origPkgs.map((pkg) => {
    if (remainingHens <= 0 && remainingCap <= 0) return pkg;
    if (!isPackageActive(pkg, now)) return pkg;
    const pkgShed = (pkg.shedId || 'Shed-101').trim() || 'Shed-101';
    if (cleanShed !== 'ALL' && pkgShed !== cleanShed) return pkg;

    const currentHens = Math.max(0, Math.floor(Number(pkg.hens) || 0));
    const currentCap = Math.max(0, Math.round(Number(pkg.purchasePrice) || currentHens * HEN_UNIT_CAPITAL_PKR));
    if (currentHens <= 0 && currentCap <= 0) return pkg;

    const unitPrice = currentHens > 0 ? currentCap / currentHens : HEN_UNIT_CAPITAL_PKR;
    const deductHens = Math.min(currentHens, remainingHens);
    const desiredCapFromHens = Math.round(deductHens * unitPrice);
    const deductCap = Math.min(
      currentCap,
      remainingCap > 0 ? Math.min(currentCap, Math.max(desiredCapFromHens, Math.min(remainingCap, currentCap))) : desiredCapFromHens
    );

    const nextHens = Math.max(0, currentHens - deductHens);
    const nextCap = nextHens === 0 ? 0 : Math.max(0, currentCap - deductCap);
    const appliedCap = Math.max(0, currentCap - nextCap);

    remainingHens = Math.max(0, remainingHens - deductHens);
    remainingCap = Math.max(0, remainingCap - appliedCap);
    actualHensReduced += deductHens;
    actualCapitalReducedPkr += appliedCap;

    return {
      ...pkg,
      hens: nextHens,
      purchasePrice: nextCap,
      active: nextHens > 0 ? pkg.active : false,
    };
  });

  const updatedActiveHens = updatedPackages
    .filter((p) => isPackageActive(p, now))
    .reduce((s, p) => s + Math.max(0, Math.floor(Number(p.hens) || 0)), 0);

  return {
    updatedPackages,
    updatedActiveHens,
    actualHensReduced,
    actualCapitalReducedPkr,
  };
}

/**
 * Calculates every eligible investor's automatic wallet credit (on Net Profit days),
 * wallet deduction & negative balance handling (on Net Loss days), and proportional
 * principal capital + active hen reduction (on heavy mortality or major uncovered losses)
 * when Admin submits/publishes a Daily Farm Entry for a specific shed (or 'ALL').
 *
 * Rules strictly enforced:
 * - Profit Day (netProfitOrLossPkr > 0): 50% Pak Hen Farm (Mudarib) / 50% Investor Pool,
 *   fairly per active hen in that shed (`effectiveShedHens = max(aliveHensCount, totalEligibleHensInShed)`).
 * - Loss Day (netProfitOrLossPkr < 0):
 *   1. If proven Mudarib negligence/breach is recorded -> 100% borne by Pak Hen Farm (`mudaribLiabilityPkr`),
 *      Rs. 0 deducted from reserve, wallet, or investor capital.
 *   2. Normal operational/mortality loss -> Rs. 0 Mudarib share/fee; first absorb from Profit Reserve.
 *      - Heavy mortality (>= 5% flock drop OR >= 10 dead hens in shed) deducts dead hens proportionally
 *        from affected investors' active hens and Active Capital in that shed (without double-counting
 *        any mortality loss adjustment already entered in expenses).
 *      - Operational loss deducts from each investor's Wallet balance FIRST.
 *      - If Wallet reaches 0 or is already 0:
 *        - Routine uncovered remainder (< 1 hen unit = Rs. 1,000) stays clearly as a negative Wallet balance (`-Rs. ...`).
 *        - Major uncovered loss (>= 1 hen unit = Rs. 1,000) deducts whole hen units from Active Capital & Active Hens,
 *          and any sub-hen remainder stays visible as a negative Wallet balance (`-Rs. ...`).
 */
export function calculateDailyAutoDistributions(
  record: DailyFarmRecord,
  investors: Array<
    Pick<
      UserAccount,
      'id' | 'fullName' | 'email' | 'role' | 'status' | 'packages' | 'activeHens' | 'capitalLossAdjustmentsTotal'
    > & { walletBalance?: number }
  >,
  now: Date = new Date(),
  currentReserveBalancePkr: number = 0
): DailyAutoDistributionPlan {
  const targetShedId = (record.shedId || 'ALL').trim() || 'ALL';
  // End-of-day cutoff for recordDate (UTC end-of-day) so any package activated on or before recordDate qualifies
  const recordEndMs = Number.isFinite(new Date(`${record.recordDate}T23:59:59.999Z`).getTime())
    ? new Date(`${record.recordDate}T23:59:59.999Z`).getTime()
    : now.getTime();
  const evalDate = new Date(Math.max(recordEndMs, now.getTime()));

  const entries: Array<{
    userId: string;
    userName: string;
    userEmail: string;
    walletBalanceBeforePkr: number;
    activeHensInShed: number;
    activeCapitalInShedPkr: number;
    activeDays: number;
    capitalTimeWeight: number;
  }> = [];

  for (const u of investors || []) {
    if (!u || u.role !== 'user') continue;
    if (u.status === 'banned' || u.status === 'suspended') continue;

    const pkgs = normalizePackagesList<PurchasedPackage>(u.packages);
    const currentWallet = Math.round((Number(u.walletBalance) || 0) * 100) / 100;

    // Legacy user without packages array: defaults to Shed-101, 1 active day minimum
    if (pkgs.length === 0) {
      const legacyHens = Math.max(0, Math.floor(Number(u.activeHens) || 0));
      if (legacyHens <= 0) continue;
      if (targetShedId !== 'ALL' && targetShedId !== 'Shed-101') continue;

      const grossCap = legacyHens * HEN_UNIT_CAPITAL_PKR;
      const lossAdj = Math.max(0, Number(u.capitalLossAdjustmentsTotal) || 0);
      const netCap = Math.max(0, grossCap - lossAdj);
      if (netCap <= 0) continue;

      entries.push({
        userId: u.id,
        userName: u.fullName || 'Investor',
        userEmail: u.email || '',
        walletBalanceBeforePkr: currentWallet,
        activeHensInShed: legacyHens,
        activeCapitalInShedPkr: netCap,
        activeDays: 1,
        capitalTimeWeight: legacyHens,
      });
      continue;
    }

    let hensInShed = 0;
    let grossCapInShed = 0;
    let weightedDaysSum = 0;

    for (const pkg of pkgs) {
      if (!isPackageActive(pkg, evalDate)) continue;
      const pkgShed = (pkg.shedId || 'Shed-101').trim() || 'Shed-101';
      if (targetShedId !== 'ALL' && pkgShed !== targetShedId) continue;

      const startTs = getPackageActivationTimestamp(pkg);
      if (!Number.isFinite(startTs) || startTs > recordEndMs) continue;

      const pkgHens = Math.max(0, Math.floor(Number(pkg.hens) || 0));
      const pkgCap = Math.max(0, Number(pkg.purchasePrice) || pkgHens * HEN_UNIT_CAPITAL_PKR);
      if (pkgHens <= 0 || pkgCap <= 0) continue;

      // Informational cumulative active days since activation (min 1 day on purchase day)
      const pkgActiveDays = Math.max(1, Math.floor((recordEndMs - startTs) / MS_PER_DAY) + 1);
      hensInShed += pkgHens;
      grossCapInShed += pkgCap;
      weightedDaysSum += pkgHens * pkgActiveDays;
    }

    if (hensInShed <= 0 || grossCapInShed <= 0) continue;

    // Account for any prior Mudarabah capital loss deductions proportionally
    const totalUserGrossCap = pkgs
      .filter((p) => isPackageActive(p, evalDate))
      .reduce((s, p) => s + Math.max(0, Number(p.purchasePrice) || (Number(p.hens) || 0) * HEN_UNIT_CAPITAL_PKR), 0);
    const totalLossAdj = Math.max(0, Number(u.capitalLossAdjustmentsTotal) || 0);
    const netScale =
      totalUserGrossCap > 0 ? Math.max(0, Math.min(1, (totalUserGrossCap - totalLossAdj) / totalUserGrossCap)) : 1;

    const netCapInShed = Math.round(grossCapInShed * netScale);
    if (netCapInShed <= 0) continue;

    const avgActiveDays = Math.max(1, Math.round((weightedDaysSum / hensInShed) * 100) / 100);

    entries.push({
      userId: u.id,
      userName: u.fullName || 'Investor',
      userEmail: u.email || '',
      walletBalanceBeforePkr: currentWallet,
      activeHensInShed: hensInShed,
      activeCapitalInShedPkr: netCapInShed,
      activeDays: avgActiveDays,
      // For a single daily entry, weight is strictly 1 day * activeHensInShed (fair per-hen parity)
      capitalTimeWeight: hensInShed,
    });
  }

  const totalEligibleHensInShed = entries.reduce((s, e) => s + e.activeHensInShed, 0);
  const totalEligibleCapitalInShedPkr = entries.reduce((s, e) => s + e.activeCapitalInShedPkr, 0);
  const recordAliveHens = Math.max(0, Math.floor(Number(record.aliveHensCount) || 0));
  const deadHensCount = Math.max(0, Math.floor(Number(record.naturalMortalityCount) || 0));

  // Heavy mortality detection: >= 5% single-entry flock drop OR >= 10 dead hens in that shed
  const preMortalityShedHens = Math.max(recordAliveHens + deadHensCount, totalEligibleHensInShed);
  const mortalityDropRatio =
    deadHensCount > 0 && preMortalityShedHens > 0
      ? Math.min(1, Math.round((deadHensCount / preMortalityShedHens) * 1000000) / 1000000)
      : 0;
  const heavyMortalityTriggered =
    record.mudaribNegligenceRecorded !== true &&
    deadHensCount > 0 &&
    (mortalityDropRatio >= HEAVY_MORTALITY_RATIO_THRESHOLD ||
      deadHensCount >= HEAVY_MORTALITY_COUNT_THRESHOLD);

  // On heavy mortality days, measure each investor's share against pre-mortality flock so proportions stay exact
  const effectiveShedHens = heavyMortalityTriggered
    ? Math.max(preMortalityShedHens, totalEligibleHensInShed)
    : Math.max(recordAliveHens, totalEligibleHensInShed);
  const totalCapitalTimeWeight = totalEligibleHensInShed;

  const isProfitDay = record.netProfitOrLossPkr > 0 && record.investorPoolSharePkr > 0;
  const investorPool = isProfitDay ? Math.round(record.investorPoolSharePkr) : 0;
  const grossLoss =
    record.netProfitOrLossPkr < 0 ? Math.round(Math.abs(record.netProfitOrLossPkr) * 100) / 100 : 0;
  const totalEggsProduced = Math.max(0, Math.floor(Number(record.eggsProduced) || 0));
  const totalEggsSold = Math.max(0, Math.floor(Number(record.eggsSold) || 0));
  const eggDenominator = totalEggsSold > 0 ? totalEggsSold : totalEggsProduced;

  const perHenInvestorProfitPkr =
    isProfitDay && effectiveShedHens > 0
      ? Math.round((investorPool / effectiveShedHens) * 100) / 100
      : 0;
  const perEggInvestorProfitPkr =
    isProfitDay && eggDenominator > 0
      ? Math.round((investorPool / eggDenominator) * 100) / 100
      : 0;

  // Loss absorption waterfall:
  // 1) Proven Mudarib negligence -> 100% Mudarib liability (Rs. 0 from reserve, wallet, or investor capital)
  // 2) Normal loss -> Reserve absorbs first; remainder split into heavy mortality capital reduction + operational wallet/capital deduction
  const reserveBeforePkr = Math.round(Math.max(0, Number(currentReserveBalancePkr) || 0) * 100) / 100;
  let reserveOffsetUsedPkr = 0;
  let reserveAfterPkr = reserveBeforePkr;
  let postReserveLossPoolPkr = 0;
  let mudaribLiabilityPkr = 0;

  if (grossLoss > 0) {
    if (record.mudaribNegligenceRecorded === true) {
      mudaribLiabilityPkr = grossLoss;
      reserveOffsetUsedPkr = 0;
      reserveAfterPkr = reserveBeforePkr;
      postReserveLossPoolPkr = 0;
    } else {
      reserveOffsetUsedPkr = Math.round(Math.min(reserveBeforePkr, grossLoss) * 100) / 100;
      reserveAfterPkr = Math.round(Math.max(0, reserveBeforePkr - reserveOffsetUsedPkr) * 100) / 100;
      postReserveLossPoolPkr = Math.round(Math.max(0, grossLoss - reserveOffsetUsedPkr) * 100) / 100;
    }
  }

  // Avoid double-charging mortality loss adjustment when heavy mortality already reduces principal capital & hens
  const recordedMortalityAdj = Math.max(0, Number(record.naturalMortalityLossAdjustmentPkr) || 0);
  const operationalLossPoolPkr = heavyMortalityTriggered
    ? Math.max(0, Math.round((postReserveLossPoolPkr - Math.min(postReserveLossPoolPkr, recordedMortalityAdj)) * 100) / 100)
    : postReserveLossPoolPkr;

  const isFullyInvestorOwnedShed =
    totalEligibleHensInShed > 0 &&
    totalEligibleHensInShed >= (heavyMortalityTriggered ? preMortalityShedHens : recordAliveHens);

  const rawRows = entries.map((entry) => {
    const henShareRatio = effectiveShedHens > 0 ? entry.activeHensInShed / effectiveShedHens : 0;
    const eggsShare = Math.round(totalEggsProduced * henShareRatio);
    const exactCredit = isProfitDay ? investorPool * henShareRatio : 0;
    const baseWalletCreditPkr = isProfitDay
      ? isFullyInvestorOwnedShed
        ? Math.floor(exactCredit)
        : Math.round(exactCredit)
      : 0;
    const fractionalPart = isProfitDay ? exactCredit - Math.floor(exactCredit) : 0;

    // 1. Heavy mortality proportional hen & principal capital reduction
    const avgHenPrice =
      entry.activeHensInShed > 0
        ? entry.activeCapitalInShedPkr / entry.activeHensInShed
        : HEN_UNIT_CAPITAL_PKR;
    const mortalityHensReduced = heavyMortalityTriggered
      ? Math.min(entry.activeHensInShed, Math.round(entry.activeHensInShed * mortalityDropRatio))
      : 0;
    const mortalityCapReductionPkr =
      mortalityHensReduced > 0
        ? Math.min(entry.activeCapitalInShedPkr, Math.round(mortalityHensReduced * avgHenPrice))
        : 0;

    // 2. Operational net loss deduction: Wallet FIRST -> major uncovered loss (>= 1 hen unit) to Principal Capital -> remainder as negative Wallet balance
    const userOperationalLossPkr =
      operationalLossPoolPkr > 0 && record.mudaribNegligenceRecorded !== true
        ? Math.round(operationalLossPoolPkr * henShareRatio)
        : 0;

    let walletDeductionPkr = 0;
    let uncoveredHensReduced = 0;
    let uncoveredCapReductionPkr = 0;

    if (userOperationalLossPkr > 0) {
      const positiveWalletAvailable = Math.max(0, entry.walletBalanceBeforePkr);
      const coveredByPositiveWallet = Math.min(positiveWalletAvailable, userOperationalLossPkr);
      const uncoveredOperationalLoss = Math.max(0, userOperationalLossPkr - coveredByPositiveWallet);

      const remainingHensAfterMortality = Math.max(0, entry.activeHensInShed - mortalityHensReduced);
      const remainingCapAfterMortality = Math.max(
        0,
        entry.activeCapitalInShedPkr - mortalityCapReductionPkr
      );
      const unitHenCap =
        remainingHensAfterMortality > 0
          ? Math.max(1, Math.round(remainingCapAfterMortality / remainingHensAfterMortality))
          : HEN_UNIT_CAPITAL_PKR;

      if (uncoveredOperationalLoss >= unitHenCap && remainingHensAfterMortality > 0) {
        uncoveredHensReduced = Math.min(
          remainingHensAfterMortality,
          Math.floor(uncoveredOperationalLoss / unitHenCap)
        );
        uncoveredCapReductionPkr = Math.min(
          remainingCapAfterMortality,
          uncoveredHensReduced * unitHenCap
        );
        const negativeWalletRemainder = Math.max(
          0,
          uncoveredOperationalLoss - uncoveredCapReductionPkr
        );
        walletDeductionPkr = coveredByPositiveWallet + negativeWalletRemainder;
      } else {
        // Routine loss day: deduct directly from wallet (pushes wallet negative if balance hits 0 or is already 0)
        walletDeductionPkr = userOperationalLossPkr;
      }
    }

    const hensReduced = Math.min(entry.activeHensInShed, mortalityHensReduced + uncoveredHensReduced);
    const activeHensAfterInShed = Math.max(0, entry.activeHensInShed - hensReduced);
    const capitalLossDeductionPkr = Math.min(
      entry.activeCapitalInShedPkr,
      mortalityCapReductionPkr + uncoveredCapReductionPkr
    );
    const capitalAdjustmentReason: 'heavy_mortality' | 'uncovered_loss' | 'both' | undefined =
      mortalityCapReductionPkr > 0 && uncoveredCapReductionPkr > 0
        ? 'both'
        : mortalityCapReductionPkr > 0
        ? 'heavy_mortality'
        : uncoveredCapReductionPkr > 0
        ? 'uncovered_loss'
        : undefined;

    const totalUserLossImpact = walletDeductionPkr + capitalLossDeductionPkr;
    const proportionalLossNotePkr =
      record.mudaribNegligenceRecorded === true
        ? 0
        : Math.max(
            grossLoss > 0 ? Math.round(grossLoss * henShareRatio) : 0,
            totalUserLossImpact
          );

    const walletDeltaPkr = baseWalletCreditPkr > 0 ? baseWalletCreditPkr : -walletDeductionPkr;
    const walletBalanceAfterPkr =
      Math.round((entry.walletBalanceBeforePkr + walletDeltaPkr) * 100) / 100;

    return {
      fractionalPart,
      allocation: {
        userId: entry.userId,
        userName: entry.userName,
        userEmail: entry.userEmail,
        shedId: targetShedId,
        activeHensInShed: entry.activeHensInShed,
        activeCapitalInShedPkr: entry.activeCapitalInShedPkr,
        activeDays: entry.activeDays,
        capitalTimeWeight: entry.capitalTimeWeight,
        shareRatio: Math.round(henShareRatio * 1000000) / 1000000,
        eggsShare,
        walletCreditPkr: baseWalletCreditPkr,
        walletDeductionPkr,
        walletDeltaPkr,
        walletBalanceBeforePkr: entry.walletBalanceBeforePkr,
        walletBalanceAfterPkr,
        proportionalLossNotePkr,
        capitalLossDeductionPkr,
        hensReduced,
        activeHensAfterInShed,
        capitalAdjustmentReason,
      } as DailyAutoDistributionAllocation,
    };
  });

  const allocations: DailyAutoDistributionAllocation[] = rawRows.map((r) => r.allocation);

  if (isProfitDay && allocations.length > 0 && investorPool > 0) {
    if (isFullyInvestorOwnedShed) {
      // Distribute integer remainder deterministically (largest fractional part first, then largest hen count)
      const allocatedSum = allocations.reduce((s, a) => s + a.walletCreditPkr, 0);
      let remainder = Math.max(0, investorPool - allocatedSum);
      const sortedIndices = rawRows
        .map((r, idx) => ({
          idx,
          frac: r.fractionalPart,
          hens: r.allocation.activeHensInShed,
          userId: r.allocation.userId,
        }))
        .sort((a, b) => b.frac - a.frac || b.hens - a.hens || a.userId.localeCompare(b.userId));
      for (let i = 0; i < sortedIndices.length && remainder > 0; i++) {
        const target = allocations[sortedIndices[i].idx];
        target.walletCreditPkr += 1;
        target.walletDeltaPkr = target.walletCreditPkr;
        target.walletBalanceAfterPkr =
          Math.round((target.walletBalanceBeforePkr + target.walletDeltaPkr) * 100) / 100;
        remainder -= 1;
      }
    } else {
      // Partial investor ownership of shed: cap total so rounding never exceeds investorPool
      const allocatedSum = allocations.reduce((s, a) => s + a.walletCreditPkr, 0);
      if (allocatedSum > investorPool) {
        let excess = allocatedSum - investorPool;
        const sortedIndices = rawRows
          .map((r, idx) => ({ idx, frac: r.fractionalPart, hens: r.allocation.activeHensInShed }))
          .sort((a, b) => a.frac - b.frac || a.hens - b.hens);
        for (let i = 0; i < sortedIndices.length && excess > 0; i++) {
          const target = allocations[sortedIndices[i].idx];
          if (target.walletCreditPkr > 0) {
            target.walletCreditPkr -= 1;
            target.walletDeltaPkr = target.walletCreditPkr;
            target.walletBalanceAfterPkr =
              Math.round((target.walletBalanceBeforePkr + target.walletDeltaPkr) * 100) / 100;
            excess -= 1;
          }
        }
      }
    }
  }

  const totalWalletCreditPkr = allocations.reduce((s, a) => s + a.walletCreditPkr, 0);
  const totalWalletDeductionPkr = allocations.reduce((s, a) => s + a.walletDeductionPkr, 0);
  const totalCapitalLossDeductionPkr = allocations.reduce((s, a) => s + a.capitalLossDeductionPkr, 0);
  const totalHensReduced = allocations.reduce((s, a) => s + a.hensReduced, 0);

  return {
    shedId: targetShedId,
    recordDate: record.recordDate,
    eligibleInvestorsCount: allocations.length,
    totalEligibleHensInShed,
    effectiveShedHens,
    perHenInvestorProfitPkr,
    perEggInvestorProfitPkr,
    totalEligibleCapitalInShedPkr,
    totalCapitalTimeWeight,
    totalWalletCreditPkr,
    totalWalletDeductionPkr,
    reserveBeforePkr,
    reserveOffsetUsedPkr,
    reserveAfterPkr,
    investorCapitalLossPoolPkr: postReserveLossPoolPkr,
    mudaribLiabilityPkr,
    heavyMortalityTriggered,
    mortalityDropRatio,
    totalCapitalLossDeductionPkr,
    totalHensReduced,
    allocations,
  };
}

// ---------------- SHED-WISE & BACKDATED VALIDATION + DATE-WISE USER GRAPH BUILDER ----------------

export const FARM_SHED_IDS = [
  'Shed-101',
  'Shed-102',
  'Shed-103',
  'Shed-104',
  'Shed-105',
] as const;

export type FarmShedId = (typeof FARM_SHED_IDS)[number];

export function isValidFarmShedId(shedId: string | undefined | null): shedId is FarmShedId {
  if (!shedId) return false;
  return (FARM_SHED_IDS as readonly string[]).includes(shedId.trim());
}

export interface DailyFarmEntryTargetValidation {
  valid: boolean;
  shedId?: FarmShedId;
  recordDate?: string;
  errorEn?: string;
  errorUr?: string;
}

/**
 * Validates that a Daily Farm Entry targets one of the 5 mandatory sheds (Shed-101 to Shed-105)
 * and specifies any valid past or current YYYY-MM-DD date (backdated catch-up allowed; future dates blocked).
 */
export function validateDailyFarmEntryTarget(
  shedId: string | undefined | null,
  recordDate: string | undefined | null,
  todayStr: string = new Date().toISOString().slice(0, 10)
): DailyFarmEntryTargetValidation {
  const cleanShed = (shedId || '').trim();
  if (!isValidFarmShedId(cleanShed)) {
    return {
      valid: false,
      errorEn: 'Please select a valid Shed (Shed 101 to Shed 105).',
      errorUr: 'براہ کرم درست شیڈ منتخب کریں (شیڈ 101 تا شیڈ 105)۔',
    };
  }

  const cleanDate = (recordDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return {
      valid: false,
      errorEn: 'Please select a valid date (YYYY-MM-DD).',
      errorUr: 'براہ کرم درست تاریخ منتخب کریں۔',
    };
  }

  const parsed = new Date(`${cleanDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== cleanDate) {
    return {
      valid: false,
      errorEn: 'The selected date is invalid.',
      errorUr: 'منتخب کردہ تاریخ درست نہیں ہے۔',
    };
  }

  const cleanToday = (todayStr || new Date().toISOString().slice(0, 10)).trim().slice(0, 10);
  if (cleanDate > cleanToday) {
    return {
      valid: false,
      errorEn: `Future dates are not allowed. You can submit today (${cleanToday}) or any past date for catch-up entry.`,
      errorUr: `مستقبل کی تاریخ کی اجازت نہیں ہے۔ آپ آج (${cleanToday}) یا کسی بھی گزشتہ تاریخ کا ریکارڈ درج کر سکتے ہیں۔`,
    };
  }

  return {
    valid: true,
    shedId: cleanShed,
    recordDate: cleanDate,
  };
}

export interface UserDateWisePoint {
  date: string; // Canonical YYYY-MM-DD record date (never overwritten by submit timestamp)
  shedIds: string[];
  walletCreditPkr: number; // Credited profit for this date
  walletDeductionPkr: number; // Deducted from wallet on a loss date
  capitalLossDeductionPkr: number; // Principal capital deducted on heavy mortality / major uncovered loss
  hensReduced: number; // Active hens reduced proportionally on heavy mortality / major uncovered loss
  lossNotePkr: number; // Total loss share displayed as -Rs. ... on loss dates
  netSharePkr: number; // Positive on profit day, negative on loss day, 0 on break-even
  eggsShare: number;
  hensCount: number;
  eggMarketPricePkr?: number;
  farmNetProfitOrLossPkr?: number;
  outcome: 'profit' | 'loss' | 'breakeven';
  autoCredited: boolean;
  entriesCount: number;
}

export interface UserDateWisePerformanceSummary {
  chronologicalPoints: UserDateWisePoint[]; // Ascending by date (e.g., Date 11 -> Date 15) for graphs
  descendingPoints: UserDateWisePoint[]; // Descending by date (newest first) for breakdown list
  totalWalletCreditedPkr: number;
  totalLossNotesPkr: number;
  totalEggsShare: number;
  profitDaysCount: number;
  lossDaysCount: number;
  breakevenDaysCount: number;
  maxAbsAmountPkr: number;
}

/**
 * Resolves the canonical calendar date (YYYY-MM-DD) for a collection/distribution record.
 * Always prioritizes `dailyFarmRecordDate` and `date` over `timestamp` so multiple backdated
 * entries submitted on the same day (e.g. Dates 11..15 submitted on Day 15) stay strictly on their own dates.
 */
export function resolveCollectionRecordDate(
  record: Pick<EggCollectionRecord, 'dailyFarmRecordDate' | 'date' | 'timestamp'>
): string {
  const fromFarmDate = (record.dailyFarmRecordDate || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromFarmDate)) return fromFarmDate;

  const fromDate = (record.date || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) return fromDate;

  const fromTs = (record.timestamp || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromTs)) return fromTs;

  return new Date().toISOString().slice(0, 10);
}

/**
 * Builds a clean, shed-filtered, date-wise performance series & summary for User Dashboard / Ledger graphs.
 * - Filters strictly to the user's assigned shed(s) when `record.shedId` is set (preserves legacy records without shedId).
 * - Aggregates multi-shed credits/losses on the same calendar date into one clean date point while keeping every shed badge visible.
 * - Never generates synthetic/fabricated points for dates without a submitted Daily Farm Entry.
 */
export function buildUserDateWisePerformance(
  collections: EggCollectionRecord[],
  assignedShedIds: string[] = [],
  maxDays: number = 14
): UserDateWisePerformanceSummary {
  const safeAssigned = Array.isArray(assignedShedIds) ? assignedShedIds : [];
  const safeCollections = Array.isArray(collections) ? collections : [];
  const assignedSet = new Set(safeAssigned.map((s) => String(s || '').trim()).filter(Boolean));
  const byDate = new Map<
    string,
    {
      date: string;
      shedSet: Set<string>;
      walletCreditPkr: number;
      walletDeductionPkr: number;
      capitalLossDeductionPkr: number;
      hensReduced: number;
      lossNotePkr: number;
      eggsShare: number;
      hensCount: number;
      eggMarketPricePkr?: number;
      farmNetProfitOrLossPkr?: number;
      hasProfitOutcome: boolean;
      hasLossOutcome: boolean;
      autoCredited: boolean;
      entriesCount: number;
    }
  >();

  for (const col of safeCollections) {
    if (!col) continue;
    const sid = String(col.shedId || '').trim();
    // If record is shed-scoped and user has assigned sheds, strictly filter out unrelated sheds
    if (sid && sid !== 'ALL' && assignedSet.size > 0 && !assignedSet.has(sid)) {
      continue;
    }

    const dateKey = resolveCollectionRecordDate(col);
    const existing = byDate.get(dateKey) || {
      date: dateKey,
      shedSet: new Set<string>(),
      walletCreditPkr: 0,
      walletDeductionPkr: 0,
      capitalLossDeductionPkr: 0,
      hensReduced: 0,
      lossNotePkr: 0,
      eggsShare: 0,
      hensCount: 0,
      eggMarketPricePkr: undefined,
      farmNetProfitOrLossPkr: undefined,
      hasProfitOutcome: false,
      hasLossOutcome: false,
      autoCredited: false,
      entriesCount: 0,
    };

    if (sid) existing.shedSet.add(sid);
    const cash = Math.max(0, Number(col.cashEarned ?? col.finalCredit) || 0);
    const wDed = Math.max(0, Number(col.walletDeductionPkr) || 0);
    const capDed = Math.max(0, Number(col.capitalLossDeductionPkr) || 0);
    const hRed = Math.max(0, Math.floor(Number(col.hensReduced) || 0));
    const loss = Math.max(0, Number(col.shedLossDeduction) || 0, wDed + capDed);

    existing.walletCreditPkr += cash;
    existing.walletDeductionPkr += wDed;
    existing.capitalLossDeductionPkr += capDed;
    existing.hensReduced += hRed;
    existing.lossNotePkr += loss;
    existing.eggsShare += Math.max(0, Number(col.eggsCollected) || 0);
    existing.hensCount = Math.max(existing.hensCount, Math.max(0, Number(col.hensCount) || 0));
    if (typeof col.farmEggMarketPricePkr === 'number' && col.farmEggMarketPricePkr > 0) {
      existing.eggMarketPricePkr = col.farmEggMarketPricePkr;
    }
    if (typeof col.farmNetProfitOrLossPkr === 'number') {
      existing.farmNetProfitOrLossPkr =
        (existing.farmNetProfitOrLossPkr || 0) + col.farmNetProfitOrLossPkr;
    }
    if (col.farmOutcome === 'profit' || cash > 0) existing.hasProfitOutcome = true;
    if (col.farmOutcome === 'loss' || (cash === 0 && (loss > 0 || hRed > 0))) {
      existing.hasLossOutcome = true;
    }
    if (col.autoCredited) existing.autoCredited = true;
    existing.entriesCount += 1;

    byDate.set(dateKey, existing);
  }

  const allPoints: UserDateWisePoint[] = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => {
      const outcome: 'profit' | 'loss' | 'breakeven' =
        item.walletCreditPkr > 0 && item.lossNotePkr === 0
          ? 'profit'
          : item.walletCreditPkr > item.lossNotePkr
          ? 'profit'
          : item.hasLossOutcome || item.lossNotePkr > 0 || item.hensReduced > 0
          ? 'loss'
          : 'breakeven';
      const netSharePkr =
        outcome === 'profit'
          ? Math.round(item.walletCreditPkr - item.lossNotePkr)
          : outcome === 'loss'
          ? -Math.round(Math.max(item.lossNotePkr - item.walletCreditPkr, 0))
          : 0;

      return {
        date: item.date,
        shedIds: Array.from(item.shedSet).sort(),
        walletCreditPkr: Math.round(item.walletCreditPkr),
        walletDeductionPkr: Math.round(item.walletDeductionPkr),
        capitalLossDeductionPkr: Math.round(item.capitalLossDeductionPkr),
        hensReduced: item.hensReduced,
        lossNotePkr: Math.round(item.lossNotePkr),
        netSharePkr,
        eggsShare: Math.round(item.eggsShare),
        hensCount: item.hensCount,
        eggMarketPricePkr: item.eggMarketPricePkr,
        farmNetProfitOrLossPkr: item.farmNetProfitOrLossPkr,
        outcome,
        autoCredited: item.autoCredited,
        entriesCount: item.entriesCount,
      };
    });

  const safeLimit = Math.max(1, Math.floor(maxDays || 14));
  const chronologicalPoints = allPoints.slice(-safeLimit);
  const descendingPoints = [...chronologicalPoints].reverse();

  let totalWalletCreditedPkr = 0;
  let totalLossNotesPkr = 0;
  let totalEggsShare = 0;
  let profitDaysCount = 0;
  let lossDaysCount = 0;
  let breakevenDaysCount = 0;
  let maxAbsAmountPkr = 0;

  for (const pt of chronologicalPoints) {
    totalWalletCreditedPkr += pt.walletCreditPkr;
    totalLossNotesPkr += pt.lossNotePkr;
    totalEggsShare += pt.eggsShare;
    if (pt.outcome === 'profit') profitDaysCount += 1;
    else if (pt.outcome === 'loss') lossDaysCount += 1;
    else breakevenDaysCount += 1;
    maxAbsAmountPkr = Math.max(maxAbsAmountPkr, Math.abs(pt.netSharePkr), pt.walletCreditPkr, pt.lossNotePkr);
  }

  return {
    chronologicalPoints,
    descendingPoints,
    totalWalletCreditedPkr,
    totalLossNotesPkr,
    totalEggsShare,
    profitDaysCount,
    lossDaysCount,
    breakevenDaysCount,
    maxAbsAmountPkr,
  };
}

/**
 * Returns a map of shedId -> active hens count for a user.
 * Legacy users with activeHens > 0 and empty packages map to { 'Shed-101': activeHens }.
 */
export function getUserActiveHensByShed(
  user: Pick<UserAccount, 'packages' | 'activeHens'> | null | undefined,
  now: Date = new Date()
): Record<string, number> {
  const result: Record<string, number> = {};
  if (!user) return result;
  const pkgs = normalizePackagesList<PurchasedPackage>(user.packages);

  for (const pkg of pkgs) {
    if (!pkg || !isPackageActive(pkg, now)) continue;
    const hens = Math.max(0, Math.floor(Number(pkg.hens) || 0));
    if (hens <= 0) continue;
    const sid = String(pkg.shedId || 'Shed-101').trim() || 'Shed-101';
    result[sid] = (result[sid] || 0) + hens;
  }

  if (Object.keys(result).length === 0 && pkgs.length === 0) {
    const legacy = Math.max(0, Math.floor(Number(user.activeHens) || 0));
    if (legacy > 0) result['Shed-101'] = legacy;
  }
  return result;
}

export interface UserLatestFarmShareSummary {
  hasEntry: boolean;
  date?: string; // Most recent submitted YYYY-MM-DD entry date for this user's shed(s)
  shedIds: string[];
  outcome: 'profit' | 'loss' | 'breakeven' | 'pending';
  walletCreditPkr: number;
  lossNotePkr: number;
  netSharePkr: number;
  eggsShare: number;
  hensCount: number;
  source: 'collection' | 'farm_record' | 'none';
}

/**
 * Resolves the investor's "Latest Farm Share" strictly from the most recent submitted entry date
 * across their shed-filtered collection credits and shed-filtered daily farm records.
 * - Ensures backdated entries submitted later never overwrite a newer calendar date.
 * - Guarantees shed-scoped per-hen accuracy when falling back to a DailyFarmRecord.
 */
export function resolveUserLatestFarmShare(
  user: Pick<UserAccount, 'packages' | 'activeHens'> | null | undefined,
  collections: EggCollectionRecord[],
  dailyFarmRecords: DailyFarmRecord[],
  now: Date = new Date()
): UserLatestFarmShareSummary {
  const assignedShedIds = getUserAssignedShedIds(user, now);
  const hensByShed = getUserActiveHensByShed(user, now);
  const totalUserHens = Object.values(hensByShed).reduce((s, h) => s + h, 0);

  const safeCollections = Array.isArray(collections) ? collections : [];
  const safeRecords = Array.isArray(dailyFarmRecords) ? dailyFarmRecords : [];
  const dateWise = buildUserDateWisePerformance(safeCollections, assignedShedIds, 30);
  const latestPoint = dateWise.descendingPoints[0];

  const userFarmRecords = filterDailyFarmRecordsForUserSheds(safeRecords, assignedShedIds);
  const latestRecord = userFarmRecords[0];

  if (latestPoint && (!latestRecord || String(latestPoint.date || '') >= String(latestRecord.recordDate || ''))) {
    return {
      hasEntry: true,
      date: latestPoint.date,
      shedIds: latestPoint.shedIds.length > 0 ? latestPoint.shedIds : assignedShedIds,
      outcome: latestPoint.outcome,
      walletCreditPkr: latestPoint.walletCreditPkr,
      lossNotePkr: latestPoint.lossNotePkr,
      netSharePkr: latestPoint.netSharePkr,
      eggsShare: latestPoint.eggsShare,
      hensCount: latestPoint.hensCount || totalUserHens,
      source: 'collection',
    };
  }

  if (latestRecord) {
    const sid = (latestRecord.shedId || 'ALL').trim() || 'ALL';
    const hensInShed = sid === 'ALL' ? totalUserHens : hensByShed[sid] || 0;
    const calc = calculateUserDailyCollectionFromFarmRecord(hensInShed, latestRecord);
    return {
      hasEntry: true,
      date: latestRecord.recordDate,
      shedIds: sid === 'ALL' ? assignedShedIds : [sid],
      outcome: latestRecord.outcome,
      walletCreditPkr: calc.finalWalletCreditPkr,
      lossNotePkr: calc.proportionalFarmLossPkr,
      netSharePkr:
        calc.finalWalletCreditPkr > 0
          ? calc.finalWalletCreditPkr
          : calc.proportionalFarmLossPkr > 0
          ? -calc.proportionalFarmLossPkr
          : 0,
      eggsShare: calc.eggsShare,
      hensCount: hensInShed,
      source: 'farm_record',
    };
  }

  return {
    hasEntry: false,
    shedIds: assignedShedIds,
    outcome: 'pending',
    walletCreditPkr: 0,
    lossNotePkr: 0,
    netSharePkr: 0,
    eggsShare: 0,
    hensCount: totalUserHens,
    source: 'none',
  };
}

// ---------------- PART 3: MUDARABAH AGREEMENT & USER / ADMIN TRANSPARENCY LEDGER ----------------

export function hasAcceptedCurrentMudarabahAgreement(
  user: Pick<UserAccount, 'mudarabahAgreementAcceptedAt' | 'mudarabahAgreementVersion'> | null | undefined,
  requiredVersion: string = MUDARABAH_AGREEMENT_VERSION
): boolean {
  if (!user) return false;
  return (
    Boolean(user.mudarabahAgreementAcceptedAt) &&
    user.mudarabahAgreementVersion === requiredVersion
  );
}

export type UnifiedTransactionKind =
  | 'package_order'
  | 'daily_collection'
  | 'mudarabah_period'
  | 'withdrawal'
  | 'capital_exit';

export interface UserUnifiedTransaction {
  id: string;
  kind: UnifiedTransactionKind;
  timestamp: string;
  titleEn: string;
  titleUr: string;
  subtitleEn: string;
  subtitleUr: string;
  amountPkr: number; // positive = inflow/profit/capital, negative = outflow/loss/withdrawal
  status: string;
}

export interface UserMudarabahPeriodEntry {
  periodId: string;
  periodLabel: string;
  settledAt: string;
  outcome: 'profit' | 'loss' | 'breakeven';
  capitalPkr: number;
  activeDays: number;
  sharePercent: number;
  netWalletChangePkr: number;
  netCapitalLossPkr: number;
  mudaribNegligenceRecorded?: boolean;
}

export interface UserTransparencySummary {
  activeHens: number;
  activeCapitalPkr: number;
  totalHistoricalCapitalPkr: number;
  capitalLossAdjustmentsPkr: number;
  netEffectiveCapitalPkr: number;
  activeDurationDays: number;
  capitalDaysWeight: number;
  estimatedPoolSharePercent: number;
  walletBalancePkr: number;
  totalDailyCollectionsProfitPkr: number;
  totalMudarabahPeriodProfitPkr: number;
  totalMudarabahPeriodLossPkr: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsPkr: number;
  paidWithdrawalsPkr: number;
  pendingCapitalExitsCount: number;
  pendingCapitalExitsPkr: number;
  settledCapitalExitsPkr: number;
  agreementAccepted: boolean;
  agreementAcceptedAt?: string;
  agreementVersion?: string;
  userPeriodHistory: UserMudarabahPeriodEntry[];
  unifiedTransactions: UserUnifiedTransaction[];
}

/**
 * Builds a complete, read-only User Transparency Ledger summary strictly preserving
 * all legacy packages, collections, orders, withdrawals, Mudarabah periods, and capital exits.
 */
export function buildUserTransparencySummary(
  user: UserAccount,
  data: {
    collections?: EggCollectionRecord[];
    withdrawals?: WithdrawalRequest[];
    orders?: HenOrder[];
    mudarabahPeriods?: MudarabahPeriodRecord[];
    capitalExits?: CapitalExitRequest[];
    latestFarmRecord?: DailyFarmRecord | null;
    totalFarmAliveHens?: number;
  },
  now: Date = new Date()
): UserTransparencySummary {
  const collections = Array.isArray(data?.collections) ? data.collections.filter(Boolean) : [];
  const withdrawals = Array.isArray(data?.withdrawals) ? data.withdrawals.filter(Boolean) : [];
  const orders = Array.isArray(data?.orders) ? data.orders.filter(Boolean) : [];
  const mudarabahPeriods = Array.isArray(data?.mudarabahPeriods) ? data.mudarabahPeriods.filter(Boolean) : [];
  const capitalExits = Array.isArray(data?.capitalExits) ? data.capitalExits.filter(Boolean) : [];

  const allPackages = Array.isArray(user?.packages) ? user.packages.filter(Boolean) : [];
  const activePackages = allPackages.filter((pkg) => isPackageActive(pkg, now));
  const activeHensFromPkgs = activePackages.reduce(
    (sum, pkg) => sum + (Number.isFinite(Number(pkg.hens)) ? Math.max(0, Number(pkg.hens)) : 0),
    0
  );
  const activeHens =
    allPackages.length > 0 ? activeHensFromPkgs : Math.max(0, Number(user.activeHens) || 0);

  const activeCapitalFromPkgs = activePackages.reduce((sum, pkg) => {
    const price = Number(pkg.purchasePrice);
    const hens = Number(pkg.hens) || 0;
    return sum + (Number.isFinite(price) && price > 0 ? price : hens * 1000);
  }, 0);
  const activeCapitalPkr =
    activeCapitalFromPkgs > 0 ? activeCapitalFromPkgs : activeHens * 1000;

  const totalHistoricalCapitalPkr =
    allPackages.length > 0
      ? allPackages.reduce((sum, pkg) => {
          const price = Number(pkg.purchasePrice);
          const hens = Number(pkg.hens) || 0;
          return sum + (Number.isFinite(price) && price > 0 ? price : hens * 1000);
        }, 0)
      : activeCapitalPkr;

  const capitalLossAdjustmentsPkr = Math.max(0, Number(user.capitalLossAdjustmentsTotal) || 0);
  const netEffectiveCapitalPkr = Math.max(0, activeCapitalPkr - capitalLossAdjustmentsPkr);

  // Active duration & capital-days weightage (strictly from package activation date, never accountCreatedAt)
  let maxActiveDurationDays = 0;
  let capitalDaysWeight = 0;
  const nowMs = now.getTime();
  for (const pkg of activePackages) {
    const startIso = getPackageActivationTimestamp(pkg);
    const startMs = startIso ? new Date(startIso).getTime() : NaN;
    if (Number.isFinite(startMs) && startMs <= nowMs) {
      const days = Math.max(1, Math.floor((nowMs - startMs) / MS_PER_DAY) + 1);
      if (days > maxActiveDurationDays) maxActiveDurationDays = days;
      const pkgCap =
        Number.isFinite(Number(pkg.purchasePrice)) && Number(pkg.purchasePrice) > 0
          ? Number(pkg.purchasePrice)
          : (Number(pkg.hens) || 0) * 1000;
      capitalDaysWeight += pkgCap * days;
    }
  }
  if (activePackages.length === 0 && activeHens > 0) {
    maxActiveDurationDays = 1;
    capitalDaysWeight = activeCapitalPkr;
  }

  // Extract user's historical Mudarabah period allocations
  const userPeriodHistory: UserMudarabahPeriodEntry[] = [];
  let totalMudarabahPeriodProfitPkr = 0;
  let totalMudarabahPeriodLossPkr = 0;

  for (const period of mudarabahPeriods) {
    const alloc = (period.allocations || []).find((a) => a.userId === user.id);
    if (!alloc) continue;
    const profit = Math.max(0, Number(alloc.profitCreditPkr) || 0);
    const loss = Math.max(0, Number(alloc.capitalLossDeductionPkr) || 0);
    totalMudarabahPeriodProfitPkr += profit;
    totalMudarabahPeriodLossPkr += loss;
    userPeriodHistory.push({
      periodId: period.id,
      periodLabel: period.periodLabel,
      settledAt: period.settledAt || period.periodEnd,
      outcome: period.outcome,
      capitalPkr: Number(alloc.activeCapitalPkr) || 0,
      activeDays: Number(alloc.activeDaysInPeriod) || 0,
      sharePercent: Math.round((Number(alloc.shareRatio) || 0) * 10000) / 100,
      netWalletChangePkr: profit,
      netCapitalLossPkr: loss,
      mudaribNegligenceRecorded: period.mudaribNegligenceRecorded,
    });
  }

  // Estimated current pool share % (from latest DailyFarmRecord alive hens or totalFarmAliveHens, fallback to latest period)
  const farmAliveBasis = Math.max(
    Number(data.latestFarmRecord?.aliveHensCount) || 0,
    Number(data.totalFarmAliveHens) || 0,
    activeHens
  );
  let estimatedPoolSharePercent = 0;
  if (activeHens > 0 && farmAliveBasis > 0) {
    estimatedPoolSharePercent = Math.round((activeHens / farmAliveBasis) * 10000) / 100;
  } else if (userPeriodHistory.length > 0) {
    estimatedPoolSharePercent = userPeriodHistory[0].sharePercent;
  }

  const totalDailyCollectionsProfitPkr = collections.reduce(
    (sum, c) => sum + (Number(c.cashEarned) || 0),
    0
  );

  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending');
  const paidWithdrawals = withdrawals.filter((w) => w.status === 'paid');
  const pendingWithdrawalsPkr = pendingWithdrawals.reduce(
    (sum, w) => sum + (Number(w.amount) || 0),
    0
  );
  const paidWithdrawalsPkr = paidWithdrawals.reduce(
    (sum, w) => sum + (Number(w.amount) || 0),
    0
  );

  const pendingExits = capitalExits.filter((e) => e.status === 'notice_active');
  const settledExits = capitalExits.filter((e) => e.status === 'settled');
  const pendingCapitalExitsPkr = pendingExits.reduce(
    (sum, e) => sum + (Number(e.requestedCapitalPkr) || 0),
    0
  );
  const settledCapitalExitsPkr = settledExits.reduce(
    (sum, e) => sum + (Number(e.finalSettlementPkr ?? e.requestedCapitalPkr) || 0),
    0
  );

  // Build unified chronological transaction ledger (zero legacy data dropped)
  const unifiedTransactions: UserUnifiedTransaction[] = [];

  for (const ord of orders) {
    unifiedTransactions.push({
      id: `ord-${ord.id}`,
      kind: 'package_order',
      timestamp: ord.reviewedAt || ord.submittedAt,
      titleEn: `Flock Capital Purchase (${ord.hensCount} Hens)`,
      titleUr: `فلاک سرمایہ کاری (${ord.hensCount} مرغیاں)`,
      subtitleEn: `TID: ${ord.tid} • ${ord.shedId || 'Assigned Shed'}`,
      subtitleUr: `TID: ${ord.tid} • ${ord.shedId || 'مختص شیڈ'}`,
      amountPkr: Number(ord.amount) || 0,
      status: ord.status,
    });
  }

  for (const col of collections) {
    const isMudarabahActual = col.mudarabahBasis === 'actual_farm_record';
    unifiedTransactions.push({
      id: `col-${col.id}`,
      kind: 'daily_collection',
      timestamp: col.timestamp,
      titleEn: isMudarabahActual
        ? `Daily Farm Share (${col.eggsCollected} Eggs • ${col.dailyFarmRecordDate || col.date})`
        : `Daily Egg Collection (${col.eggsCollected} Eggs)`,
      titleUr: isMudarabahActual
        ? `یومیہ فارم حصہ (${col.eggsCollected} انڈے • ${col.dailyFarmRecordDate || col.date})`
        : `یومیہ انڈوں کی وصولی (${col.eggsCollected} انڈے)`,
      subtitleEn: isMudarabahActual
        ? `50/50 Mudarabah • Outcome: ${(col.farmOutcome || 'profit').toUpperCase()}`
        : `${col.hensCount} Hens • Historical Collection`,
      subtitleUr: isMudarabahActual
        ? `50/50 مضاربہ • نتیجہ: ${(col.farmOutcome || 'profit').toUpperCase()}`
        : `${col.hensCount} مرغیاں • سابقہ ریکارڈ`,
      amountPkr: Number(col.cashEarned) || 0,
      status: col.farmOutcome === 'loss' ? 'loss_day' : 'credited',
    });
  }

  for (const p of userPeriodHistory) {
    const netDelta = p.netWalletChangePkr > 0 ? p.netWalletChangePkr : -p.netCapitalLossPkr;
    unifiedTransactions.push({
      id: `mud-${p.periodId}`,
      kind: 'mudarabah_period',
      timestamp: p.settledAt,
      titleEn: `50/50 Mudarabah Settlement: ${p.periodLabel}`,
      titleUr: `50/50 مضاربہ سیٹلمنٹ: ${p.periodLabel}`,
      subtitleEn: `Weightage: ${p.sharePercent}% (${p.activeDays}d) • Outcome: ${p.outcome.toUpperCase()}`,
      subtitleUr: `حصہ: ${p.sharePercent}% (${p.activeDays} دن) • نتیجہ: ${p.outcome.toUpperCase()}`,
      amountPkr: netDelta,
      status: p.outcome,
    });
  }

  for (const w of withdrawals) {
    unifiedTransactions.push({
      id: `wd-${w.id}`,
      kind: 'withdrawal',
      timestamp: w.processedAt || w.requestedAt,
      titleEn: `Profit Withdrawal Payout`,
      titleUr: `منافع نکلوائی ادائیگی`,
      subtitleEn: `Account: ${w.easypaisaNumber} • ${w.easypaisaTitle}`,
      subtitleUr: `اکاؤنٹ: ${w.easypaisaNumber} • ${w.easypaisaTitle}`,
      amountPkr: -(Number(w.amount) || 0),
      status: w.status,
    });
  }

  for (const ex of capitalExits) {
    unifiedTransactions.push({
      id: `exit-${ex.id}`,
      kind: 'capital_exit',
      timestamp: ex.settledAt || ex.requestedAt,
      titleEn: `2-Month Capital Exit Notice`,
      titleUr: `2 ماہ کا سرمایہ واپسی نوٹس`,
      subtitleEn: `Notice Ends: ${(ex.noticeEndsAt || '').slice(0, 10)} • ${ex.payoutGateway}`,
      subtitleUr: `تکمیل تاریخ: ${(ex.noticeEndsAt || '').slice(0, 10)} • ${ex.payoutGateway}`,
      amountPkr: -(Number(ex.finalSettlementPkr ?? ex.requestedCapitalPkr) || 0),
      status: ex.status,
    });
  }

  unifiedTransactions.sort((a, b) => {
    const bt = a && b && b.timestamp ? new Date(b.timestamp).getTime() : 0;
    const at = a && a.timestamp ? new Date(a.timestamp).getTime() : 0;
    return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0);
  });

  return {
    activeHens,
    activeCapitalPkr,
    totalHistoricalCapitalPkr,
    capitalLossAdjustmentsPkr,
    netEffectiveCapitalPkr,
    activeDurationDays: maxActiveDurationDays,
    capitalDaysWeight,
    estimatedPoolSharePercent,
    walletBalancePkr: Number(user.walletBalance) || 0,
    totalDailyCollectionsProfitPkr,
    totalMudarabahPeriodProfitPkr,
    totalMudarabahPeriodLossPkr,
    pendingWithdrawalsCount: pendingWithdrawals.length,
    pendingWithdrawalsPkr,
    paidWithdrawalsPkr,
    pendingCapitalExitsCount: pendingExits.length,
    pendingCapitalExitsPkr,
    settledCapitalExitsPkr,
    agreementAccepted: hasAcceptedCurrentMudarabahAgreement(user),
    agreementAcceptedAt: user.mudarabahAgreementAcceptedAt,
    agreementVersion: user.mudarabahAgreementVersion,
    userPeriodHistory,
    unifiedTransactions,
  };
}

export interface AdminInvestorLedgerRow {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  status: string;
  activeHens: number;
  activeCapitalPkr: number;
  poolSharePercent: number;
  walletBalancePkr: number;
  totalPaidWithdrawalsPkr: number;
  pendingWithdrawalsPkr: number;
  capitalLossAdjustmentsPkr: number;
  agreementAccepted: boolean;
  agreementAcceptedAt?: string;
  lockedPayoutAccount?: string;
  packagesCount: number;
  createdAt: string;
}

export interface AdminTransparencySummary {
  totalUsersCount: number;
  activeInvestorsCount: number;
  totalActiveHens: number;
  totalInvestorPoolCapitalPkr: number;
  totalWalletLiabilitiesPkr: number;
  profitReserveBalancePkr: number;
  agreementAcceptedCount: number;
  farmProductionSummary: {
    recordsCount: number;
    latestRecordDate?: string;
    latestAliveHens: number;
    totalNaturalMortality: number;
    totalEggsProduced: number;
    totalEggsSold: number;
    totalGrossRevenuePkr: number;
    totalFeedCostPkr: number;
    totalMedicineCostPkr: number;
    totalSalariesPkr: number;
    totalOtherExpensesPkr: number;
    totalExpensesPkr: number;
    cumulativeNetProfitOrLossPkr: number;
    totalMudaribSharePkr: number;
    totalInvestorPoolSharePkr: number;
  };
  payoutAndSettlementSummary: {
    approvedDepositsCount: number;
    approvedDepositsPkr: number;
    pendingOrdersCount: number;
    pendingOrdersPkr: number;
    pendingWithdrawalsCount: number;
    pendingWithdrawalsPkr: number;
    paidWithdrawalsCount: number;
    paidWithdrawalsPkr: number;
    activeCapitalExitsCount: number;
    activeCapitalExitsPkr: number;
    settledCapitalExitsCount: number;
    settledCapitalExitsPkr: number;
    settledMudarabahPeriodsCount: number;
  };
  investorLedger: AdminInvestorLedgerRow[];
}

/**
 * Builds the Admin Transparency Ledger aggregating total investor pool, per-investor records,
 * farm production/expense summaries, payout approvals, and final settlements while strictly
 * preserving all legacy user accounts and historical records.
 */
export function buildAdminTransparencySummary(
  data: {
    users: UserAccount[];
    dailyFarmRecords?: DailyFarmRecord[];
    mudarabahPeriods?: MudarabahPeriodRecord[];
    withdrawals?: WithdrawalRequest[];
    orders?: HenOrder[];
    capitalExits?: CapitalExitRequest[];
    reserve?: MudarabahReserveState | null;
  },
  now: Date = new Date()
): AdminTransparencySummary {
  const safeUsersInput = Array.isArray(data?.users) ? data.users : [];
  const investorsOnly = safeUsersInput.filter((u) => u && u.role === 'user');
  const dailyRecords = Array.isArray(data?.dailyFarmRecords) ? data.dailyFarmRecords : [];
  const periods = Array.isArray(data?.mudarabahPeriods) ? data.mudarabahPeriods : [];
  const withdrawals = Array.isArray(data?.withdrawals) ? data.withdrawals : [];
  const orders = Array.isArray(data?.orders) ? data.orders : [];
  const exits = Array.isArray(data?.capitalExits) ? data.capitalExits : [];

  // Map withdrawals per user for O(n) lookup
  const paidByUser = new Map<string, number>();
  const pendingByUser = new Map<string, number>();
  let pendingWithdrawalsCount = 0;
  let pendingWithdrawalsPkr = 0;
  let paidWithdrawalsCount = 0;
  let paidWithdrawalsPkr = 0;

  for (const w of withdrawals) {
    if (w.walletType === 'staff_combined') continue;
    const amt = Number(w.amount) || 0;
    if (w.status === 'paid') {
      paidWithdrawalsCount += 1;
      paidWithdrawalsPkr += amt;
      paidByUser.set(w.userId, (paidByUser.get(w.userId) || 0) + amt);
    } else if (w.status === 'pending') {
      pendingWithdrawalsCount += 1;
      pendingWithdrawalsPkr += amt;
      pendingByUser.set(w.userId, (pendingByUser.get(w.userId) || 0) + amt);
    }
  }

  let approvedDepositsCount = 0;
  let approvedDepositsPkr = 0;
  let pendingOrdersCount = 0;
  let pendingOrdersPkr = 0;
  for (const o of orders) {
    const amt = Number(o.amount) || 0;
    if (o.status === 'approved') {
      approvedDepositsCount += 1;
      approvedDepositsPkr += amt;
    } else if (o.status === 'pending') {
      pendingOrdersCount += 1;
      pendingOrdersPkr += amt;
    }
  }

  let activeCapitalExitsCount = 0;
  let activeCapitalExitsPkr = 0;
  let settledCapitalExitsCount = 0;
  let settledCapitalExitsPkr = 0;
  for (const ex of exits) {
    if (ex.status === 'notice_active') {
      activeCapitalExitsCount += 1;
      activeCapitalExitsPkr += Number(ex.requestedCapitalPkr) || 0;
    } else if (ex.status === 'settled') {
      settledCapitalExitsCount += 1;
      settledCapitalExitsPkr += Number(ex.finalSettlementPkr ?? ex.requestedCapitalPkr) || 0;
    }
  }

  // First pass over users: compute active hens & active capital for pool denominator
  let totalActiveHens = 0;
  let totalInvestorPoolCapitalPkr = 0;
  let totalWalletLiabilitiesPkr = 0;
  let activeInvestorsCount = 0;
  let agreementAcceptedCount = 0;

  const preRows = investorsOnly.map((u) => {
    const pkgs = normalizePackagesList<PurchasedPackage>(u?.packages);
    const activePkgs = pkgs.filter((p) => isPackageActive(p, now));
    const activeHensFromPkgs = activePkgs.reduce(
      (sum, p) => sum + (Number.isFinite(Number(p.hens)) ? Math.max(0, Number(p.hens)) : 0),
      0
    );
    const activeHens =
      pkgs.length > 0 ? activeHensFromPkgs : Math.max(0, Number(u.activeHens) || 0);
    const activeCapitalFromPkgs = activePkgs.reduce((sum, p) => {
      const price = Number(p.purchasePrice);
      const hens = Number(p.hens) || 0;
      return sum + (Number.isFinite(price) && price > 0 ? price : hens * 1000);
    }, 0);
    const activeCapitalPkr =
      activeCapitalFromPkgs > 0 ? activeCapitalFromPkgs : activeHens * 1000;
    const accepted = hasAcceptedCurrentMudarabahAgreement(u);

    if (activeCapitalPkr > 0 || activeHens > 0) activeInvestorsCount += 1;
    if (accepted) agreementAcceptedCount += 1;
    totalActiveHens += activeHens;
    totalInvestorPoolCapitalPkr += activeCapitalPkr;
    totalWalletLiabilitiesPkr += Number(u.walletBalance) || 0;

    return {
      user: u,
      activeHens,
      activeCapitalPkr,
      accepted,
      packagesCount: pkgs.length,
    };
  });

  const investorLedger: AdminInvestorLedgerRow[] = preRows
    .map(({ user: u, activeHens, activeCapitalPkr, accepted, packagesCount }) => {
      const sharePct =
        totalInvestorPoolCapitalPkr > 0 && activeCapitalPkr > 0
          ? Math.round((activeCapitalPkr / totalInvestorPoolCapitalPkr) * 10000) / 100
          : 0;
      return {
        userId: u.id,
        fullName: u.fullName || u.email || 'Unnamed Investor',
        email: u.email || '',
        phone: u.phone || '',
        status: u.status || 'active',
        activeHens,
        activeCapitalPkr,
        poolSharePercent: sharePct,
        walletBalancePkr: Number(u.walletBalance) || 0,
        totalPaidWithdrawalsPkr: paidByUser.get(u.id) || 0,
        pendingWithdrawalsPkr: pendingByUser.get(u.id) || 0,
        capitalLossAdjustmentsPkr: Math.max(0, Number(u.capitalLossAdjustmentsTotal) || 0),
        agreementAccepted: accepted,
        agreementAcceptedAt: u.mudarabahAgreementAcceptedAt,
        lockedPayoutAccount: u.lockedPayoutAccountNumber || u.paymentAccountNumber || u.easypaisaNumber || undefined,
        packagesCount,
        createdAt: u.createdAt,
      };
    })
    .sort((a, b) => b.activeCapitalPkr - a.activeCapitalPkr || b.walletBalancePkr - a.walletBalancePkr);

  // Aggregate Farm Production & Expense Summary across dailyFarmRecords
  const sortedDaily = [...dailyRecords].sort(
    (a, b) => new Date(b.recordedAt || b.recordDate).getTime() - new Date(a.recordedAt || a.recordDate).getTime()
  );
  const latestDaily = sortedDaily[0];

  const farmProductionSummary = dailyRecords.reduce(
    (acc, r) => {
      acc.totalNaturalMortality += Number(r.naturalMortalityCount) || 0;
      acc.totalEggsProduced += Number(r.eggsProduced) || 0;
      acc.totalEggsSold += Number(r.eggsSold) || 0;
      acc.totalGrossRevenuePkr += Number(r.grossRevenuePkr) || 0;
      acc.totalFeedCostPkr += Number(r.feedCostPkr) || 0;
      acc.totalMedicineCostPkr += Number(r.medicineVaccineCostPkr) || 0;
      acc.totalSalariesPkr += Number(r.staffSalariesPkr) || 0;
      acc.totalOtherExpensesPkr += Number(r.otherFarmExpensesPkr) || 0;
      acc.totalExpensesPkr += Number(r.totalExpensesPkr) || 0;
      acc.cumulativeNetProfitOrLossPkr += Number(r.netProfitOrLossPkr) || 0;
      acc.totalMudaribSharePkr += Number(r.mudaribSharePkr) || 0;
      acc.totalInvestorPoolSharePkr += Number(r.investorPoolSharePkr) || 0;
      return acc;
    },
    {
      recordsCount: dailyRecords.length,
      latestRecordDate: latestDaily?.recordDate,
      latestAliveHens: latestDaily?.aliveHensCount ?? totalActiveHens,
      totalNaturalMortality: 0,
      totalEggsProduced: 0,
      totalEggsSold: 0,
      totalGrossRevenuePkr: 0,
      totalFeedCostPkr: 0,
      totalMedicineCostPkr: 0,
      totalSalariesPkr: 0,
      totalOtherExpensesPkr: 0,
      totalExpensesPkr: 0,
      cumulativeNetProfitOrLossPkr: 0,
      totalMudaribSharePkr: 0,
      totalInvestorPoolSharePkr: 0,
    }
  );

  return {
    totalUsersCount: investorsOnly.length,
    activeInvestorsCount,
    totalActiveHens,
    totalInvestorPoolCapitalPkr,
    totalWalletLiabilitiesPkr,
    profitReserveBalancePkr: Number(data.reserve?.balancePkr) || 0,
    agreementAcceptedCount,
    farmProductionSummary,
    payoutAndSettlementSummary: {
      approvedDepositsCount,
      approvedDepositsPkr,
      pendingOrdersCount,
      pendingOrdersPkr,
      pendingWithdrawalsCount,
      pendingWithdrawalsPkr,
      paidWithdrawalsCount,
      paidWithdrawalsPkr,
      activeCapitalExitsCount,
      activeCapitalExitsPkr,
      settledCapitalExitsCount,
      settledCapitalExitsPkr,
      settledMudarabahPeriodsCount: periods.length,
    },
    investorLedger,
  };
}


