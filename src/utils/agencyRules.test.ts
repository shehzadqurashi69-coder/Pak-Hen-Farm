import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENCY_ACTIVATION_FEE_PKR,
  AGENCY_COMMISSION_RATE_PCT,
  AGENCY_WEEKLY_CYCLE_MS,
  STANDARD_INVITE_COMMISSION_RATE_PCT,
  evaluateAgencyStatus,
  calculateAgencyInviteCommission,
  isQualifyingAgencyWeeklyPurchase,
  applyInvitedPurchaseToAgencyCycle,
  validateAgencyRequestSubmission,
  selectAgencyJazzCashMethods,
  buildAgencyInvitedMembersSummary,
  resolveEffectiveInviteCommissionPlan,
  calculateReferralRowCommission,
} from './agencyRules';
import { AgencyCommissionRecord, PaymentAccount, UserAccount } from '../types/farm';

const BASE_TIME = Date.parse('2026-06-01T10:00:00.000Z');
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const BASE_USER: UserAccount = {
  id: 'USR-AG-1',
  email: 'agency.owner@gmail.com',
  password: 'pass',
  fullName: 'Usman Tariq',
  phone: '03001112233',
  easypaisaTitle: 'Usman Tariq',
  easypaisaNumber: '03001112233',
  role: 'user',
  walletBalance: 6500,
  activeHens: 5,
  packages: [],
  referralCode: 'PHF-USM101',
  createdAt: '2026-05-01T00:00:00.000Z',
  status: 'active',
};

test('1. Join Agency Rs. 5,000 validation enforces sufficient Main Wallet balance (never negative) and JazzCash proof', () => {
  // Sufficient Main Wallet balance (Rs. 6,500 >= Rs. 5,000)
  const okWallet = validateAgencyRequestSubmission({
    user: BASE_USER,
    paymentMethod: 'main_wallet',
    nowMs: BASE_TIME,
  });
  assert.equal(okWallet.valid, true);

  // Insufficient Main Wallet balance (Rs. 4,999 < Rs. 5,000)
  const lowWallet = validateAgencyRequestSubmission({
    user: { ...BASE_USER, walletBalance: AGENCY_ACTIVATION_FEE_PKR - 1 },
    paymentMethod: 'main_wallet',
    nowMs: BASE_TIME,
  });
  assert.equal(lowWallet.valid, false);
  assert.match(lowWallet.errorEn || '', /5,000/);

  // JazzCash Merchant requires account, TID, and proof slip
  const missingSlip = validateAgencyRequestSubmission({
    user: { ...BASE_USER, walletBalance: 0 },
    paymentMethod: 'jazzcash_merchant',
    paymentAccountId: 'pm-jc-1',
    tid: 'JC998877',
    proofSlipUrl: '',
    nowMs: BASE_TIME,
  });
  assert.equal(missingSlip.valid, false);

  const okJazzCash = validateAgencyRequestSubmission({
    user: { ...BASE_USER, walletBalance: 0 },
    paymentMethod: 'jazzcash_merchant',
    paymentAccountId: 'pm-jc-1',
    tid: 'JC998877',
    proofSlipUrl: '/uploads/slips/agency-proof.jpg',
    nowMs: BASE_TIME,
  });
  assert.equal(okJazzCash.valid, true);

  // Duplicate pending request blocked
  const dupPending = validateAgencyRequestSubmission({
    user: { ...BASE_USER, agencyStatus: 'pending' },
    paymentMethod: 'main_wallet',
    nowMs: BASE_TIME,
  });
  assert.equal(dupPending.valid, false);
});

