import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAFF_INVITE_COMMISSION_RATE_PCT,
  STAFF_SOS_SOLVED_BONUS_PKR,
  normalizeStaffPhone,
  looksLikePhoneIdentifier,
  validateStaffRegistrationInput,
  calculateStaffInviteCommission,
  isStaffAccountActive,
  normalizeTicketMessages,
  getUserMessageDeliveryStatus,
  evaluateStaffTicketAccess,
  evaluateClaimEligibility,
  evaluateDailyQuotaCap,
  getNextDailyQuotaCounters,
  isTicketSolvedStatus,
  evaluateSosSolvedBonusEligibility,
  evaluateAdminTicketUnlockOrReassign,
  STAFF_MIN_WITHDRAWAL_PKR,
  getStaffWalletBreakdown,
  evaluateStaffWithdrawalRequest,
  computeStaffWithdrawalRefundBalances,
  getStaffWithdrawalDateWindow,
  STAFF_WITHDRAWAL_WINDOW_LOCKED_EN,
  resolveStaffSosRewardRate,
  normalizeDailySosQuota,
  getStaffAccountControlState,
  isStaffSuspended,
  isStaffBlocked,
  validateStaffManagementSettingsInput,
  SOS_REPLY_SLA_MS,
  SOS_AUTO_SUSPEND_REASON,
  computeResponseDeadlineAt,
  hasStaffOrAdminReply,
  evaluateTicketSlaStatus,
  formatSlaCountdown,
  shouldReleaseTicketOnStaffSuspend,
  isAutoSuspendedForSla,
} from './staffRules';
import { SupportTicket } from '../types/farm';

