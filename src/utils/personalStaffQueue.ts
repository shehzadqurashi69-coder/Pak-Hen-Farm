/**
 * Pak Hen Farm - Pure Per-Staff Personal Daily Staggered SOS Quota & Strict Staff Privacy Helpers
 *
 * When Admin assigns a positive `dailySosQuota` (1..200) to ANY active staff member:
 * - Generates a deterministic, randomized staggered schedule across 11:00 AM – 11:00 PM PKT (UTC+5).
 * - If updated mid-day inside 11:00–23:00 PKT, starts immediately with the next due ticket and
 *   staggers all remaining slots naturally through 11:00 PM PKT.
 * - Strictly skips suspended or blocked staff accounts.
 * - Zero hardcoded staff emails, IDs, rates, or quotas.
 * - Deterministic ticket IDs (`sos_<YYYY-MM-DD>_<staffKey>_<slot>`) guarantee page refreshes
 *   or redeploys never duplicate tickets.
 * - Strict staff-to-staff privacy: a staff member NEVER sees tickets assigned to, owned by,
 *   or solved by another staff member (even when on the Global Pool `dailySosQuota === 0`).
 */

import { PersonalStaffQuotaState, SupportTicket, SupportTicketMessage, UserAccount } from '../types/farm';
import {
  MIN_LIVE_DRIP_GAP_MS,
  MIN_SLOT_GAP_MS,
  SOS_EVAL_PERSONAS,
  getPktDateString,
} from './sosEvalQueue';
import {
  computeResponseDeadlineAt,
  isStaffAccountActive,
  isTicketSolvedStatus,
  normalizeDailySosQuota,
} from './staffRules';

export const PERSONAL_QUOTA_WINDOW_START_HOUR_PKT = 11; // 11:00 AM PKT
export const PERSONAL_QUOTA_WINDOW_END_HOUR_PKT = 23; // 11:00 PM PKT
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeStaffKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

export function sanitizePersonalStaffIdPart(staffId: string): string {
  const cleaned = String(staffId || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '');
  return cleaned.slice(0, 24) || 'STAFF';
}

export function buildPersonalQuotaStateDocId(staffId: string): string {
  return `personalSosQuota_${sanitizePersonalStaffIdPart(staffId).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 18)}`;
}

/**
 * Deterministic per-staff, per-day ticket ID: `sos_{date}_{staffId}_{index}`
 * Guarantees refreshes, concurrent tabs, or redeploys never duplicate tickets.
 */
export function buildPersonalQuotaTicketId(
  staffId: string,
  pktDateStr: string,
  slot: number
): string {
  const staffPart = sanitizePersonalStaffIdPart(staffId);
  const slotPart = String(slot).padStart(3, '0');
  return `sos_${pktDateStr}_${staffPart}_${slotPart}`;
}

export function getPersonalQuotaWindowBoundsMs(pktDateStr: string): {
  startMs: number;
  endMs: number;
} {
  const [y, m, d] = pktDateStr.split('-').map((n) => Number(n));
  const startMs =
    Date.UTC(y, m - 1, d, PERSONAL_QUOTA_WINDOW_START_HOUR_PKT, 0, 0, 0) - PKT_OFFSET_MS;
  const endMs =
    Date.UTC(y, m - 1, d, PERSONAL_QUOTA_WINDOW_END_HOUR_PKT, 0, 0, 0) - PKT_OFFSET_MS;
  return { startMs, endMs };
}

/**
 * Generates deterministically staggered timestamps (ms UTC) inside 11:00–23:00 PKT
 * for `dailyQuota` slots with randomized natural spacing and minimum gap enforcement.
 * When `startAfterMs` is supplied inside the active day window (mid-day activation/increase),
 * slot `releasedCount + 1` starts immediately at `startAfterMs` and remaining slots stagger through 23:00 PKT.
 */