test('2. Active Agency earns 30% commission into separate Agency Wallet; non-agency remains at 10% Main Wallet', () => {
  const nonAgency = evaluateAgencyStatus(BASE_USER, BASE_TIME);
  assert.equal(nonAgency.isActive, false);
  assert.equal(nonAgency.commissionRatePct, STANDARD_INVITE_COMMISSION_RATE_PCT);

  const activeAgencyUser: UserAccount = {
    ...BASE_USER,
    agencyStatus: 'active',
    agencyWalletBalance: 1500,
    agencyCommissionRatePct: AGENCY_COMMISSION_RATE_PCT,
    agencyActivatedAt: new Date(BASE_TIME).toISOString(),
    agencyCycleStartedAt: new Date(BASE_TIME).toISOString(),
    agencyCycleEndsAt: new Date(BASE_TIME + AGENCY_WEEKLY_CYCLE_MS).toISOString(),
    agencyCycleQualifyingPurchasesCount: 0,
  };

  const evalActive = evaluateAgencyStatus(activeAgencyUser, BASE_TIME + 2 * ONE_DAY_MS);
  assert.equal(evalActive.isActive, true);
  assert.equal(evalActive.commissionRatePct, 30);
  assert.equal(evalActive.weeklyTargetMet, false);

  // Invited user buys Rs. 5,000 package -> 30% = Rs. 1,500 strictly to Agency Wallet & satisfies weekly rule
  const applied = applyInvitedPurchaseToAgencyCycle(
    activeAgencyUser,
    5000,
    BASE_TIME + 2 * ONE_DAY_MS
  );
  assert.equal(applied.isActiveAgency, true);
  assert.equal(applied.commissionPkr, 1500);
  assert.equal(applied.qualifiesForWeeklyRule, true);
  assert.equal(applied.nextQualifyingCount, 1);

  // Sub-Rs. 1,000 purchase does NOT satisfy the Rs. 1,000+ weekly maintenance requirement
  assert.equal(isQualifyingAgencyWeeklyPurchase(999), false);
  assert.equal(isQualifyingAgencyWeeklyPurchase(1000), true);
  assert.equal(calculateAgencyInviteCommission(10000, 30), 3000);
});

test('3. Weekly Maintenance Rule: 1 qualifying Rs. 1,000+ purchase keeps agency active into Week 2; 0 purchases auto-expires while preserving Agency Wallet', () => {
  const activatedAt = new Date(BASE_TIME).toISOString();
  const cycleEndsAt = new Date(BASE_TIME + AGENCY_WEEKLY_CYCLE_MS).toISOString();

  // Scenario A: 0 qualifying purchases after 7 days -> AUTO-EXPIRED, preserves Agency Wallet Rs. 4,200
  const zeroSalesAgency: UserAccount = {
    ...BASE_USER,
    agencyStatus: 'active',
    agencyWalletBalance: 4200,
    agencyActivatedAt: activatedAt,
    agencyCycleStartedAt: activatedAt,
    agencyCycleEndsAt: cycleEndsAt,
    agencyCycleQualifyingPurchasesCount: 0,
  };
  const expiredEval = evaluateAgencyStatus(zeroSalesAgency, BASE_TIME + 7 * ONE_DAY_MS + 1000);
  assert.equal(expiredEval.status, 'expired');
  assert.equal(expiredEval.isActive, false);
  assert.equal(expiredEval.didAutoExpire, true);
  assert.equal(expiredEval.commissionRatePct, 10);
  assert.equal(expiredEval.agencyWalletBalance, 4200); // Preserved untouched!

  // Expired agency can re-join by paying Rs. 5,000 again
  const canRejoin = validateAgencyRequestSubmission({
    user: zeroSalesAgency,
    paymentMethod: 'main_wallet',
    nowMs: BASE_TIME + 7 * ONE_DAY_MS + 1000,
  });
  assert.equal(canRejoin.valid, true);

  // Scenario B: 1 qualifying purchase in Week 1 -> stays ACTIVE & rolls cleanly into Week 2 on Day 8
  const metWeek1Agency: UserAccount = {
    ...zeroSalesAgency,
    agencyCycleQualifyingPurchasesCount: 1,
  };
  const day8Eval = evaluateAgencyStatus(metWeek1Agency, BASE_TIME + 8 * ONE_DAY_MS);
  assert.equal(day8Eval.status, 'active');
  assert.equal(day8Eval.isActive, true);
  assert.equal(day8Eval.didRollOverWeek, true);
  assert.equal(day8Eval.qualifyingPurchasesThisWeek, 0);
  assert.equal(day8Eval.weeklyTargetMet, false);
  assert.equal(day8Eval.cycleStartedAt, cycleEndsAt);
  assert.equal(day8Eval.cycleEndsAt, new Date(BASE_TIME + 14 * ONE_DAY_MS).toISOString());

  // Scenario C: If Week 2 passes (Day 15) with NO new qualifying purchase -> AUTO-EXPIRED
  const day15Eval = evaluateAgencyStatus(metWeek1Agency, BASE_TIME + 15 * ONE_DAY_MS);
  assert.equal(day15Eval.status, 'expired');
  assert.equal(day15Eval.isActive, false);
  assert.equal(day15Eval.didAutoExpire, true);
  assert.equal(day15Eval.agencyWalletBalance, 4200);
});