test('1. Staff phone normalization & registration validation (Gmail, Phone, Password, Active)', () => {
  assert.equal(normalizeStaffPhone('+92 300-1234567'), '03001234567');
  assert.equal(normalizeStaffPhone('00923001234567'), '03001234567');
  assert.equal(normalizeStaffPhone('3001234567'), '03001234567');
  assert.equal(normalizeStaffPhone('0300 123 4567'), '03001234567');

  assert.equal(looksLikePhoneIdentifier('03001234567'), true);
  assert.equal(looksLikePhoneIdentifier('+92 300 1234567'), true);
  assert.equal(looksLikePhoneIdentifier('staff@gmail.com'), false);

  const ok = validateStaffRegistrationInput({
    fullName: 'Bilal Staff',
    email: 'Bilal.Staff@Gmail.com',
    phone: '+92 301-5556677',
    password: 'password123',
    active: true,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.cleanEmail, 'bilal.staff@gmail.com');
  assert.equal(ok.normalizedPhone, '03015556677');

  const badPass = validateStaffRegistrationInput({
    email: 'staff@gmail.com',
    phone: '03015556677',
    password: '123',
    active: true,
  });
  assert.equal(badPass.valid, false);

  assert.equal(isStaffAccountActive({ role: 'staff', staffActive: true, status: 'active' }), true);
  assert.equal(isStaffAccountActive({ role: 'staff', staffActive: false, status: 'active' }), false);
  assert.equal(isStaffAccountActive({ role: 'staff', staffActive: true, status: 'suspended' }), false);
});

test('2. Staff Invite Commission Wallet calculates 30% of qualifying invited purchases', () => {
  assert.equal(STAFF_INVITE_COMMISSION_RATE_PCT, 30);
  assert.equal(calculateStaffInviteCommission(10000), 3000);
  assert.equal(calculateStaffInviteCommission(3000), 900);
  assert.equal(calculateStaffInviteCommission(45000), 13500);
  assert.equal(calculateStaffInviteCommission(0), 0);
});

test('3. Messenger SOS chat thread synthesis & Sent vs Seen delivery status', () => {
  const unseenTicket: SupportTicket = {
    id: 'SOS-1',
    userId: 'U-1',
    userName: 'Ali',
    userEmail: 'ali@example.com',
    userPhone: '03001112222',
    subject: 'Order help',
    message: 'Please verify my TID',
    status: 'open',
    createdAt: '2026-12-14T08:00:00.000Z',
    seenByStaff: false,
  };

  const msgs = normalizeTicketMessages(unseenTicket);
  assert.equal(msgs.length, 1);
  assert.equal(getUserMessageDeliveryStatus(unseenTicket, msgs[0]), 'sent');

  const seenTicket: SupportTicket = {
    ...unseenTicket,
    seenByStaff: true,
    seenByStaffAt: '2026-12-14T08:02:00.000Z',
  };
  assert.equal(getUserMessageDeliveryStatus(seenTicket, msgs[0]), 'seen');
});

test('4. Immediate Lock-on-Open blocks other staff from opening, replying, or taking over locked tickets', () => {
  const openTicket: SupportTicket = {
    id: 'SOS-LOCK-1',
    userId: 'U-1',
    userName: 'Ali',
    userEmail: 'ali@example.com',
    userPhone: '03001112222',
    subject: 'Withdrawal question',
    message: 'When will payout arrive?',
    status: 'open',
    createdAt: '2026-12-14T08:00:00.000Z',
  };

  // Before anyone clicks Open, Staff A can Open (locking it), but cannot mark Solved before locking
  const accessABefore = evaluateStaffTicketAccess(openTicket, { id: 'STF-A', role: 'staff' });
  assert.equal(accessABefore.canOpen, true);
  assert.equal(accessABefore.canReply, true);
  assert.equal(accessABefore.canMarkSolved, false);
  assert.equal(accessABefore.isUnassigned, true);

  // Staff A clicks "Open" -> ticket is IMMEDIATELY locked to STF-A ("Ayesha Staff")
  const lockedTicket: SupportTicket = {
    ...openTicket,
    status: 'in_progress',
    assignedStaffId: 'STF-A',
    assignedStaffName: 'Ayesha Staff',
    assignedAt: '2026-12-14T08:05:00.000Z',
    seenByStaff: true,
    seenByStaffAt: '2026-12-14T08:05:00.000Z',
  };

  const accessAAfter = evaluateStaffTicketAccess(lockedTicket, { id: 'STF-A', role: 'staff' });
  assert.equal(accessAAfter.isOwnedByMe, true);
  assert.equal(accessAAfter.canOpen, true);
  assert.equal(accessAAfter.canReply, true);
  assert.equal(accessAAfter.canMarkSolved, true);
  assert.equal(accessAAfter.isLockedToOther, false);
  assert.equal(accessAAfter.lockedByLabelEn, 'Locked to You');

  // Staff B is STRICTLY blocked from opening, replying, or solving AND must NEVER see Staff A's name/email/ID!
  const accessBAfter = evaluateStaffTicketAccess(lockedTicket, { id: 'STF-B', role: 'staff' });
  assert.equal(accessBAfter.isOwnedByMe, false);
  assert.equal(accessBAfter.isLockedToOther, true);
  assert.equal(accessBAfter.canOpen, false);
  assert.equal(accessBAfter.canReply, false);
  assert.equal(accessBAfter.canMarkSolved, false);
  assert.equal(accessBAfter.lockedByLabelEn, 'Claimed by another officer');
  assert.ok(!(accessBAfter.lockedByLabelEn || '').includes('Ayesha'));
  assert.ok(!(accessBAfter.lockReasonEn || '').includes('Ayesha'));
});

test('5. Rs. 50 SOS Bonus Wallet credit is strictly assigned-staff-only and strictly idempotent (never double-credited)', () => {
  assert.equal(STAFF_SOS_SOLVED_BONUS_PKR, 50);

  const lockedTicket: SupportTicket = {
    id: 'SOS-BONUS-1',
    userId: 'U-1',
    userName: 'Ali',
    userEmail: 'ali@example.com',
    userPhone: '03001112222',
    subject: 'App help',
    message: 'Need help',
    status: 'in_progress',
    createdAt: '2026-12-14T08:00:00.000Z',
    assignedStaffId: 'STF-A',
    assignedStaffName: 'Ayesha Staff',
    sosBonusPaid: false,
  };

  // Unassigned staff B cannot claim Rs. 50
  const byOther = evaluateSosSolvedBonusEligibility(lockedTicket, 'STF-B');
  assert.equal(byOther.eligible, false);
  assert.equal(byOther.bonusPkr, 0);

  // Assigned staff A IS eligible for exact Rs. 50 on first Solved action
  const byOwner = evaluateSosSolvedBonusEligibility(lockedTicket, 'STF-A');
  assert.equal(byOwner.eligible, true);
  assert.equal(byOwner.bonusPkr, 50);

  // Duplicate attempt after already Solved / sosBonusPaid=true MUST be blocked!
  const alreadySolved: SupportTicket = {
    ...lockedTicket,
    status: 'resolved',
    sosBonusPaid: true,
    sosBonusAmountPkr: 50,
    sosBonusCreditedToStaffId: 'STF-A',
  };
  const duplicateAttempt = evaluateSosSolvedBonusEligibility(alreadySolved, 'STF-A');
  assert.equal(duplicateAttempt.eligible, false);
  assert.equal(duplicateAttempt.bonusPkr, 0);
});

test('6. Admin can Unlock or Reassign a locked SOS ticket, while Staff cannot unlock or take over', () => {
  const lockedTicket: SupportTicket = {
    id: 'SOS-ADMIN-1',
    userId: 'U-2',
    userName: 'Bilal',
    userEmail: 'bilal@example.com',
    userPhone: '03005556666',
    subject: 'Deposit check',
    message: 'Please check my deposit',
    status: 'in_progress',
    createdAt: '2026-12-14T09:00:00.000Z',
    assignedStaffId: 'STF-A',
    assignedStaffName: 'Ayesha Staff',
  };

  // Staff cannot unlock
  const staffUnlock = evaluateAdminTicketUnlockOrReassign(lockedTicket, { id: 'STF-B', role: 'staff' });
  assert.equal(staffUnlock.allowed, false);

  // Admin CAN unlock a locked ticket back to unassigned
  const adminUnlock = evaluateAdminTicketUnlockOrReassign(lockedTicket, { id: 'ADMIN-MASTER', role: 'admin' });
  assert.equal(adminUnlock.allowed, true);
  assert.equal(adminUnlock.mode, 'unlock');

  // Admin CAN reassign to another active staff member
  const adminReassign = evaluateAdminTicketUnlockOrReassign(
    lockedTicket,
    { id: 'ADMIN-MASTER', role: 'admin' },
    { id: 'STF-B', role: 'staff', staffActive: true, status: 'active', fullName: 'Usman Staff', email: 'usman@gmail.com' }
  );
  assert.equal(adminReassign.allowed, true);
  assert.equal(adminReassign.mode, 'reassign');

  // Admin CANNOT reassign to an inactive staff member
  const badReassign = evaluateAdminTicketUnlockOrReassign(
    lockedTicket,
    { id: 'ADMIN-MASTER', role: 'admin' },
    { id: 'STF-OFF', role: 'staff', staffActive: false, status: 'suspended', fullName: 'Off Staff', email: 'off@gmail.com' }
  );
  assert.equal(badReassign.allowed, false);

  // Solved tickets cannot be unlocked
  const solvedUnlock = evaluateAdminTicketUnlockOrReassign(
    { ...lockedTicket, status: 'resolved' },
    { id: 'ADMIN-MASTER', role: 'admin' }
  );
  assert.equal(solvedUnlock.allowed, false);
});

test('7. Staff combined withdrawable balance & deduction validate cleanly across Invite Commission Wallet and SOS Bonus Wallet', () => {
  const staffActor = {
    role: 'staff' as const,
    staffActive: true,
    status: 'active' as const,
    staffInviteWalletBalance: 0,
    staffSosWalletBalance: 150,
  };

  // Invite Rs. 0 + SOS Rs. 150 -> Combined Rs. 150
  const breakdown1 = getStaffWalletBreakdown(staffActor);
  assert.equal(breakdown1.inviteWalletBalance, 0);
  assert.equal(breakdown1.sosWalletBalance, 150);
  assert.equal(breakdown1.combinedWithdrawableBalance, 150);

  const openDayMs = Date.parse('2026-12-15T12:00:00+05:00');

  // Exceeding combined balance is rejected
  const overPlan = evaluateStaffWithdrawalRequest({
    staffUser: staffActor,
    amount: 200,
    payoutMethod: 'JazzCash',
    accountNumber: '03001234567',
    accountTitle: 'Bilal Staff',
    nowMs: openDayMs,
  });
  assert.equal(overPlan.valid, false);
  assert.match(overPlan.errorEn || '', /150/);

  // Below minimum is rejected
  const belowMin = evaluateStaffWithdrawalRequest({
    staffUser: staffActor,
    amount: STAFF_MIN_WITHDRAWAL_PKR - 5,
    payoutMethod: 'Easypaisa',
    accountNumber: '03001234567',
    accountTitle: 'Bilal Staff',
    nowMs: openDayMs,
  });
  assert.equal(belowMin.valid, false);

  // Valid Rs. 150 withdrawal from SOS Bonus Wallet on 15th PKT
  const okSosOnly = evaluateStaffWithdrawalRequest({
    staffUser: staffActor,
    amount: 150,
    payoutMethod: 'JazzCash',
    accountNumber: '03001234567',
    accountTitle: 'Bilal Staff',
    nowMs: openDayMs,
  });
  assert.equal(okSosOnly.valid, true);
  assert.equal(okSosOnly.deductedFromSosWallet, 150);
  assert.equal(okSosOnly.deductedFromInviteWallet, 0);
  assert.equal(okSosOnly.nextSosWalletBalance, 0);
  assert.equal(okSosOnly.nextInviteWalletBalance, 0);

  // Combined withdrawal spanning both wallets (Invite Rs. 300 + SOS Rs. 150 = Rs. 450, withdraw Rs. 400) on 25th PKT
  const mixedStaff = {
    ...staffActor,
    staffInviteWalletBalance: 300,
    staffSosWalletBalance: 150,
  };
  const okCombined = evaluateStaffWithdrawalRequest({
    staffUser: mixedStaff,
    amount: 400,
    payoutMethod: 'Easypaisa',
    accountNumber: '03119876543',
    accountTitle: 'Bilal Staff',
    nowMs: Date.parse('2026-12-25T15:00:00+05:00'),
  });
  assert.equal(okCombined.valid, true);
  assert.equal(okCombined.combinedBalanceBefore, 450);
  assert.equal(okCombined.deductedFromSosWallet, 150);
  assert.equal(okCombined.deductedFromInviteWallet, 250);
  assert.equal(okCombined.nextSosWalletBalance, 0);
  assert.equal(okCombined.nextInviteWalletBalance, 50);
  assert.equal(okCombined.nextCombinedBalance, 50);
});

test('8. Rejecting a pending staff withdrawal restores exact deducted amounts back to Invite & SOS wallets', () => {
  const refunded = computeStaffWithdrawalRefundBalances({
    currentInviteWalletBalance: 50,
    currentSosWalletBalance: 25, // Earned another Rs. 25 SOS bonus while pending!
    withdrawalAmount: 400,
    deductedFromInviteWallet: 250,
    deductedFromSosWallet: 150,
  });
  assert.equal(refunded.inviteWalletBalance, 300);
  assert.equal(refunded.sosWalletBalance, 175);
  assert.equal(refunded.combinedWithdrawableBalance, 475);
});

test('9. Staff withdrawals strictly enforce 15th and 25th PKT (Asia/Karachi) and compute next eligible date', () => {
  // PKT midnight boundaries for 15th (UTC+5: 2026-12-14T19:00:00Z == 2026-12-15 00:00:00 PKT)
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-14T18:59:59Z')).isOpen, false);
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-14T18:59:59Z')).nextEligibleDateLabelEn, 'December 15, 2026 (PKT)');
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-14T19:00:00Z')).isOpen, true);
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-15T18:59:59Z')).isOpen, true);
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-15T19:00:00Z')).isOpen, false);
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-15T19:00:00Z')).nextEligibleDateLabelEn, 'December 25, 2026 (PKT)');

  // 25th open window & Dec -> Jan year rollover
  assert.equal(getStaffWithdrawalDateWindow(Date.parse('2026-12-25T10:00:00+05:00')).isOpen, true);
  const dec27 = getStaffWithdrawalDateWindow(Date.parse('2026-12-27T11:02:54-08:00'));
  assert.equal(dec27.isOpen, false);
  assert.equal(dec27.pktDateStr, '2026-12-28'); // 2026-12-27 11:02 PST == 2026-12-28 00:02 PKT
  assert.equal(dec27.nextEligibleDateLabelEn, 'January 15, 2027 (PKT)');

  // evaluateStaffWithdrawalRequest rejects on locked day even with sufficient balance
  const blocked = evaluateStaffWithdrawalRequest({
    staffUser: {
      role: 'staff',
      staffActive: true,
      status: 'active',
      staffInviteWalletBalance: 500,
      staffSosWalletBalance: 500,
    },
    amount: 200,
    payoutMethod: 'JazzCash',
    accountNumber: '03001234567',
    accountTitle: 'Bilal Staff',
    nowMs: Date.parse('2026-12-27T12:00:00+05:00'),
  });
  assert.equal(blocked.valid, false);
  assert.ok((blocked.errorEn || '').includes(STAFF_WITHDRAWAL_WINDOW_LOCKED_EN));
  assert.ok((blocked.errorEn || '').includes('January 15, 2027 (PKT)'));
});

test('10. Dynamic per-staff reward rate, daily quota & Active/Suspend/Block validation', () => {
  // Default fallback when unset or invalid
  assert.equal(resolveStaffSosRewardRate(undefined), 50);
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: 0 }), 50);
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: -10 }), 50);
  // Presets & custom rates
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: 25 }), 25);
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: 50 }), 50);
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: 100 }), 100);
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: 175 }), 175);
  assert.equal(resolveStaffSosRewardRate({ sosRewardRate: 99999 }), 5000);

  // Quota normalization (0 = global pool, clamped 0..200)
  assert.equal(normalizeDailySosQuota(undefined), 0);
  assert.equal(normalizeDailySosQuota(0), 0);
  assert.equal(normalizeDailySosQuota(-5), 0);
  assert.equal(normalizeDailySosQuota(40), 40);
  assert.equal(normalizeDailySosQuota(500), 200);

  // Status mapping Active / Suspend / Block
  assert.equal(getStaffAccountControlState({ role: 'staff', status: 'active', staffActive: true }), 'active');
  assert.equal(getStaffAccountControlState({ role: 'staff', status: 'suspended', staffActive: false }), 'suspended');
  assert.equal(getStaffAccountControlState({ role: 'staff', status: 'active', staffActive: false }), 'suspended');
  assert.equal(getStaffAccountControlState({ role: 'staff', status: 'banned', staffActive: false }), 'blocked');
  assert.equal(isStaffSuspended({ role: 'staff', status: 'suspended', staffActive: false }), true);
  assert.equal(isStaffBlocked({ role: 'staff', status: 'banned', staffActive: false }), true);
  assert.equal(isStaffAccountActive({ role: 'staff', status: 'banned', staffActive: true }), false);

  // Settings validation
  const okSuspend = validateStaffManagementSettingsInput({
    sosRewardRate: 100,
    dailySosQuota: 50,
    controlState: 'suspended',
    statusReason: 'Pending review',
  });
  assert.equal(okSuspend.valid, true);
  assert.equal(okSuspend.cleanRewardRate, 100);
  assert.equal(okSuspend.cleanDailyQuota, 50);
  assert.equal(okSuspend.cleanStatus, 'suspended');
  assert.equal(okSuspend.cleanStaffActive, false);
  assert.equal(okSuspend.cleanStatusReason, 'Pending review');

  const okActiveClearsReason = validateStaffManagementSettingsInput({
    sosRewardRate: '75',
    dailySosQuota: '0',
    controlState: 'active',
    statusReason: 'Old reason',
  });
  assert.equal(okActiveClearsReason.valid, true);
  assert.equal(okActiveClearsReason.cleanStatus, 'active');
  assert.equal(okActiveClearsReason.cleanStaffActive, true);
  assert.equal(okActiveClearsReason.cleanStatusReason, '');

  const okBlock = validateStaffManagementSettingsInput({
    sosRewardRate: 25,
    dailySosQuota: 0,
    controlState: 'blocked',
    statusReason: 'Policy violation',
  });
  assert.equal(okBlock.valid, true);
  assert.equal(okBlock.cleanStatus, 'banned');
  assert.equal(okBlock.cleanStaffActive, false);

  const badRate = validateStaffManagementSettingsInput({
    sosRewardRate: 0,
    dailySosQuota: 10,
    controlState: 'active',
  });
  assert.equal(badRate.valid, false);

  const badQuota = validateStaffManagementSettingsInput({
    sosRewardRate: 50,
    dailySosQuota: 250,
    controlState: 'active',
  });
  assert.equal(badQuota.valid, false);

  // Bonus eligibility uses configured per-staff rate strictly once
  const lockedTicket: SupportTicket = {
    id: 'SOS-DYN-1',
    userId: 'USR-1',
    userName: 'Test Farmer',
    userEmail: 'farmer@gmail.com',
    userPhone: '03001112223',
    subject: 'Issue',
    message: 'Need help',
    status: 'in_progress',
    assignedStaffId: 'STF-A',
    assignedStaffName: 'Staff A',
    createdAt: '2026-12-30T08:00:00Z',
  };
  assert.equal(evaluateSosSolvedBonusEligibility(lockedTicket, 'STF-A', 100).bonusPkr, 100);
  assert.equal(evaluateSosSolvedBonusEligibility(lockedTicket, 'STF-A', 25).bonusPkr, 25);
  assert.equal(evaluateSosSolvedBonusEligibility(lockedTicket, 'STF-A').bonusPkr, 50);

  // Already solved ticket blocks double credit and reports actual paid amount
  const solvedTicket: SupportTicket = {
    ...lockedTicket,
    status: 'resolved',
    sosBonusPaid: true,
    sosBonusAmountPkr: 100,
  };
  const doubleTry = evaluateSosSolvedBonusEligibility(solvedTicket, 'STF-A', 150);
  assert.equal(doubleTry.eligible, false);
  assert.equal(doubleTry.bonusPkr, 0);
  assert.ok((doubleTry.errorEn || '').includes('Rs. 100'));
});

