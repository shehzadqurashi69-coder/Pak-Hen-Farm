/**
 * Pak Hen Farm - Pure Staff System, 30% Invite Commission & Messenger SOS Rules
 *
 * Zero React/Firebase runtime dependencies — 100% deterministic & unit-tested via node:test:
 * - Staff registration validation (Gmail, Phone, Password, Active Status) & phone normalization
 * - 30% Staff Invite Commission calculation for the separate Invite Commission Wallet
 * - Messenger SOS chat thread synthesis (backward-compatible with legacy tickets) & Sent/Seen status
 * - First-reply Staff ticket lock (prevents other staff from replying/taking over)
 * - Strict idempotent Rs. 50 SOS Solved Bonus eligibility (credited ONLY once to SOS Bonus Wallet)
 */

import { SupportTicket, SupportTicketMessage, UserAccount } from '../types/farm';

export const STAFF_INVITE_COMMISSION_RATE_PCT = 30;
export const STAFF_SOS_SOLVED_BONUS_PKR = 50;
export const STAFF_WITHDRAWAL_ALLOWED_DAYS = [15, 25] as const;
export const STAFF_WITHDRAWAL_WINDOW_LOCKED_EN =
  'Staff withdrawals are only open on the 15th and 25th of every month.';
export const STAFF_WITHDRAWAL_WINDOW_LOCKED_UR =
  'اسٹاف کی نکلوائی صرف ہر ماہ کی 15 اور 25 تاریخ کو کھلتی ہے۔';

const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_NAMES_UR = [
  'جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون',
  'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر',
];

export interface StaffWithdrawalDateWindow {
  isOpen: boolean;
  pktDay: number; // 1..31 in Asia/Karachi (UTC+5)
  pktDateStr: string; // YYYY-MM-DD in PKT
  nextEligibleDateIso: string; // YYYY-MM-DD in PKT
  nextEligibleDateLabelEn: string; // e.g. "January 15, 2027 (PKT)"
  nextEligibleDateLabelUr: string; // e.g. "15 جنوری 2027 (PKT)"
}

/**
 * Evaluates whether staff withdrawals are currently open in PKT (Asia/Karachi, UTC+5).
 * Strictly open ONLY when day of month in PKT === 15 or day === 25.
 * Does NOT apply to regular investor/user withdrawals.
 */