test('4. selectAgencyJazzCashMethods prioritizes active Buy Hens JazzCash Merchant accounts', () => {
  const accounts: PaymentAccount[] = [
    {
      id: 'pm-ep',
      type: 'easypaisa',
      title: 'Easypaisa Official',
      accountTitle: 'Pak Hen Farm',
      accountNumber: '03451234567',
      active: true,
      displayOrder: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'pm-jc-disabled',
      type: 'jazzcash',
      title: 'Old JazzCash',
      accountTitle: 'Old',
      accountNumber: '03000000000',
      active: false,
      displayOrder: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'pm-jc-active',
      type: 'jazzcash',
      title: 'JazzCash Merchant',
      accountTitle: 'Pak Hen Farm Merchant',
      accountNumber: '03009876543',
      active: true,
      displayOrder: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const selected = selectAgencyJazzCashMethods(accounts);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].id, 'pm-jc-active');
});

test('5. buildAgencyInvitedMembersSummary lists invited users, purchases, and exact 30% commission earned', () => {
  const invitedUser: UserAccount = {
    ...BASE_USER,
    id: 'USR-INV-9',
    fullName: 'Ayesha Khan',
    email: 'ayesha@gmail.com',
    referredBy: 'PHF-USM101',
    createdAt: '2026-06-02T09:00:00.000Z',
    packages: [
      {
        id: 'ORD-55',
        packageId: 'partner-flock-3-hens',
        hens: 3,
        purchasePrice: 3000,
        purchasedAt: '2026-06-02T10:00:00.000Z',
        approvedAt: '2026-06-02T11:00:00.000Z',
        tid: 'TID-55',
        active: true,
      },
    ],
  };

  const logs: AgencyCommissionRecord[] = [
    {
      id: 'AGCOM-1',
      agencyOwnerId: BASE_USER.id,
      agencyOwnerName: BASE_USER.fullName,
      agencyOwnerEmail: BASE_USER.email,
      buyerUserId: invitedUser.id,
      buyerName: invitedUser.fullName,
      buyerEmail: invitedUser.email,
      orderId: 'ORD-55',
      packageId: 'partner-flock-3-hens',
      packageAmountPkr: 3000,
      hensCount: 3,
      commissionRatePct: 30,
      commissionAmountPkr: 900,
      qualifiesForWeeklyMaintenance: true,
      createdAt: '2026-06-02T11:00:00.000Z',
    },
  ];

  const summary = buildAgencyInvitedMembersSummary([invitedUser], logs);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].fullName, 'Ayesha Khan');
  assert.equal(summary[0].totalPurchasedPkr, 3000);
  assert.equal(summary[0].commissionEarnedPkr, 900);
  assert.equal(summary[0].purchases.length, 1);
  assert.equal(summary[0].purchases[0].commissionPkr, 900);
});