export function buildPersonalDailyScheduleMs(
  staffId: string,
  pktDateStr: string,
  dailyQuota: number,
  options?: { startAfterMs?: number; startSlotIndex?: number }
): number[] {
  const quota = normalizeDailySosQuota(dailyQuota);
  if (quota <= 0) return [];

  const { startMs, endMs } = getPersonalQuotaWindowBoundsMs(pktDateStr);
  const effectiveStartMs =
    typeof options?.startAfterMs === 'number' &&
    Number.isFinite(options.startAfterMs) &&
    options.startAfterMs > startMs &&
    options.startAfterMs < endMs
      ? options.startAfterMs
      : startMs;

  const isMidDayStart = effectiveStartMs > startMs;
  const windowSpanMs = Math.max(0, endMs - effectiveStartMs);

  if (quota === 1) {
    if (isMidDayStart) return [Math.round(effectiveStartMs)];
    const rng = createMulberry32(hashSeed(`${staffId}:${pktDateStr}:single`));
    return [Math.round(effectiveStartMs + windowSpanMs * (0.15 + rng() * 0.4))];
  }

  const rng = createMulberry32(
    hashSeed(`personal:${staffId}:${pktDateStr}:${quota}:${isMidDayStart ? 'mid' : 'full'}`)
  );
  const effectiveMinGapMs = Math.min(
    MIN_SLOT_GAP_MS,
    Math.floor(windowSpanMs / Math.max(1, quota))
  );

  // Reserve a small tail buffer inside 11:00–23:00 PKT so the final ticket never crosses 23:00
  const usableSpan = Math.max(0, windowSpanMs - effectiveMinGapMs * (quota - 1) - 60_000);
  const rawOffsets: number[] = [];
  for (let i = 0; i < quota; i += 1) {
    rawOffsets.push(i === 0 && isMidDayStart ? 0 : rng() * usableSpan);
  }
  rawOffsets.sort((a, b) => a - b);

  return rawOffsets.map((offset, idx) =>
    Math.round(effectiveStartMs + offset + idx * effectiveMinGapMs)
  );
}

export interface PersonalQuotaReleasePlan {
  shouldInitOrResetState: boolean;
  pktDateStr: string;
  dailyQuota: number;
  slotToRelease: number | null;
  scheduledAtMs: number | null;
  nextScheduledAtMs: number | null;
  releasedSlotsToday: number[];
  quotaActivatedAtIso?: string;
}

export function planDuePersonalStaffRelease(params: {
  staffUser: Pick<UserAccount, 'id' | 'role' | 'staffActive' | 'status' | 'dailySosQuota'>;
  quotaState: PersonalStaffQuotaState | null;
  nowMs: number;
}): PersonalQuotaReleasePlan {
  const pktDateStr = getPktDateString(params.nowMs);
  const dailyQuota = normalizeDailySosQuota(params.staffUser.dailySosQuota);

  if (
    params.staffUser.role !== 'staff' ||
    !isStaffAccountActive(params.staffUser) ||
    dailyQuota <= 0
  ) {
    return {
      shouldInitOrResetState: false,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: null,
      releasedSlotsToday: [],
    };
  }

  const isFreshDay =
    !params.quotaState ||
    params.quotaState.date !== pktDateStr ||
    normalizeStaffKey(params.quotaState.staffId) !== normalizeStaffKey(params.staffUser.id);

  const prevQuota = isFreshDay ? 0 : normalizeDailySosQuota(params.quotaState?.dailyQuota);
  const quotaChanged = !isFreshDay && prevQuota !== dailyQuota;
  const shouldInitOrResetState = isFreshDay || quotaChanged;

  const releasedSlotsToday = isFreshDay
    ? []
    : (Array.isArray(params.quotaState?.releasedSlots) ? params.quotaState!.releasedSlots : []).filter(
        (s) => Number.isInteger(s) && s >= 1 && s <= dailyQuota
      );

  const releasedSet = new Set<number>(releasedSlotsToday);
  const { startMs, endMs } = getPersonalQuotaWindowBoundsMs(pktDateStr);

  // When a staff quota is freshly activated or raised mid-day, start staggering from that moment
  const existingActivatedMs =
    !shouldInitOrResetState && params.quotaState?.quotaActivatedAt
      ? Date.parse(params.quotaState.quotaActivatedAt)
      : NaN;
  const effectiveActivatedMs =
    Number.isFinite(existingActivatedMs) && existingActivatedMs >= startMs && existingActivatedMs <= endMs
      ? existingActivatedMs
      : params.nowMs >= startMs && params.nowMs < endMs && (isFreshDay || quotaChanged)
      ? params.nowMs
      : undefined;

  const quotaActivatedAtIso =
    typeof effectiveActivatedMs === 'number'
      ? new Date(effectiveActivatedMs).toISOString()
      : !isFreshDay
      ? params.quotaState?.quotaActivatedAt
      : undefined;

  // Before 11:00 AM PKT -> schedule for full day starting 11:00 AM PKT
  if (params.nowMs < startMs) {
    const fullSchedule = buildPersonalDailyScheduleMs(params.staffUser.id, pktDateStr, dailyQuota);
    return {
      shouldInitOrResetState,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: fullSchedule[0] ?? null,
      releasedSlotsToday,
      quotaActivatedAtIso,
    };
  }

  // After 11:00 PM PKT -> stop releasing until tomorrow 11:00 AM PKT
  if (params.nowMs > endMs) {
    return {
      shouldInitOrResetState,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: null,
      releasedSlotsToday,
      quotaActivatedAtIso,
    };
  }

  // Build schedule for remaining slots today (starting immediately if mid-day activation/increase)
  const remainingSlots: number[] = [];
  for (let slot = 1; slot <= dailyQuota; slot += 1) {
    if (!releasedSet.has(slot)) remainingSlots.push(slot);
  }

  if (remainingSlots.length === 0) {
    return {
      shouldInitOrResetState,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: null,
      releasedSlotsToday,
      quotaActivatedAtIso,
    };
  }

  const nextSlot = remainingSlots[0];
  const schedule = buildPersonalDailyScheduleMs(params.staffUser.id, pktDateStr, dailyQuota, {
    startAfterMs: effectiveActivatedMs,
  });
  const nextSlotTimeMs = schedule[nextSlot - 1] ?? params.nowMs;

  // Anti-dump cooldown: >= 3 min between live releases (except very first slot on mid-day activation)
  const lastReleasedMs =
    !isFreshDay && params.quotaState?.lastTicketReleasedAt
      ? Date.parse(params.quotaState.lastTicketReleasedAt)
      : NaN;
  const cooldownReadyAtMs = Number.isFinite(lastReleasedMs)
    ? lastReleasedMs + MIN_LIVE_DRIP_GAP_MS
    : 0;

  const nextSubsequentMs = remainingSlots.length > 1 ? schedule[remainingSlots[1] - 1] ?? null : null;

  if (params.nowMs >= nextSlotTimeMs && params.nowMs >= cooldownReadyAtMs) {
    return {
      shouldInitOrResetState,
      pktDateStr,
      dailyQuota,
      slotToRelease: nextSlot,
      scheduledAtMs: nextSlotTimeMs,
      nextScheduledAtMs: nextSubsequentMs,
      releasedSlotsToday,
      quotaActivatedAtIso,
    };
  }

  const waitUntil = Math.max(nextSlotTimeMs, cooldownReadyAtMs);
  return {
    shouldInitOrResetState,
    pktDateStr,
    dailyQuota,
    slotToRelease: null,
    scheduledAtMs: null,
    nextScheduledAtMs: Number.isFinite(waitUntil) ? waitUntil : nextSlotTimeMs,
    releasedSlotsToday,
    quotaActivatedAtIso,
  };
}