test('11. Personal quota tickets cannot be opened by other staff members', () => {
  const personalTicket: SupportTicket = {
    id: 'SOS-P-STFA-20261230-001',
    userId: 'USR-9',
    userName: 'Ali',
    userEmail: 'ali@gmail.com',
    userPhone: '03004445556',
    subject: 'Feed issue',
    message: 'Check feed',
    status: 'open',
    createdAt: '2026-12-30T07:00:00Z',
    personalQuotaForStaffId: 'STF-A',
    personalQuotaDate: '2026-12-30',
    personalQuotaSlot: 1,
  };
  const otherAccess = evaluateStaffTicketAccess(personalTicket, { id: 'STF-B', role: 'staff' });
  assert.equal(otherAccess.canOpen, false);
  assert.equal(otherAccess.isLockedToOther, true);
  const ownerAccess = evaluateStaffTicketAccess(personalTicket, { id: 'STF-A', role: 'staff' });
  assert.equal(ownerAccess.canOpen, true);
  assert.equal(ownerAccess.isLockedToOther, false);
});

test('12. Strict PKT daily quota cap blocks BOTH new claims and solves once reached, and resets next PKT day', () => {
  const day1Ms = Date.parse('2026-12-30T15:00:00+05:00');
  const day2Ms = Date.parse('2026-12-31T00:05:00+05:00'); // 00:05 PKT next day

  const cappedStaff = {
    id: 'STF-CAP',
    role: 'staff' as const,
    staffActive: true,
    status: 'active' as const,
    dailySosQuota: 20,
    sosDailyQuotaDate: '2026-12-30',
    sosClaimedTodayCount: 19,
    sosSolvedTodayCount: 19,
  };

  // At 19/20, staff CAN claim and solve one last ticket
  const beforeCap = evaluateDailyQuotaCap(cappedStaff, day1Ms);
  assert.equal(beforeCap.hasCap, true);
  assert.equal(beforeCap.canClaim, true);
  assert.equal(beforeCap.canSolve, true);
  assert.equal(beforeCap.remainingClaims, 1);

  const openHelloTicket: SupportTicket = {
    id: 'SOS-HELLO-1',
    userId: 'U-10',
    userName: 'Bilal',
    userEmail: 'bilal@gmail.com',
    userPhone: '03009998888',
    subject: 'SOS',
    message: 'hello',
    status: 'open',
    broadcastPool: true,
    createdAt: '2026-12-30T10:00:00Z',
  };

  const claimLast = evaluateClaimEligibility(openHelloTicket, cappedStaff, day1Ms);
  assert.equal(claimLast.allowed, true);
  assert.equal(claimLast.isNewClaim, true);

  // Increment to 20/20 claimed -> new claims are strictly BLOCKED
  const afterClaimCounters = getNextDailyQuotaCounters(cappedStaff, 'claim', day1Ms);
  assert.equal(afterClaimCounters.sosClaimedTodayCount, 20);
  const fullClaimStaff = { ...cappedStaff, ...afterClaimCounters };
  const blockedClaim = evaluateClaimEligibility(openHelloTicket, fullClaimStaff, day1Ms);
  assert.equal(blockedClaim.allowed, false);
  assert.ok((blockedClaim.errorEn || '').includes('20/20'));

  // At 20/20 claimed & 19/20 solved, staff can still solve the already-claimed 20th ticket
  const ownedTicket: SupportTicket = {
    ...openHelloTicket,
    status: 'locked',
    lockedByStaffId: 'STF-CAP',
    lockedByStaffIdLower: 'stf-cap',
  };
  const capFor20thSolve = evaluateDailyQuotaCap(fullClaimStaff, day1Ms);
  assert.equal(capFor20thSolve.canSolve, true);
  assert.equal(
    evaluateSosSolvedBonusEligibility(ownedTicket, 'STF-CAP', 50, capFor20thSolve).eligible,
    true
  );

  // Once 20/20 solved -> BOTH claiming AND solving further tickets are BLOCKED for the day
  const fullSolveStaff = {
    ...fullClaimStaff,
    ...getNextDailyQuotaCounters(fullClaimStaff, 'solve', day1Ms),
  };
  const afterCap = evaluateDailyQuotaCap(fullSolveStaff, day1Ms);
  assert.equal(afterCap.canClaim, false);
  assert.equal(afterCap.canSolve, false);
  assert.equal(
    evaluateSosSolvedBonusEligibility(ownedTicket, 'STF-CAP', 50, afterCap).eligible,
    false
  );

  // Next PKT calendar day resets counters cleanly to 0/20
  const nextDayCap = evaluateDailyQuotaCap(fullSolveStaff, day2Ms);
  assert.equal(nextDayCap.todayPkt, '2026-12-31');
  assert.equal(nextDayCap.claimedToday, 0);
  assert.equal(nextDayCap.solvedToday, 0);
  assert.equal(nextDayCap.canClaim, true);
  assert.equal(nextDayCap.canSolve, true);

  // Global Pool (dailySosQuota === 0) remains uncapped
  const globalStaff = { ...fullSolveStaff, dailySosQuota: 0 };
  const globalCap = evaluateDailyQuotaCap(globalStaff, day1Ms);
  assert.equal(globalCap.hasCap, false);
  assert.equal(globalCap.canClaim, true);
  assert.equal(globalCap.canSolve, true);
});