test('6. Invite & Earn rate dynamically syncs to 30% (Agency Wallet) when active and automatically reverts to 10% (Main Wallet) when expired while preserving Agency Wallet balance', () => {
  // 1) Standard user (no agency) -> 10% Main Wallet
  const stdPlan = resolveEffectiveInviteCommissionPlan(BASE_USER, BASE_TIME);
  assert.equal(stdPlan.mode, 'standard');
  assert.equal(stdPlan.isAgencyActive, false);
  assert.equal(stdPlan.activeRatePct, 10);
  assert.equal(stdPlan.targetWallet, 'main_wallet');

  // 2) Pending agency -> still 10% Main Wallet until Admin approves
  const pendingPlan = resolveEffectiveInviteCommissionPlan(
    { ...BASE_USER, agencyStatus: 'pending' },
    BASE_TIME
  );
  assert.equal(pendingPlan.mode, 'standard');
  assert.equal(pendingPlan.isAgencyPending, true);
  assert.equal(pendingPlan.activeRatePct, 10);
  assert.equal(pendingPlan.targetWallet, 'main_wallet');

  // 3) Active agency (even if agencyCommissionRatePct is missing/0) -> 30% Agency Commission Wallet
  const activeUser: UserAccount = {
    ...BASE_USER,
    agencyStatus: 'active',
    agencyWalletBalance: 2400,
    agencyCommissionRatePct: 0,
    agencyActivatedAt: new Date(BASE_TIME).toISOString(),
    agencyCycleStartedAt: new Date(BASE_TIME).toISOString(),
    agencyCycleEndsAt: new Date(BASE_TIME + AGENCY_WEEKLY_CYCLE_MS).toISOString(),
    agencyCycleQualifyingPurchasesCount: 0,
  };
  const activePlan = resolveEffectiveInviteCommissionPlan(activeUser, BASE_TIME + 2 * ONE_DAY_MS);
  assert.equal(activePlan.mode, 'agency_active');
  assert.equal(activePlan.isAgencyActive, true);
  assert.equal(activePlan.activeRatePct, 30);
  assert.equal(activePlan.targetWallet, 'agency_wallet');
  assert.equal(activePlan.preservedAgencyWalletBalance, 2400);

  // 4) Auto-expired agency (after 7 days with 0 purchases) -> reverts to 10% Main Wallet & preserves Rs. 2,400 Agency Wallet
  const autoExpiredPlan = resolveEffectiveInviteCommissionPlan(
    activeUser,
    BASE_TIME + 7 * ONE_DAY_MS + 5000
  );
  assert.equal(autoExpiredPlan.mode, 'agency_expired');
  assert.equal(autoExpiredPlan.isAgencyActive, false);
  assert.equal(autoExpiredPlan.isAgencyExpired, true);
  assert.equal(autoExpiredPlan.activeRatePct, 10);
  assert.equal(autoExpiredPlan.targetWallet, 'main_wallet');
  assert.equal(autoExpiredPlan.preservedAgencyWalletBalance, 2400);

  // 5) Explicitly stored expired agency -> 10% Main Wallet & preserves Rs. 2,400 Agency Wallet
  const storedExpiredPlan = resolveEffectiveInviteCommissionPlan(
    { ...activeUser, agencyStatus: 'expired' },
    BASE_TIME + 10 * ONE_DAY_MS
  );
  assert.equal(storedExpiredPlan.mode, 'agency_expired');
  assert.equal(storedExpiredPlan.activeRatePct, 10);
  assert.equal(storedExpiredPlan.targetWallet, 'main_wallet');
  assert.equal(storedExpiredPlan.preservedAgencyWalletBalance, 2400);
});

test('7. calculateReferralRowCommission combines recorded 30% Agency commissions and 10% standard commissions without double-counting or losing past earnings', () => {
  const mixedRefUser: UserAccount = {
    ...BASE_USER,
    id: 'USR-MIXED-1',
    fullName: 'Bilal Ahmed',
    email: 'bilal@gmail.com',
    referredBy: 'PHF-USM101',
    packages: [
      {
        id: 'ORD-ACTIVE-AGENCY',
        packageId: 'pkg-5000',
        hens: 5,
        purchasePrice: 5000,
        purchasedAt: '2026-06-02T10:00:00.000Z',
        approvedAt: '2026-06-02T11:00:00.000Z',
        tid: 'T1',
        active: true,
      },
      {
        id: 'ORD-AFTER-EXPIRY',
        packageId: 'pkg-1000',
        hens: 1,
        purchasePrice: 1000,
        purchasedAt: '2026-06-20T10:00:00.000Z',
        approvedAt: '2026-06-20T11:00:00.000Z',
        tid: 'T2',
        active: true,
      },
    ],
  };

  const agencyLogs: AgencyCommissionRecord[] = [
    {
      id: 'AGC-1',
      agencyOwnerId: BASE_USER.id,
      agencyOwnerName: BASE_USER.fullName,
      agencyOwnerEmail: BASE_USER.email,
      buyerUserId: mixedRefUser.id,
      buyerName: mixedRefUser.fullName,
      buyerEmail: mixedRefUser.email,
      orderId: 'ORD-ACTIVE-AGENCY',
      packageId: 'pkg-5000',
      packageAmountPkr: 5000,
      hensCount: 5,
      commissionRatePct: 30,
      commissionAmountPkr: 1500, // 30% of Rs. 5,000
      qualifiesForWeeklyMaintenance: true,
      createdAt: '2026-06-02T11:00:00.000Z',
    },
  ];

  const row = calculateReferralRowCommission(mixedRefUser, agencyLogs, []);
  assert.equal(row.agencyEarnedPkr, 1500);
  assert.equal(row.standardEarnedPkr, 100); // 10% of Rs. 1,000 after expiry
  assert.equal(row.totalEarnedPkr, 1600);
});