export function getStaffWithdrawalDateWindow(nowMs: number = Date.now()): StaffWithdrawalDateWindow {
  const pkt = new Date(nowMs + PKT_OFFSET_MS);
  const year = pkt.getUTCFullYear();
  const monthIdx = pkt.getUTCMonth(); // 0..11
  const day = pkt.getUTCDate(); // 1..31
  const pktDateStr = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const isOpen = day === 15 || day === 25;

  let nextYear = year;
  let nextMonthIdx = monthIdx;
  let nextDay = 15;

  if (day < 15) {
    nextDay = 15;
  } else if (day === 15) {
    nextDay = 15;
  } else if (day < 25) {
    nextDay = 25;
  } else if (day === 25) {
    nextDay = 25;
  } else {
    nextDay = 15;
    if (monthIdx === 11) {
      nextMonthIdx = 0;
      nextYear = year + 1;
    } else {
      nextMonthIdx = monthIdx + 1;
    }
  }

  const nextEligibleDateIso = `${nextYear}-${String(nextMonthIdx + 1).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
  const nextEligibleDateLabelEn = `${MONTH_NAMES_EN[nextMonthIdx]} ${nextDay}, ${nextYear} (PKT)`;
  const nextEligibleDateLabelUr = `${nextDay} ${MONTH_NAMES_UR[nextMonthIdx]} ${nextYear} (PKT)`;

  return {
    isOpen,
    pktDay: day,
    pktDateStr,
    nextEligibleDateIso,
    nextEligibleDateLabelEn,
    nextEligibleDateLabelUr,
  };
}

/**
 * Normalizes Pakistani & international phone inputs (e.g. "+92 300-1234567", "0300 123 4567")
 * to a canonical comparable form (e.g. "03001234567") so Staff can sign in reliably with phone.
 */
export function normalizeStaffPhone(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('0092') && digits.length >= 14) {
    return '0' + digits.slice(4);
  }
  if (digits.startsWith('92') && digits.length === 12) {
    return '0' + digits.slice(2);
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    return '0' + digits;
  }
  return digits;
}

export function looksLikePhoneIdentifier(identifier: string): boolean {
  const trimmed = String(identifier || '').trim();
  if (!trimmed || trimmed.includes('@')) return false;
  const digits = trimmed.replace(/\D+/g, '');
  return digits.length >= 10 && digits.length <= 15 && /^[\d+\-\s()]+$/.test(trimmed);
}

export interface StaffRegistrationInput {
  fullName?: string;
  email: string;
  phone: string;
  password: string;
  active: boolean;
}

export function validateStaffRegistrationInput(input: StaffRegistrationInput): {
  valid: boolean;
  errorEn?: string;
  errorUr?: string;
  cleanEmail: string;
  cleanPhone: string;
  normalizedPhone: string;
  cleanName: string;
} {
  const cleanEmail = String(input.email || '').trim().toLowerCase();
  const cleanPhone = String(input.phone || '').trim();
  const normalizedPhone = normalizeStaffPhone(cleanPhone);
  const cleanPassword = String(input.password || '').trim();
  const rawName = String(input.fullName || '').trim();
  const derivedName = cleanEmail.includes('@')
    ? cleanEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Farm Staff';
  const cleanName = rawName || derivedName;

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      valid: false,
      errorEn: 'Please enter a valid Gmail / email address for the staff member.',
      errorUr: 'براہ کرم اسٹاف ممبر کا درست جی میل / ای میل ایڈریس درج کریں۔',
      cleanEmail,
      cleanPhone,
      normalizedPhone,
      cleanName,
    };
  }

  if (!normalizedPhone || normalizedPhone.length < 10) {
    return {
      valid: false,
      errorEn: 'Please enter a valid staff phone number (at least 10 digits).',
      errorUr: 'براہ کرم اسٹاف ممبر کا درست موبائل نمبر درج کریں (کم از کم 10 ہندسے)۔',
      cleanEmail,
      cleanPhone,
      normalizedPhone,
      cleanName,
    };
  }

  if (cleanPassword.length < 6) {
    return {
      valid: false,
      errorEn: 'Staff password must be at least 6 characters long.',
      errorUr: 'اسٹاف پاس ورڈ کم از کم 6 حروف کا ہونا چاہیے۔',
      cleanEmail,
      cleanPhone,
      normalizedPhone,
      cleanName,
    };
  }

  return {
    valid: true,
    cleanEmail,
    cleanPhone,
    normalizedPhone,
    cleanName,
  };
}

export function generateStaffReferralCode(seed?: string): string {
  const base = (seed || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3);
  const rand = Math.floor(1000 + Math.random() * 9000).toString();
  return `STF-${base || 'PHF'}${rand}`;
}

export function isStaffAccountActive(user: Pick<UserAccount, 'role' | 'staffActive' | 'status'>): boolean {
  if (user.role !== 'staff') return true;
  if (user.staffActive === false) return false;
  if (user.status === 'suspended' || user.status === 'banned') return false;
  return true;
}

/**
 * Calculates Staff Invite Commission (default 30% of qualifying invited purchase amount)
 * credited strictly to the Staff Invite Commission Wallet.
 */
export function calculateStaffInviteCommission(
  purchaseAmountPkr: number,
  commissionRatePct: number = STAFF_INVITE_COMMISSION_RATE_PCT
): number {
  const amt = Math.max(0, Number(purchaseAmountPkr) || 0);
  const pct = Math.max(0, Math.min(100, Number(commissionRatePct) || STAFF_INVITE_COMMISSION_RATE_PCT));
  if (amt <= 0 || pct <= 0) return 0;
  return Math.round((amt * pct) / 100);
}

/**
 * Normalizes any SupportTicket (new Messenger format or legacy single-message ticket)
 * into an ordered Messenger chat thread of messages.
 */
export function normalizeTicketMessages(ticket: SupportTicket): SupportTicketMessage[] {
  if (Array.isArray(ticket.messages) && ticket.messages.length > 0) {
    return [...ticket.messages].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
  }

  const synthesized: SupportTicketMessage[] = [];
  if (ticket.message) {
    synthesized.push({
      id: `${ticket.id}-msg-0`,
      senderRole: 'user',
      senderId: ticket.userId,
      senderName: ticket.userName || 'Investor',
      text: ticket.message,
      createdAt: ticket.createdAt,
      seenByStaffAt: ticket.seenByStaffAt || (ticket.read || ticket.staffReply ? ticket.repliedAt || ticket.createdAt : undefined),
    });
  }
  if (ticket.staffReply) {
    synthesized.push({
      id: `${ticket.id}-reply-0`,
      senderRole: 'staff',
      senderId: ticket.assignedStaffId || 'STAFF-PORTAL',
      senderName: ticket.assignedStaffName || 'Farm Staff',
      text: ticket.staffReply,
      createdAt: ticket.repliedAt || ticket.createdAt,
    });
  }
  return synthesized;
}

/**
 * Returns 'seen' when a user's SOS message has been opened/viewed by Staff/Admin,
 * otherwise 'sent'.
 */
export function getUserMessageDeliveryStatus(
  ticket: SupportTicket,
  msg: SupportTicketMessage
): 'sent' | 'seen' {
  if (msg.senderRole !== 'user') return 'seen';
  if (
    msg.seenByStaffAt ||
    ticket.seenByStaff === true ||
    Boolean(ticket.seenByStaffAt) ||
    ticket.read === true ||
    Boolean(ticket.assignedStaffId) ||
    ticket.status === 'resolved'
  ) {
    return 'seen';
  }
  return 'sent';
}

export interface StaffTicketAccessEvaluation {
  canOpen: boolean;
  canReply: boolean;
  canMarkSolved: boolean;
  isOwnedByMe: boolean;
  isLockedToOther: boolean;
  isUnassigned: boolean;
  isSolved: boolean;
  lockedByLabelEn?: string;
  lockedByLabelUr?: string;
  lockReasonEn?: string;
  lockReasonUr?: string;
}

/**
 * Enforces Immediate Lock-on-Open Staff Ownership:
 * - Unassigned open ticket: any active staff member can click "Open", which IMMEDIATELY locks
 *   the ticket to that staff member's ID/name and moves it under "My Locked".
 * - Locked ticket: ONLY the locking staff member can open the isolated chat, mark seen,
 *   send replies, and click "Mark as Solved" (+Rs. 50 once).
 * - Other staff members see "Locked by [Staff Name]" and are STRICTLY blocked from opening,
 *   replying to, or taking over the ticket.
 * - Admin retains full oversight to unlock or reassign any non-resolved ticket if needed.
 */
export function evaluateStaffTicketAccess(
  ticket: SupportTicket,
  actor: Pick<UserAccount, 'id' | 'role'>
): StaffTicketAccessEvaluation {
  const isSolved = ticket.status === 'resolved';
  const assignedId = (ticket.assignedStaffId || '').trim();
  const assignedKey = assignedId.toLowerCase();
  const actorKey = (actor.id || '').trim().toLowerCase();
  const ownerName = (ticket.assignedStaffName || ticket.assignedStaffEmail || 'another staff member').trim();
  const isUnassigned = !assignedKey;
  const isOwnedByMe = Boolean(assignedKey && actorKey && assignedKey === actorKey);
  const isLockedToOther = Boolean(assignedKey && assignedKey !== actorKey && actor.role === 'staff');

  if (isLockedToOther) {
    return {
      canOpen: false,
      canReply: false,
      canMarkSolved: false,
      isOwnedByMe: false,
      isLockedToOther: true,
      isUnassigned: false,
      isSolved,
      lockedByLabelEn: `Locked by ${ownerName}`,
      lockedByLabelUr: `${ownerName} کے پاس لاک ہے`,
      lockReasonEn: `Locked by ${ownerName}. Other staff members cannot open or reply to this ticket.`,
      lockReasonUr: `یہ ٹکٹ ${ownerName} کے پاس لاک ہے۔ دیگر اسٹاف اسے کھول یا جواب نہیں دے سکتے۔`,
    };
  }

  if (isSolved) {
    return {
      canOpen: true,
      canReply: false,
      canMarkSolved: false,
      isOwnedByMe,
      isLockedToOther: false,
      isUnassigned,
      isSolved: true,
      lockedByLabelEn: assignedId ? `Solved by ${ticket.solvedByStaffName || ownerName}` : undefined,
      lockedByLabelUr: assignedId ? `${ticket.solvedByStaffName || ownerName} نے حل کیا` : undefined,
      lockReasonEn: 'This SOS conversation has already been marked as Solved.',
      lockReasonUr: 'یہ SOS مسئلہ پہلے ہی حل شدہ (Solved) قرار دیا جا چکا ہے۔',
    };
  }

  // Unassigned ticket: active staff can click "Open" to claim & lock it immediately
  if (isUnassigned) {
    return {
      canOpen: true,
      canReply: true,
      canMarkSolved: false,
      isOwnedByMe: false,
      isLockedToOther: false,
      isUnassigned: true,
      isSolved: false,
    };
  }

  // Assigned/Locked to this staff member (or Admin supervising)
  return {
    canOpen: true,
    canReply: true,
    canMarkSolved: isOwnedByMe,
    isOwnedByMe,
    isLockedToOther: false,
    isUnassigned: false,
    isSolved: false,
    lockedByLabelEn: isOwnedByMe ? 'Locked to You' : `Locked by ${ownerName}`,
    lockedByLabelUr: isOwnedByMe ? 'آپ کے نام لاک' : `${ownerName} کے پاس لاک ہے`,
  };
}

/**
 * Evaluates Admin-only Unlock or Reassign action so no locked SOS ticket ever gets stuck permanently.
 */
export function evaluateAdminTicketUnlockOrReassign(
  ticket: SupportTicket,
  adminActor: Pick<UserAccount, 'id' | 'role'>,
  targetStaff?: Pick<UserAccount, 'id' | 'role' | 'staffActive' | 'status' | 'fullName' | 'email'> | null
): {
  allowed: boolean;
  mode: 'unlock' | 'reassign';
  errorEn?: string;
  errorUr?: string;
} {
  const mode: 'unlock' | 'reassign' = targetStaff ? 'reassign' : 'unlock';

  if (!adminActor || adminActor.role !== 'admin') {
    return {
      allowed: false,
      mode,
      errorEn: 'Only the Farm Admin can unlock or reassign a locked SOS ticket.',
      errorUr: 'صرف فارم ایڈمن ہی لاک شدہ SOS ٹکٹ کو ان لاک یا دوسرے اسٹاف کو منتقل کر سکتا ہے۔',
    };
  }

  if (ticket.status === 'resolved') {
    return {
      allowed: false,
      mode,
      errorEn: 'Solved SOS tickets cannot be unlocked or reassigned.',
      errorUr: 'حل شدہ (Solved) SOS ٹکٹ کو ان لاک یا منتقل نہیں کیا جا سکتا۔',
    };
  }

  if (mode === 'unlock') {
    if (!ticket.assignedStaffId) {
      return {
        allowed: false,
        mode,
        errorEn: 'This SOS ticket is already unassigned.',
        errorUr: 'یہ SOS ٹکٹ پہلے ہی ان لاک (Unassigned) ہے۔',
      };
    }
    return { allowed: true, mode };
  }

  if (!targetStaff || targetStaff.role !== 'staff' || !isStaffAccountActive(targetStaff)) {
    return {
      allowed: false,
      mode,
      errorEn: 'Please select an active staff member to reassign this ticket.',
      errorUr: 'براہ کرم اس ٹکٹ کو منتقل کرنے کے لیے ایک فعال اسٹاف ممبر منتخب کریں۔',
    };
  }

  return { allowed: true, mode };
}

/**
 * Evaluates strict single-credit eligibility for the Rs. 50 SOS Solved Bonus:
 * - Credited ONLY to the assigned locking staff member
 * - Credited ONLY once (blocked forever once sosBonusPaid === true or status === 'resolved')
 */
export function evaluateSosSolvedBonusEligibility(
  ticket: SupportTicket,
  staffUserId: string
): {
  eligible: boolean;
  bonusPkr: number;
  errorEn?: string;
  errorUr?: string;
} {
  const assignedId = (ticket.assignedStaffId || '').trim();
  const assignedKey = assignedId.toLowerCase();
  const staffKey = (staffUserId || '').trim().toLowerCase();

  if (!assignedKey) {
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: 'Open and lock this SOS ticket first before marking it as Solved.',
      errorUr: 'مسئلہ حل شدہ قرار دینے سے پہلے اس ٹکٹ کو کھول کر اپنے نام لاک کریں۔',
    };
  }

  if (assignedKey !== staffKey) {
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: `Only the assigned staff member (${ticket.assignedStaffName || assignedId}) can mark this ticket as Solved.`,
      errorUr: `صرف متعلقہ اسٹاف ممبر (${ticket.assignedStaffName || assignedId}) ہی اس ٹکٹ کو حل شدہ قرار دے سکتا ہے۔`,
    };
  }

  if (ticket.sosBonusPaid === true || ticket.status === 'resolved') {
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: `This ticket is already Solved and the Rs. ${STAFF_SOS_SOLVED_BONUS_PKR} SOS bonus has already been credited once.`,
      errorUr: `یہ ٹکٹ پہلے ہی حل شدہ ہے اور ${STAFF_SOS_SOLVED_BONUS_PKR} روپے SOS بونس ایک بار دیا جا چکا ہے۔`,
    };
  }

  return {
    eligible: true,
    bonusPkr: STAFF_SOS_SOLVED_BONUS_PKR,
  };
}

export const STAFF_MIN_WITHDRAWAL_PKR = 25;
export type StaffPayoutMethod = 'JazzCash' | 'Easypaisa';

export interface StaffWalletBreakdown {
  inviteWalletBalance: number;
  sosWalletBalance: number;
  combinedWithdrawableBalance: number;
}

/**
 * Calculates live Staff balances across Invite Commission Wallet + SOS Bonus Wallet.
 */
export function getStaffWalletBreakdown(
  staffUser: Pick<UserAccount, 'staffInviteWalletBalance' | 'staffSosWalletBalance'> | null | undefined
): StaffWalletBreakdown {
  const inviteWalletBalance = Math.max(
    0,
    Math.round(Number(staffUser?.staffInviteWalletBalance ?? 0) || 0)
  );
  const sosWalletBalance = Math.max(
    0,
    Math.round(Number(staffUser?.staffSosWalletBalance ?? 0) || 0)
  );
  return {
    inviteWalletBalance,
    sosWalletBalance,
    combinedWithdrawableBalance: inviteWalletBalance + sosWalletBalance,
  };
}

export interface StaffWithdrawalPlan {
  valid: boolean;
  errorEn?: string;
  errorUr?: string;
  amount: number;
  payoutMethod: StaffPayoutMethod;
  cleanAccountNumber: string;
  cleanAccountTitle: string;
  inviteWalletBalanceBefore: number;
  sosWalletBalanceBefore: number;
  combinedBalanceBefore: number;
  deductedFromSosWallet: number;
  deductedFromInviteWallet: number;
  nextSosWalletBalance: number;
  nextInviteWalletBalance: number;
  nextCombinedBalance: number;
}

/**
 * Validates a Staff withdrawal request against the combined withdrawable balance
 * (Invite Commission Wallet + SOS Bonus Wallet) and computes a deterministic,
 * non-negative deduction split across both wallets.
 */
export function evaluateStaffWithdrawalRequest(params: {
  staffUser: Pick<UserAccount, 'role' | 'staffActive' | 'status' | 'staffInviteWalletBalance' | 'staffSosWalletBalance'>;
  amount: number;
  payoutMethod: StaffPayoutMethod;
  accountNumber: string;
  accountTitle: string;
  nowMs?: number;
}): StaffWithdrawalPlan {
  const breakdown = getStaffWalletBreakdown(params.staffUser);
  const requestedAmount = Math.round(Number(params.amount) || 0);
  const payoutMethod: StaffPayoutMethod =
    params.payoutMethod === 'JazzCash' ? 'JazzCash' : 'Easypaisa';
  const cleanAccountNumber = String(params.accountNumber || '').trim();
  const cleanAccountTitle = String(params.accountTitle || '').trim();

  const fail = (errorEn: string, errorUr: string): StaffWithdrawalPlan => ({
    valid: false,
    errorEn,
    errorUr,
    amount: requestedAmount,
    payoutMethod,
    cleanAccountNumber,
    cleanAccountTitle,
    inviteWalletBalanceBefore: breakdown.inviteWalletBalance,
    sosWalletBalanceBefore: breakdown.sosWalletBalance,
    combinedBalanceBefore: breakdown.combinedWithdrawableBalance,
    deductedFromSosWallet: 0,
    deductedFromInviteWallet: 0,
    nextSosWalletBalance: breakdown.sosWalletBalance,
    nextInviteWalletBalance: breakdown.inviteWalletBalance,
    nextCombinedBalance: breakdown.combinedWithdrawableBalance,
  });

  if (params.staffUser.role !== 'staff') {
    return fail(
      'Only authorized staff accounts can submit a Staff withdrawal request.',
      'صرف مجاز اسٹاف اکاؤنٹس ہی اسٹاف نکلوائی کی درخواست جمع کروا سکتے ہیں۔'
    );
  }

  if (!isStaffAccountActive(params.staffUser)) {
    return fail(
      'Your staff account is currently inactive or suspended. Withdrawals are locked.',
      'آپ کا اسٹاف اکاؤنٹ فی الحال غیر فعال یا معطل ہے۔ نکلوائی بند ہے۔'
    );
  }

  const dateWindow = getStaffWithdrawalDateWindow(params.nowMs ?? Date.now());
  if (!dateWindow.isOpen) {
    return fail(
      `${STAFF_WITHDRAWAL_WINDOW_LOCKED_EN} Next eligible date: ${dateWindow.nextEligibleDateLabelEn}.`,
      `${STAFF_WITHDRAWAL_WINDOW_LOCKED_UR} اگلی مقررہ تاریخ: ${dateWindow.nextEligibleDateLabelUr}۔`
    );
  }

  if (breakdown.combinedWithdrawableBalance < STAFF_MIN_WITHDRAWAL_PKR) {
    return fail(
      `Minimum Rs. ${STAFF_MIN_WITHDRAWAL_PKR} combined balance is required to withdraw (available: Rs. ${breakdown.combinedWithdrawableBalance.toLocaleString()}).`,
      `نکلوائی کے لیے کم از کم ${STAFF_MIN_WITHDRAWAL_PKR} روپے مجموعی بیلنس ضروری ہے (موجودہ بیلنس: ${breakdown.combinedWithdrawableBalance.toLocaleString()} روپے)۔`
    );
  }

  if (!Number.isFinite(requestedAmount) || requestedAmount < STAFF_MIN_WITHDRAWAL_PKR) {
    return fail(
      `Please enter a valid withdrawal amount of at least Rs. ${STAFF_MIN_WITHDRAWAL_PKR}.`,
      `براہ کرم کم از کم ${STAFF_MIN_WITHDRAWAL_PKR} روپے کی درست نکلوائی رقم درج کریں۔`
    );
  }

  if (requestedAmount > breakdown.combinedWithdrawableBalance) {
    return fail(
      `Requested amount (Rs. ${requestedAmount.toLocaleString()}) exceeds your combined available balance of Rs. ${breakdown.combinedWithdrawableBalance.toLocaleString()}.`,
      `درخواست کردہ رقم (${requestedAmount.toLocaleString()} روپے) آپ کے مجموعی دستیاب بیلنس (${breakdown.combinedWithdrawableBalance.toLocaleString()} روپے) سے زیادہ ہے۔`
    );
  }

  if (cleanAccountTitle.length < 2) {
    return fail(
      'Please enter the payout account holder name / title.',
      'براہ کرم ادائیگی حاصل کرنے والے اکاؤنٹ ہولڈر کا نام / ٹائٹل درج کریں۔'
    );
  }

  const normalizedDigits = normalizeStaffPhone(cleanAccountNumber);
  if (!normalizedDigits || normalizedDigits.length < 10) {
    return fail(
      `Please enter a valid ${payoutMethod} mobile/account number (at least 10 digits).`,
      `براہ کرم درست ${payoutMethod} موبائل یا اکاؤنٹ نمبر درج کریں (کم از کم 10 ہندسے)۔`
    );
  }

  // Deduct cleanly from SOS Bonus Wallet first, then remaining from Invite Commission Wallet
  const deductedFromSosWallet = Math.min(breakdown.sosWalletBalance, requestedAmount);
  const deductedFromInviteWallet = requestedAmount - deductedFromSosWallet;
  const nextSosWalletBalance = breakdown.sosWalletBalance - deductedFromSosWallet;
  const nextInviteWalletBalance = breakdown.inviteWalletBalance - deductedFromInviteWallet;

  return {
    valid: true,
    amount: requestedAmount,
    payoutMethod,
    cleanAccountNumber,
    cleanAccountTitle,
    inviteWalletBalanceBefore: breakdown.inviteWalletBalance,
    sosWalletBalanceBefore: breakdown.sosWalletBalance,
    combinedBalanceBefore: breakdown.combinedWithdrawableBalance,
    deductedFromSosWallet,
    deductedFromInviteWallet,
    nextSosWalletBalance,
    nextInviteWalletBalance,
    nextCombinedBalance: nextSosWalletBalance + nextInviteWalletBalance,
  };
}

/**
 * Computes exact refund balances across both staff wallets when an Admin rejects
 * a pending staff withdrawal request.
 */
export function computeStaffWithdrawalRefundBalances(params: {
  currentInviteWalletBalance: number;
  currentSosWalletBalance: number;
  withdrawalAmount: number;
  deductedFromInviteWallet?: number;
  deductedFromSosWallet?: number;
}): StaffWalletBreakdown {
  const currentInvite = Math.max(0, Math.round(Number(params.currentInviteWalletBalance) || 0));
  const currentSos = Math.max(0, Math.round(Number(params.currentSosWalletBalance) || 0));
  const hasExplicitSplit =
    params.deductedFromInviteWallet !== undefined || params.deductedFromSosWallet !== undefined;

  const refundInvite = hasExplicitSplit
    ? Math.max(0, Math.round(Number(params.deductedFromInviteWallet) || 0))
    : 0;
  const refundSos = hasExplicitSplit
    ? Math.max(0, Math.round(Number(params.deductedFromSosWallet) || 0))
    : Math.max(0, Math.round(Number(params.withdrawalAmount) || 0));

  const nextInvite = currentInvite + refundInvite;
  const nextSos = currentSos + refundSos;
  return {
    inviteWalletBalance: nextInvite,
    sosWalletBalance: nextSos,
    combinedWithdrawableBalance: nextInvite + nextSos,
  };
}