export function buildPersonalQuotaSupportTicket(params: {
  staffUser: Pick<UserAccount, 'id' | 'fullName' | 'email'>;
  pktDateStr: string;
  slot: number;
  createdAtIso: string;
}): SupportTicket {
  const personaCount = SOS_EVAL_PERSONAS.length;
  const offset = hashSeed(`${normalizeStaffKey(params.staffUser.id)}:${params.pktDateStr}`) % personaCount;
  const persona = SOS_EVAL_PERSONAS[(offset + params.slot - 1) % personaCount];
  const ticketId = buildPersonalQuotaTicketId(params.staffUser.id, params.pktDateStr, params.slot);
  const staffEmailLower = normalizeStaffKey(params.staffUser.email);
  const staffDisplayName = (params.staffUser.fullName || params.staffUser.email || 'Support Officer').trim();

  const initialMsg: SupportTicketMessage = {
    id: `${ticketId}-MSG-1`,
    senderRole: 'user',
    senderId: persona.userId,
    senderName: persona.userName,
    text: persona.message,
    createdAt: params.createdAtIso,
  };

  return {
    id: ticketId,
    userId: persona.userId,
    userName: persona.userName,
    userEmail: persona.userEmail,
    userPhone: persona.userPhone,
    subject: persona.subject,
    message: persona.message,
    messages: [initialMsg],
    status: 'open',
    read: false,
    seenByStaff: false,
    createdAt: params.createdAtIso,
    lastActivityAt: params.createdAtIso,
    responseDeadlineAt: computeResponseDeadlineAt(params.createdAtIso),
    sla_breached: false,
    // Strictly assigned to this staff member so zero cross-staff exposure is possible
    assignedStaffId: params.staffUser.id,
    assignedStaffName: staffDisplayName,
    assignedStaffEmail: params.staffUser.email,
    assignedStaffEmailLower: staffEmailLower || undefined,
    assignedAt: params.createdAtIso,
    evalKind: 'personal_daily_quota',
    evalDayKey: params.pktDateStr,
    evalFollowUpText: persona.followUpText,
    evalFollowUpSent: false,
    personalQuotaForStaffId: params.staffUser.id,
    personalQuotaForStaffEmailLower: staffEmailLower || undefined,
    personalQuotaDate: params.pktDateStr,
    personalQuotaSlot: params.slot,
  };
}