test('13. First-claim lock prevents second officer and rewarded flag strictly prevents double pay', () => {
  const staffA = {
    id: 'STF-FIRST',
    role: 'staff' as const,
    staffActive: true,
    status: 'active' as const,
    dailySosQuota: 0,
  };
  const staffB = {
    id: 'STF-SECOND',
    role: 'staff' as const,
    staffActive: true,
    status: 'active' as const,
    dailySosQuota: 0,
  };

  const lockedByA: SupportTicket = {
    id: 'SOS-RACE-1',
    userId: 'U-99',
    userName: 'Usman',
    userEmail: 'usman@gmail.com',
    userPhone: '03011112222',
    subject: 'SOS',
    message: 'hello',
    status: 'locked',
    broadcastPool: true,
    lockedByStaffId: 'STF-FIRST',
    lockedByStaffIdLower: 'stf-first',
    createdAt: '2026-12-30T10:00:00Z',
  };

  assert.equal(evaluateClaimEligibility(lockedByA, staffA).allowed, true);
  assert.equal(evaluateClaimEligibility(lockedByA, staffA).isNewClaim, false);
  const secondTry = evaluateClaimEligibility(lockedByA, staffB);
  assert.equal(secondTry.allowed, false);
  assert.ok(!(secondTry.errorEn || '').includes('STF-FIRST'));

  // Once rewarded=true or status='solved'/'resolved', bonus is strictly blocked forever
  assert.equal(isTicketSolvedStatus('solved'), true);
  assert.equal(isTicketSolvedStatus('resolved'), true);
  assert.equal(isTicketSolvedStatus('locked'), false);

  const rewardedTicket: SupportTicket = {
    ...lockedByA,
    status: 'solved',
    rewarded: true,
    sosBonusPaid: false,
    sosBonusAmountPkr: 100,
  };
  const replay = evaluateSosSolvedBonusEligibility(rewardedTicket, 'STF-FIRST', 100);
  assert.equal(replay.eligible, false);
  assert.equal(replay.bonusPkr, 0);
});

