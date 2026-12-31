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
export const STAFF_SOS_REWARD_RATE_PRESETS = [25, 50, 100] as const;
export const STAFF_MAX_SOS_REWARD_RATE_PKR = 5000;
export const STAFF_MAX_DAILY_SOS_QUOTA = 200;
export const STAFF_MAX_STATUS_REASON_LENGTH = 300;
export const STAFF_WITHDRAWAL_ALLOWED_DAYS = [15, 25] as const;
export const STAFF_WITHDRAWAL_WINDOW_LOCKED_EN =
  'Staff withdrawals are only open on the 15th and 25th of every month.';
export const STAFF_WITHDRAWAL_WINDOW_LOCKED_UR =
  'اسٹاف کی نکلوائی صرف ہر ماہ کی 15 اور 25 تاریخ کو کھلتی ہے۔';
export const SOS_REPLY_SLA_SECONDS = 180; // 3 minutes
export const SOS_REPLY_SLA_MS = SOS_REPLY_SLA_SECONDS * 1000;
export const SOS_AUTO_SUSPEND_REASON = 'Auto-suspended: SOS reply exceeded 3 minutes';
export const SOS_AUTO_SUSPEND_REASON_UR =
  'خودکار معطلی: SOS جواب کا وقت 3 منٹ سے تجاوز کر گیا';

export type StaffAccountControlState = 'active' | 'suspended' | 'blocked';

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

export function getStaffAccountControlState(
  user?: Pick<UserAccount, 'role' | 'staffActive' | 'status'> | null
): StaffAccountControlState {
  if (!user || user.role !== 'staff') return 'active';
  if (user.status === 'banned') return 'blocked';
  if (user.status === 'suspended' || user.staffActive === false) return 'suspended';
  return 'active';
}

export function isStaffSuspended(
  user?: Pick<UserAccount, 'role' | 'staffActive' | 'status'> | null
): boolean {
  return getStaffAccountControlState(user) === 'suspended';
}

export function isStaffBlocked(
  user?: Pick<UserAccount, 'role' | 'staffActive' | 'status'> | null
): boolean {
  return getStaffAccountControlState(user) === 'blocked';
}

export function isStaffAccountActive(user: Pick<UserAccount, 'role' | 'staffActive' | 'status'>): boolean {
  if (user.role !== 'staff') return true;
  return getStaffAccountControlState(user) === 'active';
}

/**
 * Resolves a staff member's live configured SOS reward rate (PKR per solved ticket).
 * Falls back safely to STAFF_SOS_SOLVED_BONUS_PKR (50) when unset or invalid.
 */
export function resolveStaffSosRewardRate(
  staffUser?: Pick<UserAccount, 'sosRewardRate'> | null
): number {
  const raw = Number(staffUser?.sosRewardRate);
  if (!Number.isFinite(raw) || raw <= 0) {
    return STAFF_SOS_SOLVED_BONUS_PKR;
  }
  const rounded = Math.round(raw);
  if (rounded < 1) return STAFF_SOS_SOLVED_BONUS_PKR;
  return Math.min(STAFF_MAX_SOS_REWARD_RATE_PKR, rounded);
}

/**
 * Normalizes a staff member's daily personal SOS quota (0 = global pool; 1..200 = personal schedule).
 */
export function normalizeDailySosQuota(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(STAFF_MAX_DAILY_SOS_QUOTA, Math.max(0, Math.round(num)));
}

export interface StaffManagementSettingsInput {
  sosRewardRate: number | string;
  dailySosQuota: number | string;
  controlState: StaffAccountControlState;
  statusReason?: string;
}

export interface StaffManagementSettingsValidation {
  valid: boolean;
  cleanRewardRate: number;
  cleanDailyQuota: number;
  controlState: StaffAccountControlState;
  cleanStatus: UserAccount['status'];
  cleanStaffActive: boolean;
  cleanStatusReason: string;
  errorEn?: string;
  errorUr?: string;
}