/**
 * Returns true if the ticket strictly belongs to `staffUser` (matching normalized id or email).
 */
export function isTicketOwnedByStaff(
  ticket: SupportTicket,
  staffUser: Pick<UserAccount, 'id'> & { email?: string }
): boolean {
  const myId = normalizeStaffKey(staffUser.id);
  const myEmail = normalizeStaffKey(staffUser.email);
  const myKeys = new Set<string>([myId, myEmail].filter(Boolean));
  if (myKeys.size === 0) return false;

  const personalId = normalizeStaffKey(ticket.personalQuotaForStaffId);
  const personalEmail = normalizeStaffKey(ticket.personalQuotaForStaffEmailLower);
  if ((personalId && myKeys.has(personalId)) || (personalEmail && myKeys.has(personalEmail))) {
    return true;
  }

  const lockedId = normalizeStaffKey(ticket.lockedByStaffIdLower || ticket.lockedByStaffId);
  if (lockedId && myKeys.has(lockedId)) {
    return true;
  }

  const assignedId = normalizeStaffKey(ticket.assignedStaffId);
  const assignedEmail = normalizeStaffKey(ticket.assignedStaffEmailLower || ticket.assignedStaffEmail);
  if ((assignedId && myKeys.has(assignedId)) || (assignedEmail && myKeys.has(assignedEmail))) {
    return true;
  }

  const solvedId = normalizeStaffKey(ticket.solvedByStaffIdLower || ticket.solvedByStaffId);
  if (solvedId && myKeys.has(solvedId)) {
    return true;
  }

  return false;
}

/**
 * Shared First-Claim Broadcast Pool + Strict Staff-to-Staff Privacy Filter:
 * - A staff member NEVER sees any ticket owned by, claimed/locked by, assigned to,
 *   or solved by another staff member.
 * - Truly unassigned open/broadcast SOS tickets (including short messages like "hello")
 *   are visible to ALL active, non-suspended, non-blocked staff queues until claimed
 *   (regardless of `dailySosQuota`). Once claimed by one officer, it immediately leaves
 *   every other officer's queue.
 */
export function isTicketVisibleToStaff(
  ticket: SupportTicket,
  staffUser: Pick<UserAccount, 'id' | 'dailySosQuota'> & { email?: string }
): boolean {
  const myId = normalizeStaffKey(staffUser.id);
  const myEmail = normalizeStaffKey(staffUser.email);
  const myKeys = new Set<string>([myId, myEmail].filter(Boolean));

  const personalOwnerId = normalizeStaffKey(ticket.personalQuotaForStaffId);
  const personalOwnerEmail = normalizeStaffKey(ticket.personalQuotaForStaffEmailLower);
  if (personalOwnerId || personalOwnerEmail) {
    return Boolean(
      (personalOwnerId && myKeys.has(personalOwnerId)) ||
        (personalOwnerEmail && myKeys.has(personalOwnerEmail))
    );
  }

  const lockedId = normalizeStaffKey(ticket.lockedByStaffIdLower || ticket.lockedByStaffId);
  if (lockedId) {
    return myKeys.has(lockedId);
  }

  const assignedId = normalizeStaffKey(ticket.assignedStaffId);
  const assignedEmail = normalizeStaffKey(ticket.assignedStaffEmailLower || ticket.assignedStaffEmail);
  if (assignedId || assignedEmail) {
    return Boolean(
      (assignedId && myKeys.has(assignedId)) || (assignedEmail && myKeys.has(assignedEmail))
    );
  }

  const solvedId = normalizeStaffKey(ticket.solvedByStaffIdLower || ticket.solvedByStaffId);
  if (solvedId) {
    return myKeys.has(solvedId);
  }

  // Truly unassigned open broadcast SOS ticket: visible to ALL active staff until claimed
  return !isTicketSolvedStatus(ticket.status);
}

export function getNextPersonalQuotaCheckDelayMs(
  plan: PersonalQuotaReleasePlan,
  nowMs: number
): number | null {
  if (!plan.dailyQuota || plan.dailyQuota <= 0) return null;
  if (plan.slotToRelease !== null) return 2_000;
  if (!plan.nextScheduledAtMs) return null;
  const raw = plan.nextScheduledAtMs - nowMs;
  if (raw <= 0) return 5_000;
  return Math.min(Math.max(raw + 1_500, 10_000), 10 * 60 * 1000);
}