test('14. 3-minute SOS reply SLA computes +180s deadline, guards legacy/replied/breached tickets, and formats MM:SS', () => {
  const baseIso = '2026-12-31T10:00:00.000Z';
  const baseMs = Date.parse(baseIso);
  const deadlineIso = computeResponseDeadlineAt(baseIso);
  assert.equal(Date.parse(deadlineIso) - baseMs, SOS_REPLY_SLA_MS);
  assert.equal(SOS_REPLY_SLA_MS, 180_000);

  // Legacy ticket without responseDeadlineAt NEVER breaches or suspends
  const legacyTicket: SupportTicket = {
    id: 'SOS-LEGACY-1',
    userId: 'U-1',
    userName: 'Ali',
    userEmail: 'ali@gmail.com',
    userPhone: '03001112222',
    subject: 'Old',
    message: 'hello',
    status: 'open',
    createdAt: baseIso,
  };
  const legacySla = evaluateTicketSlaStatus(legacyTicket, baseMs + 600_000);
  assert.equal(legacySla.hasDeadline, false);
  assert.equal(legacySla.shouldTriggerBreach, false);
  assert.equal(legacySla.shouldSuspendStaff, false);

  // Active claimed ticket ticks safely -> warning (<=60s) -> critical (<=30s) -> breached (>=180s)
  const claimedTicket: SupportTicket = {
    ...legacyTicket,
    id: 'SOS-SLA-1',
    status: 'locked',
    claimedAt: baseIso,
    lockedByStaffId: 'STF-LATE',
    responseDeadlineAt: deadlineIso,
  };

  const safeSla = evaluateTicketSlaStatus(claimedTicket, baseMs + 30_000);
  assert.equal(safeSla.urgency, 'safe');
  assert.equal(formatSlaCountdown(safeSla.remainingSeconds), '02:30');
  assert.equal(safeSla.shouldTriggerBreach, false);

  const warnSla = evaluateTicketSlaStatus(claimedTicket, baseMs + 130_000);
  assert.equal(warnSla.urgency, 'warning');
  assert.equal(formatSlaCountdown(warnSla.remainingSeconds), '00:50');

  const critSla = evaluateTicketSlaStatus(claimedTicket, baseMs + 165_000);
  assert.equal(critSla.urgency, 'critical');
  assert.equal(formatSlaCountdown(critSla.remainingSeconds), '00:15');

  const breachedSla = evaluateTicketSlaStatus(claimedTicket, baseMs + 180_000);
  assert.equal(breachedSla.isBreached, true);
  assert.equal(breachedSla.shouldTriggerBreach, true);
  assert.equal(breachedSla.shouldSuspendStaff, true);
  assert.equal(breachedSla.responsibleStaffId, 'STF-LATE');

  // Idempotent guard: already breached ticket NEVER triggers a duplicate breach or suspend
  const alreadyBreached: SupportTicket = {
    ...claimedTicket,
    sla_breached: true,
    slaBreachedAt: new Date(baseMs + 180_000).toISOString(),
  };
  const repeatSla = evaluateTicketSlaStatus(alreadyBreached, baseMs + 300_000);
  assert.equal(repeatSla.isBreached, true);
  assert.equal(repeatSla.shouldTriggerBreach, false);
  assert.equal(repeatSla.shouldSuspendStaff, false);

  // Unclaimed ticket past deadline breaches ticket ONLY (does NOT suspend any staff)
  const unclaimedTicket: SupportTicket = {
    ...legacyTicket,
    id: 'SOS-UNCLAIMED-1',
    responseDeadlineAt: deadlineIso,
  };
  const unclaimedBreach = evaluateTicketSlaStatus(unclaimedTicket, baseMs + 200_000);
  assert.equal(unclaimedBreach.shouldTriggerBreach, true);
  assert.equal(unclaimedBreach.shouldSuspendStaff, false);
  assert.equal(unclaimedBreach.responsibleStaffId, null);

  // Replied ticket stops SLA cleanly
  const repliedTicket: SupportTicket = {
    ...claimedTicket,
    firstStaffRepliedAt: new Date(baseMs + 60_000).toISOString(),
  };
  assert.equal(hasStaffOrAdminReply(repliedTicket), true);
  const metSla = evaluateTicketSlaStatus(repliedTicket, baseMs + 300_000);
  assert.equal(metSla.slaMet, true);
  assert.equal(metSla.shouldTriggerBreach, false);
  assert.equal(metSla.urgency, 'met');
});

