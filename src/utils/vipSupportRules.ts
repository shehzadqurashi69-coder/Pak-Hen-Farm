/**
 * Pak Hen Farm - Pure Conditional VIP Support Officer Display & Privacy Rules
 *
 * Strictly enforces:
 * - Users with <= 500 hens see ONLY generic "Support Team" / Staff ID (NO photo, name, Gmail, phone).
 * - Users with > 500 hens see the "Assigned Support Officer" card once a staff member replies:
 *   profilePhotoUrl (NEVER liveCaptureUrl), fullName, email, phone.
 * - Zero React/Firebase imports for 100% deterministic node:test coverage.
 */

import {
  AssignedSupportOfficerPublicCard,
  SupportTicket,
  SupportTicketMessage,
  UserAccount,
} from '../types/farm';
import { calculateActiveHens } from './farmRules';
import { normalizeTicketMessages } from './staffRules';
import { isSafeImageUrl } from './staffVerificationRules';

export const VIP_SUPPORT_MIN_HENS_EXCLUSIVE = 500;

export function resolveUserHenCountForVip(
  user?: Pick<UserAccount, 'activeHens' | 'packages'> | null
): number {
  if (!user) return 0;
  const fieldCount = Number(user.activeHens ?? 0);
  const safeField = Number.isFinite(fieldCount) && fieldCount > 0 ? fieldCount : 0;
  const pkgCount = calculateActiveHens(Array.isArray(user.packages) ? user.packages : []);
  return Math.max(safeField, pkgCount);
}

export function isVipSupportEligible(henCount: number): boolean {
  return Number.isFinite(henCount) && henCount > VIP_SUPPORT_MIN_HENS_EXCLUSIVE;
}

export function hasStaffRepliedToTicket(ticket?: SupportTicket | null): boolean {
  if (!ticket) return false;
  if (typeof ticket.staffReply === 'string' && ticket.staffReply.trim().length > 0) {
    return true;
  }
  const msgs = normalizeTicketMessages(ticket);
  return msgs.some((m) => m.senderRole === 'staff');
}

/**
 * Projects a raw staff UserAccount down to a strict privacy-safe allowlist card.
 * `liveCaptureUrl`, `password`, wallet balances, and internal fields are NEVER included.
 */
export function buildSafePublicOfficerCard(
  staffId: string,
  staffSource?: Partial<Pick<UserAccount, 'id' | 'fullName' | 'email' | 'phone' | 'profilePhotoUrl'>> | null,
  fallbackTicket?: Pick<SupportTicket, 'assignedStaffId' | 'assignedStaffName' | 'assignedStaffEmail'> | null
): AssignedSupportOfficerPublicCard | null {
  const cleanId = (staffSource?.id || staffId || fallbackTicket?.assignedStaffId || '').trim();
  const fullName = (staffSource?.fullName || fallbackTicket?.assignedStaffName || '').trim();
  const email = (staffSource?.email || fallbackTicket?.assignedStaffEmail || '').trim();
  const phone = (staffSource?.phone || '').trim();
  const rawPhoto = (staffSource?.profilePhotoUrl || '').trim();
  const profilePhotoUrl = rawPhoto && isSafeImageUrl(rawPhoto) ? rawPhoto : undefined;

  if (!cleanId && !fullName && !email && !phone) {
    return null;
  }

  return {
    staffId: cleanId || 'STAFF',
    fullName: fullName || 'Support Officer',
    email,
    phone,
    ...(profilePhotoUrl ? { profilePhotoUrl } : {}),
  };
}

export interface TicketSupportDisplayDecision {
  showVipCard: boolean;
  isVipEligible: boolean;
  hasStaffReply: boolean;
  genericLabelEn: string;
  genericLabelUr: string;
  officer: AssignedSupportOfficerPublicCard | null;
}

export function resolveTicketSupportDisplay(params: {
  ticket?: SupportTicket | null;
  userHenCount: number;
  officerByStaffId?: Record<string, AssignedSupportOfficerPublicCard>;
}): TicketSupportDisplayDecision {
  const { ticket, userHenCount, officerByStaffId } = params;
  const isVipEligible = isVipSupportEligible(userHenCount);
  const hasStaffReply = hasStaffRepliedToTicket(ticket);
  const staffId = (ticket?.assignedStaffId || '').trim();

  const genericLabelEn = staffId ? `Support Team (${staffId})` : 'Support Team';
  const genericLabelUr = staffId ? `سپورٹ ٹیم (${staffId})` : 'سپورٹ ٹیم';

  if (!ticket || !isVipEligible || !hasStaffReply) {
    return {
      showVipCard: false,
      isVipEligible,
      hasStaffReply,
      genericLabelEn,
      genericLabelUr,
      officer: null,
    };
  }

  const liveCard = staffId && officerByStaffId ? officerByStaffId[staffId] : undefined;
  const officer = liveCard
    ? buildSafePublicOfficerCard(staffId, liveCard, ticket)
    : buildSafePublicOfficerCard(staffId, null, ticket);

  return {
    showVipCard: Boolean(officer),
    isVipEligible,
    hasStaffReply,
    genericLabelEn,
    genericLabelUr,
    officer,
  };
}

export function getDisplaySenderLabelForUserTicket(
  msg: SupportTicketMessage,
  ticket: SupportTicket,
  userHenCount: number,
  lang: 'en' | 'ur',
  officerByStaffId?: Record<string, AssignedSupportOfficerPublicCard>
): string {
  const isUr = lang === 'ur';
  if (msg.senderRole === 'user') return isUr ? 'آپ' : 'You';
  if (msg.senderRole === 'admin') return isUr ? 'فارم ایڈمن' : 'Farm Admin';

  if (isVipSupportEligible(userHenCount)) {
    const staffId = (msg.senderId || ticket.assignedStaffId || '').trim();
    const liveCard = staffId && officerByStaffId ? officerByStaffId[staffId] : undefined;
    return liveCard?.fullName || msg.senderName || ticket.assignedStaffName || (isUr ? 'اسپورٹ آفیسر' : 'Support Officer');
  }

  return isUr ? 'سپورٹ ٹیم' : 'Support Team';
}

/**
 * Strips staff PII from a SupportTicket before exposing it to users with <= 500 hens
 * or before caching any ticket in browser localStorage.
 */
export function sanitizeTicketForPrivacy(ticket: SupportTicket): SupportTicket {
  const cleanMessages = Array.isArray(ticket.messages)
    ? ticket.messages.map((m) =>
        m.senderRole === 'staff'
          ? {
              ...m,
              senderName: 'Support Team',
            }
          : m
      )
    : undefined;

  return {
    ...ticket,
    assignedStaffName: undefined,
    assignedStaffEmail: undefined,
    seenByStaffName: undefined,
    solvedByStaffName: undefined,
    ...(cleanMessages ? { messages: cleanMessages } : {}),
  };
}