export function validateStaffManagementSettingsInput(
  input: StaffManagementSettingsInput
): StaffManagementSettingsValidation {
  const rawRate = Number(input.sosRewardRate);
  const rawQuota = input.dailySosQuota === '' ? 0 : Number(input.dailySosQuota);
  const cleanStatusReason = (input.statusReason || '')
    .trim()
    .slice(0, STAFF_MAX_STATUS_REASON_LENGTH);

  const controlState: StaffAccountControlState =
    input.controlState === 'suspended' || input.controlState === 'blocked'
      ? input.controlState
      : 'active';

  const cleanStatus: UserAccount['status'] =
    controlState === 'blocked'
      ? 'banned'
      : controlState === 'suspended'
      ? 'suspended'
      : 'active';

  const cleanStaffActive = controlState === 'active';

  if (!Number.isFinite(rawRate) || rawRate < 1 || rawRate > STAFF_MAX_SOS_REWARD_RATE_PKR) {
    return {
      valid: false,
      cleanRewardRate: STAFF_SOS_SOLVED_BONUS_PKR,
      cleanDailyQuota: 0,
      controlState,
      cleanStatus,
      cleanStaffActive,
      cleanStatusReason,
      errorEn: `Please enter a valid SOS reward rate between Rs. 1 and Rs. ${STAFF_MAX_SOS_REWARD_RATE_PKR}.`,
      errorUr: `براہ کرم Rs. 1 سے Rs. ${STAFF_MAX_SOS_REWARD_RATE_PKR} کے درمیان درست SOS بونس ریٹ درج کریں۔`,
    };
  }

  if (
    !Number.isFinite(rawQuota) ||
    rawQuota < 0 ||
    rawQuota > STAFF_MAX_DAILY_SOS_QUOTA ||
    !Number.isInteger(Math.round(rawQuota))
  ) {
    return {
      valid: false,
      cleanRewardRate: Math.round(rawRate),
      cleanDailyQuota: 0,
      controlState,
      cleanStatus,
      cleanStaffActive,
      cleanStatusReason,
      errorEn: `Daily SOS quota must be between 0 (global pool) and ${STAFF_MAX_DAILY_SOS_QUOTA}.`,
      errorUr: `یومیہ SOS کوٹہ 0 (گلوبل پول) سے ${STAFF_MAX_DAILY_SOS_QUOTA} کے درمیان ہونا چاہیے۔`,
    };
  }

  return {
    valid: true,
    cleanRewardRate: Math.round(rawRate),
    cleanDailyQuota: Math.round(rawQuota),
    controlState,
    cleanStatus,
    cleanStaffActive,
    cleanStatusReason: controlState === 'active' ? '' : cleanStatusReason,
  };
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
export function isTicketSolvedStatus(status?: string | null): boolean {
  return status === 'resolved' || status === 'solved';
}

export function isTicketLockedStatus(status?: string | null): boolean {
  return status === 'locked' || status === 'in_progress';
}

export function getTicketOwnerStaffId(ticket: Partial<SupportTicket>): string {
  return String(ticket.lockedByStaffId || ticket.assignedStaffId || '').trim();
}

export function computeResponseDeadlineAt(baseIsoOrMs: string | number): string {
  const baseMs =
    typeof baseIsoOrMs === 'number' ? baseIsoOrMs : Date.parse(String(baseIsoOrMs || ''));
  const validMs = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : Date.now();
  return new Date(validMs + SOS_REPLY_SLA_MS).toISOString();
}

export function hasStaffOrAdminReply(ticket: Partial<SupportTicket>): boolean {
  if (ticket.firstStaffRepliedAt || ticket.repliedAt) return true;
  if (typeof ticket.staffReply === 'string' && ticket.staffReply.trim().length > 0) return true;
  if (Array.isArray(ticket.messages)) {
    return ticket.messages.some(
      (m) =>
        (m?.senderRole === 'staff' || m?.senderRole === 'admin') &&
        String(m?.text || '').trim().length > 0
    );
  }
  return false;
}

export function isAutoSuspendedForSla(
  user?: Pick<UserAccount, 'status' | 'staffActive' | 'suspendedReason' | 'statusReason'> | null
): boolean {
  if (!user) return false;
  if (user.status !== 'suspended' && user.staffActive !== false) return false;
  const reason = `${user.suspendedReason || ''} ${user.statusReason || ''}`.toLowerCase();
  return reason.includes('auto-suspended') || reason.includes('exceeded 3 minutes') || reason.includes('sla');
}

export function shouldReleaseTicketOnStaffSuspend(
  ticket: Partial<SupportTicket>,
  suspendedStaffId: string
): boolean {
  const targetKey = String(suspendedStaffId || '').trim().toLowerCase();
  if (!targetKey) return false;
  if (isTicketSolvedStatus(ticket.status)) return false;
  if (hasStaffOrAdminReply(ticket)) return false;
  const ownerKey = getTicketOwnerStaffId(ticket).toLowerCase();
  const personalKey = String(ticket.personalQuotaForStaffId || '').trim().toLowerCase();
  return ownerKey === targetKey || personalKey === targetKey;
}

export type TicketSlaUrgency = 'none' | 'met' | 'safe' | 'warning' | 'critical' | 'breached';

export interface TicketSlaStatus {
  hasDeadline: boolean;
  deadlineMs: number | null;
  remainingMs: number | null;
  remainingSeconds: number | null;
  isBreached: boolean;
  shouldTriggerBreach: boolean;
  shouldSuspendStaff: boolean;
  responsibleStaffId: string | null;
  slaMet: boolean;
  urgency: TicketSlaUrgency;
}

/**
 * Pure, deterministic evaluator for the 3-minute SOS reply SLA.
 * - Legacy tickets without an explicit `responseDeadlineAt` NEVER auto-breach or auto-suspend.
 * - Replied or solved tickets NEVER trigger a new breach.
 * - Tickets already marked `sla_breached: true` NEVER trigger a duplicate breach (strictly idempotent).
 */
export function evaluateTicketSlaStatus(
  ticket: Partial<SupportTicket>,
  nowMs: number = Date.now()
): TicketSlaStatus {
  const ownerId = getTicketOwnerStaffId(ticket);
  const personalId = String(ticket.personalQuotaForStaffId || '').trim();
  const responsibleStaffId = ownerId || personalId || null;

  const deadlineMsRaw = ticket.responseDeadlineAt ? Date.parse(ticket.responseDeadlineAt) : NaN;
  const hasDeadline = Number.isFinite(deadlineMsRaw) && deadlineMsRaw > 0;
  const deadlineMs = hasDeadline ? deadlineMsRaw : null;

  const replied = hasStaffOrAdminReply(ticket);
  const solved = isTicketSolvedStatus(ticket.status);

  if (ticket.sla_breached === true) {
    return {
      hasDeadline,
      deadlineMs,
      remainingMs: 0,
      remainingSeconds: 0,
      isBreached: true,
      shouldTriggerBreach: false,
      shouldSuspendStaff: false,
      responsibleStaffId,
      slaMet: false,
      urgency: 'breached',
    };
  }

  if (replied || solved || ticket.slaCleared === true) {
    return {
      hasDeadline,
      deadlineMs,
      remainingMs: null,
      remainingSeconds: null,
      isBreached: false,
      shouldTriggerBreach: false,
      shouldSuspendStaff: false,
      responsibleStaffId,
      slaMet: ticket.slaMet !== false,
      urgency: hasDeadline ? 'met' : 'none',
    };
  }

  if (!hasDeadline || deadlineMs === null) {
    return {
      hasDeadline: false,
      deadlineMs: null,
      remainingMs: null,
      remainingSeconds: null,
      isBreached: false,
      shouldTriggerBreach: false,
      shouldSuspendStaff: false,
      responsibleStaffId,
      slaMet: false,
      urgency: 'none',
    };
  }

  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const expired = nowMs >= deadlineMs;

  if (expired) {
    return {
      hasDeadline: true,
      deadlineMs,
      remainingMs: 0,
      remainingSeconds: 0,
      isBreached: true,
      shouldTriggerBreach: true,
      shouldSuspendStaff: Boolean(responsibleStaffId),
      responsibleStaffId,
      slaMet: false,
      urgency: 'breached',
    };
  }

  const urgency: TicketSlaUrgency =
    remainingSeconds <= 30 ? 'critical' : remainingSeconds <= 60 ? 'warning' : 'safe';

  return {
    hasDeadline: true,
    deadlineMs,
    remainingMs,
    remainingSeconds,
    isBreached: false,
    shouldTriggerBreach: false,
    shouldSuspendStaff: false,
    responsibleStaffId,
    slaMet: false,
    urgency,
  };
}

export function formatSlaCountdown(remainingSeconds: number | null): string {
  if (remainingSeconds === null || !Number.isFinite(remainingSeconds)) return '--:--';
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getTicketPktDateKey(nowMs: number = Date.now()): string {
  const pktDate = new Date(nowMs + PKT_OFFSET_MS);
  const year = pktDate.getUTCFullYear();
  const month = String(pktDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(pktDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface StaffDailyQuotaCapStatus {
  todayPkt: string;
  dailyQuota: number;
  hasCap: boolean;
  claimedToday: number;
  solvedToday: number;
  remainingClaims: number | null;
  remainingSolves: number | null;
  canClaim: boolean;
  canSolve: boolean;
  capReachedForClaim: boolean;
  capReachedForSolve: boolean;
  reasonEn?: string;
  reasonUr?: string;
}

/**
 * Evaluates a staff member's strict PKT (Asia/Karachi) daily quota cap for BOTH claims and solves.
 * - If `dailySosQuota === 0`: global pool mode (uncapped).
 * - If `dailySosQuota > 0`: hard cap on BOTH new claims AND solved tickets for the current PKT date.
 * - Automatically resets counters to 0 when the PKT calendar day rolls over.
 */
export function evaluateDailyQuotaCap(
  staffUser: Pick<
    UserAccount,
    'dailySosQuota' | 'sosDailyQuotaDate' | 'sosClaimedTodayCount' | 'sosSolvedTodayCount'
  >,
  nowMs: number = Date.now()
): StaffDailyQuotaCapStatus {
  const todayPkt = getTicketPktDateKey(nowMs);
  const dailyQuota = normalizeDailySosQuota(staffUser?.dailySosQuota);
  const hasCap = dailyQuota > 0;
  const isSameDay = String(staffUser?.sosDailyQuotaDate || '').trim() === todayPkt;
  const rawClaimed = isSameDay ? Number(staffUser?.sosClaimedTodayCount ?? 0) : 0;
  const rawSolved = isSameDay ? Number(staffUser?.sosSolvedTodayCount ?? 0) : 0;
  const claimedToday = Number.isFinite(rawClaimed) && rawClaimed > 0 ? Math.floor(rawClaimed) : 0;
  const solvedToday = Number.isFinite(rawSolved) && rawSolved > 0 ? Math.floor(rawSolved) : 0;

  if (!hasCap) {
    return {
      todayPkt,
      dailyQuota: 0,
      hasCap: false,
      claimedToday,
      solvedToday,
      remainingClaims: null,
      remainingSolves: null,
      canClaim: true,
      canSolve: true,
      capReachedForClaim: false,
      capReachedForSolve: false,
    };
  }

  const remainingClaims = Math.max(0, dailyQuota - claimedToday);
  const remainingSolves = Math.max(0, dailyQuota - solvedToday);
  const capReachedForClaim = claimedToday >= dailyQuota;
  const capReachedForSolve = solvedToday >= dailyQuota;

  let reasonEn: string | undefined;
  let reasonUr: string | undefined;
  if (capReachedForSolve) {
    reasonEn = `Daily SOS quota reached (${solvedToday}/${dailyQuota} solved today in PKT). New claims and solves unlock tomorrow in PKT.`;
    reasonUr = `آج کا یومیہ SOS کوٹہ مکمل ہو چکا ہے (${solvedToday}/${dailyQuota} حل شدہ)۔ نئے ٹکٹ کل PKT وقت پر کھلیں گے۔`;
  } else if (capReachedForClaim) {
    reasonEn = `Daily SOS claim cap reached (${claimedToday}/${dailyQuota} claimed today in PKT). You cannot lock more tickets today.`;
    reasonUr = `آج کے یومیہ کلیم کی حد مکمل ہو چکی ہے (${claimedToday}/${dailyQuota})۔ آج مزید ٹکٹ لاک نہیں کر سکتے۔`;
  }

  return {
    todayPkt,
    dailyQuota,
    hasCap: true,
    claimedToday,
    solvedToday,
    remainingClaims,
    remainingSolves,
    canClaim: !capReachedForClaim && !capReachedForSolve,
    canSolve: !capReachedForSolve,
    capReachedForClaim,
    capReachedForSolve,
    reasonEn,
    reasonUr,
  };
}

export function getNextDailyQuotaCounters(
  staffUser: Pick<
    UserAccount,
    'dailySosQuota' | 'sosDailyQuotaDate' | 'sosClaimedTodayCount' | 'sosSolvedTodayCount'
  >,
  action: 'claim' | 'solve',
  nowMs: number = Date.now()
): {
  sosDailyQuotaDate: string;
  sosClaimedTodayCount: number;
  sosSolvedTodayCount: number;
} {
  const cap = evaluateDailyQuotaCap(staffUser, nowMs);
  return {
    sosDailyQuotaDate: cap.todayPkt,
    sosClaimedTodayCount: cap.claimedToday + (action === 'claim' ? 1 : 0),
    sosSolvedTodayCount: cap.solvedToday + (action === 'solve' ? 1 : 0),
  };
}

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
    Boolean(getTicketOwnerStaffId(ticket)) ||
    isTicketSolvedStatus(ticket.status)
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
 * Enforces Exclusive First-Claim Lock & Strict Staff-to-Staff Privacy:
 * - Broadcast unassigned open ticket: any active, non-suspended, non-blocked staff member
 *   within their PKT daily quota cap can click "Lock / Claim" atomically.
 * - Locked ticket: ONLY the claiming staff member can open the isolated chat, mark seen,
 *   send replies, and click "Mark as Solved".
 * - Strict privacy: NEVER exposes another staff member's name, ID, email, or stats to staff.
 * - Admin retains full oversight to unlock or reassign any non-resolved ticket if needed.
 */
export function evaluateStaffTicketAccess(
  ticket: SupportTicket,
  actor: Pick<UserAccount, 'id' | 'role'>
): StaffTicketAccessEvaluation {
  const isSolved = isTicketSolvedStatus(ticket.status);
  const ownerId = getTicketOwnerStaffId(ticket);
  const ownerKey = ownerId.toLowerCase();
  const actorKey = (actor.id || '').trim().toLowerCase();
  const personalOwnerKey = (ticket.personalQuotaForStaffId || '').trim().toLowerCase();
  const isPersonalForOther = Boolean(
    personalOwnerKey && actor.role === 'staff' && actorKey && personalOwnerKey !== actorKey
  );
  const isAdmin = actor.role === 'admin';
  const adminOwnerName = (ticket.assignedStaffName || ticket.assignedStaffEmail || ownerId || 'Staff').trim();
  const isUnassigned = !ownerKey;
  const isOwnedByMe = Boolean(ownerKey && actorKey && ownerKey === actorKey);
  const isLockedToOther =
    isPersonalForOther || Boolean(ownerKey && ownerKey !== actorKey && actor.role === 'staff');

  if (isPersonalForOther) {
    return {
      canOpen: false,
      canReply: false,
      canMarkSolved: false,
      isOwnedByMe: false,
      isLockedToOther: true,
      isUnassigned: false,
      isSolved,
      lockedByLabelEn: 'Assigned to another officer',
      lockedByLabelUr: 'دوسرے افسر کو تفویض شدہ',
      lockReasonEn: 'This SOS ticket is not available in your queue.',
      lockReasonUr: 'یہ SOS ٹکٹ آپ کی قطار میں دستیاب نہیں ہے۔',
    };
  }

  if (isLockedToOther) {
    return {
      canOpen: false,
      canReply: false,
      canMarkSolved: false,
      isOwnedByMe: false,
      isLockedToOther: true,
      isUnassigned: false,
      isSolved,
      lockedByLabelEn: 'Claimed by another officer',
      lockedByLabelUr: 'دوسرے افسر نے حاصل کر لیا ہے',
      lockReasonEn: 'This SOS ticket has already been claimed by another officer.',
      lockReasonUr: 'یہ SOS ٹکٹ پہلے ہی دوسرے افسر نے لاک کر لیا ہے۔',
    };
  }

  if (isSolved) {
    const solvedByMe =
      isOwnedByMe ||
      Boolean(
        ticket.solvedByStaffId &&
          actorKey &&
          ticket.solvedByStaffId.trim().toLowerCase() === actorKey
      );
    return {
      canOpen: isAdmin || solvedByMe,
      canReply: false,
      canMarkSolved: false,
      isOwnedByMe: isOwnedByMe || solvedByMe,
      isLockedToOther: !isAdmin && !solvedByMe && Boolean(ticket.solvedByStaffId),
      isUnassigned,
      isSolved: true,
      lockedByLabelEn: isAdmin
        ? ownerId
          ? `Solved by ${ticket.solvedByStaffName || adminOwnerName}`
          : undefined
        : solvedByMe
        ? 'Solved by You'
        : undefined,
      lockedByLabelUr: isAdmin
        ? ownerId
          ? `${ticket.solvedByStaffName || adminOwnerName} نے حل کیا`
          : undefined
        : solvedByMe
        ? 'آپ نے حل کیا'
        : undefined,
      lockReasonEn: 'This SOS conversation has already been marked as Solved.',
      lockReasonUr: 'یہ SOS مسئلہ پہلے ہی حل شدہ (Solved) قرار دیا جا چکا ہے۔',
    };
  }

  // Unassigned broadcast ticket: active staff under quota cap can claim & lock it atomically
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

  // Claimed/Locked to this staff member (or Admin supervising)
  return {
    canOpen: true,
    canReply: true,
    canMarkSolved: isOwnedByMe,
    isOwnedByMe,
    isLockedToOther: false,
    isUnassigned: false,
    isSolved: false,
    lockedByLabelEn: isOwnedByMe ? 'Locked to You' : isAdmin ? `Locked by ${adminOwnerName}` : 'Claimed by another officer',
    lockedByLabelUr: isOwnedByMe ? 'آپ کے نام لاک' : isAdmin ? `${adminOwnerName} کے پاس لاک ہے` : 'دوسرے افسر نے حاصل کر لیا ہے',
  };
}

/**
 * Evaluates whether a staff member can claim/lock a broadcast SOS ticket right now.
 * Enforces active/not-suspended/not-blocked status, exclusive ownership, and strict PKT daily quota cap.
 */
export function evaluateClaimEligibility(
  ticket: SupportTicket,
  staffUser: Pick<
    UserAccount,
    | 'id'
    | 'role'
    | 'staffActive'
    | 'status'
    | 'dailySosQuota'
    | 'sosDailyQuotaDate'
    | 'sosClaimedTodayCount'
    | 'sosSolvedTodayCount'
  >,
  nowMs: number = Date.now()
): {
  allowed: boolean;
  isAlreadyMine: boolean;
  isNewClaim: boolean;
  quotaCap: StaffDailyQuotaCapStatus;
  errorEn?: string;
  errorUr?: string;
} {
  const quotaCap = evaluateDailyQuotaCap(staffUser, nowMs);

  if (!staffUser || staffUser.role !== 'staff') {
    return {
      allowed: false,
      isAlreadyMine: false,
      isNewClaim: false,
      quotaCap,
      errorEn: 'Only active staff accounts can claim SOS tickets.',
      errorUr: 'صرف فعال اسٹاف اکاؤنٹس ہی SOS ٹکٹ کلیم کر سکتے ہیں۔',
    };
  }
  if (isStaffBlocked(staffUser)) {
    return {
      allowed: false,
      isAlreadyMine: false,
      isNewClaim: false,
      quotaCap,
      errorEn: 'Your staff account has been blocked by the Farm Admin.',
      errorUr: 'آپ کا اسٹاف اکاؤنٹ ایڈمن نے بلاک کر دیا ہے۔',
    };
  }
  if (isStaffSuspended(staffUser) || !isStaffAccountActive(staffUser)) {
    return {
      allowed: false,
      isAlreadyMine: false,
      isNewClaim: false,
      quotaCap,
      errorEn: 'Your ID is suspended. You cannot claim new SOS tickets.',
      errorUr: 'آپ کی آئی ڈی معطل ہے۔ آپ نئے SOS ٹکٹ کلیم نہیں کر سکتے۔',
    };
  }

  const access = evaluateStaffTicketAccess(ticket, staffUser);
  if (access.isLockedToOther || !access.canOpen) {
    return {
      allowed: false,
      isAlreadyMine: false,
      isNewClaim: false,
      quotaCap,
      errorEn: 'This SOS ticket has already been claimed by another officer.',
      errorUr: 'یہ SOS ٹکٹ پہلے ہی دوسرے افسر نے لاک کر لیا ہے۔',
    };
  }

  if (access.isSolved) {
    return {
      allowed: access.isOwnedByMe,
      isAlreadyMine: access.isOwnedByMe,
      isNewClaim: false,
      quotaCap,
      errorEn: access.isOwnedByMe
        ? undefined
        : 'This SOS ticket has already been solved.',
      errorUr: access.isOwnedByMe
        ? undefined
        : 'یہ SOS ٹکٹ پہلے ہی حل ہو چکا ہے۔',
    };
  }

  if (access.isOwnedByMe) {
    return {
      allowed: true,
      isAlreadyMine: true,
      isNewClaim: false,
      quotaCap,
    };
  }

  // New claim on an unassigned broadcast ticket: enforce strict PKT daily quota cap
  if (!quotaCap.canClaim) {
    return {
      allowed: false,
      isAlreadyMine: false,
      isNewClaim: false,
      quotaCap,
      errorEn: quotaCap.reasonEn || 'Daily SOS quota cap reached.',
      errorUr: quotaCap.reasonUr || 'آج کا یومیہ SOS کوٹہ مکمل ہو چکا ہے۔',
    };
  }

  return {
    allowed: true,
    isAlreadyMine: false,
    isNewClaim: true,
    quotaCap,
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

  if (isTicketSolvedStatus(ticket.status)) {
    return {
      allowed: false,
      mode,
      errorEn: 'Solved SOS tickets cannot be unlocked or reassigned.',
      errorUr: 'حل شدہ (Solved) SOS ٹکٹ کو ان لاک یا منتقل نہیں کیا جا سکتا۔',
    };
  }

  if (mode === 'unlock') {
    if (!getTicketOwnerStaffId(ticket)) {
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
 * Evaluates strict single-credit eligibility for the configured SOS Solved Bonus:
 * - Credited ONLY to the claiming/assigned locking staff member
 * - Credited ONLY once (blocked forever once rewarded === true, sosBonusPaid === true, or status is 'resolved'/'solved')
 * - Enforces strict PKT daily quota cap when `dailyQuotaCap` is provided and `dailySosQuota > 0`
 */
export function evaluateSosSolvedBonusEligibility(
  ticket: SupportTicket,
  staffUserId: string,
  configuredRewardRatePkr?: number,
  dailyQuotaCap?: StaffDailyQuotaCapStatus
): {
  eligible: boolean;
  bonusPkr: number;
  errorEn?: string;
  errorUr?: string;
} {
  const effectiveRate = resolveStaffSosRewardRate({ sosRewardRate: configuredRewardRatePkr });
  const ownerId = getTicketOwnerStaffId(ticket);
  const ownerKey = ownerId.toLowerCase();
  const staffKey = (staffUserId || '').trim().toLowerCase();

  if (!ownerKey) {
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: 'Claim and lock this SOS ticket first before marking it as Solved.',
      errorUr: 'مسئلہ حل شدہ قرار دینے سے پہلے اس ٹکٹ کو اپنے نام لاک کریں۔',
    };
  }

  if (ownerKey !== staffKey) {
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: 'Only the officer who claimed this ticket can mark it as Solved.',
      errorUr: 'صرف وہی افسر جس نے یہ ٹکٹ لاک کیا ہے اسے حل شدہ قرار دے سکتا ہے۔',
    };
  }

  if (ticket.rewarded === true || ticket.sosBonusPaid === true || isTicketSolvedStatus(ticket.status)) {
    const paidAmount =
      Number(ticket.sosBonusAmountPkr) > 0
        ? Math.round(Number(ticket.sosBonusAmountPkr))
        : effectiveRate;
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: `This ticket is already Solved and the Rs. ${paidAmount} SOS bonus has already been credited once.`,
      errorUr: `یہ ٹکٹ پہلے ہی حل شدہ ہے اور ${paidAmount} روپے SOS بونس ایک بار دیا جا چکا ہے۔`,
    };
  }

  if (dailyQuotaCap && dailyQuotaCap.hasCap && !dailyQuotaCap.canSolve) {
    return {
      eligible: false,
      bonusPkr: 0,
      errorEn: dailyQuotaCap.reasonEn || 'Daily SOS solve quota cap reached.',
      errorUr: dailyQuotaCap.reasonUr || 'آج کا یومیہ SOS حل کرنے کا کوٹہ مکمل ہو چکا ہے۔',
    };
  }

  return {
    eligible: true,
    bonusPkr: effectiveRate,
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