test('15. Auto-suspend detection and stuck unreplied ticket release work accurately', () => {
  const autoSuspended = {
    status: 'suspended' as const,
    staffActive: false,
    suspendedReason: SOS_AUTO_SUSPEND_REASON,
    statusReason: SOS_AUTO_SUSPEND_REASON,
  };
  assert.equal(isAutoSuspendedForSla(autoSuspended), true);
  assert.equal(
    isAutoSuspendedForSla({ status: 'active' as const, staffActive: true, suspendedReason: '' }),
    false
  );

  const stuckUnreplied: SupportTicket = {
    id: 'SOS-STUCK-1',
    userId: 'U-1',
    userName: 'Ali',
    userEmail: 'ali@gmail.com',
    userPhone: '03001112222',
    subject: 'Help',
    message: 'hello',
    status: 'locked',
    lockedByStaffId: 'STF-LATE',
    createdAt: '2026-12-31T10:00:00.000Z',
  };
  const alreadyReplied: SupportTicket = {
    ...stuckUnreplied,
    id: 'SOS-REPLIED-1',
    status: 'in_progress',
    staffReply: 'Checking now',
    repliedAt: '2026-12-31T10:01:00.000Z',
  };
  const alreadySolved: SupportTicket = {
    ...stuckUnreplied,
    id: 'SOS-SOLVED-1',
    status: 'resolved',
  };

  assert.equal(shouldReleaseTicketOnStaffSuspend(stuckUnreplied, 'STF-LATE'), true);
  assert.equal(shouldReleaseTicketOnStaffSuspend(stuckUnreplied, 'STF-OTHER'), false);
  assert.equal(shouldReleaseTicketOnStaffSuspend(alreadyReplied, 'STF-LATE'), false);
  assert.equal(shouldReleaseTicketOnStaffSuspend(alreadySolved, 'STF-LATE'), false);
});
