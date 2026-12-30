/**
 * Pak Hen Farm - Pure Per-Staff Personal Daily Staggered SOS Quota Helpers
 *
 * When Admin assigns a positive `dailySosQuota` (1..200) to ANY staff member:
 * - Generates a deterministic, randomized staggered schedule across 11:00 AM – 11:00 PM PKT (UTC+5).
 * - Zero hardcoded staff emails, IDs, rates, or quotas.
 * - Deterministic ticket IDs (`SOS-P-<staffKey>-<YYYYMMDD>-<slot>`) guarantee refreshes never duplicate tickets.
 * - Releases at most 1 due ticket per sync with >= 3 min anti-dump cooldown.
 * - Tickets are tagged with `personalQuotaForStaffId` so ONLY that staff member (and Admin) sees/solves them.
 */

import { PersonalStaffQuotaState, SupportTicket, SupportTicketMessage, UserAccount } from '../types/farm';
import {
  MIN_LIVE_DRIP_GAP_MS,
  MIN_SLOT_GAP_MS,
  SOS_EVAL_PERSONAS,
  getPktDateString,
} from './sosEvalQueue';
import { isStaffAccountActive, normalizeDailySosQuota } from './staffRules';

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

export function sanitizePersonalStaffIdPart(staffId: string): string {
  const cleaned = String(staffId || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return cleaned.slice(0, 12) || 'STAFF';
}

export function buildPersonalQuotaStateDocId(staffId: string): string {
  return `personalSosQuota_${sanitizePersonalStaffIdPart(staffId)}`;
}

export function buildPersonalQuotaTicketId(
  staffId: string,
  pktDateStr: string,
  slot: number
): string {
  const staffPart = sanitizePersonalStaffIdPart(staffId);
  const datePart = pktDateStr.replace(/-/g, '');
  const slotPart = String(slot).padStart(3, '0');
  return `SOS-P-${staffPart}-${datePart}-${slotPart}`;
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
 */
export function buildPersonalDailyScheduleMs(
  staffId: string,
  pktDateStr: string,
  dailyQuota: number
): number[] {
  const quota = normalizeDailySosQuota(dailyQuota);
  if (quota <= 0) return [];

  const { startMs, endMs } = getPersonalQuotaWindowBoundsMs(pktDateStr);
  const windowSpanMs = Math.max(0, endMs - startMs);
  if (quota === 1) {
    const rng = createMulberry32(hashSeed(`${staffId}:${pktDateStr}:single`));
    return [Math.round(startMs + windowSpanMs * (0.15 + rng() * 0.4))];
  }

  const rng = createMulberry32(hashSeed(`personal:${staffId}:${pktDateStr}:${quota}`));
  const effectiveMinGapMs = Math.min(
    MIN_SLOT_GAP_MS,
    Math.floor(windowSpanMs / Math.max(1, quota))
  );

  // Reserve a small tail buffer inside 11:00–23:00 PKT so the final ticket never crosses 23:00
  const usableSpan = Math.max(0, windowSpanMs - effectiveMinGapMs * (quota - 1) - 60_000);
  const rawOffsets: number[] = [];
  for (let i = 0; i < quota; i += 1) {
    rawOffsets.push(rng() * usableSpan);
  }
  rawOffsets.sort((a, b) => a - b);

  return rawOffsets.map((offset, idx) => Math.round(startMs + offset + idx * effectiveMinGapMs));
}

export interface PersonalQuotaReleasePlan {
  shouldInitOrResetState: boolean;
  pktDateStr: string;
  dailyQuota: number;
  slotToRelease: number | null;
  scheduledAtMs: number | null;
  nextScheduledAtMs: number | null;
  releasedSlotsToday: number[];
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

  const isFreshDayOrQuota =
    !params.quotaState ||
    params.quotaState.date !== pktDateStr ||
    params.quotaState.staffId !== params.staffUser.id;

  const releasedSlotsToday = isFreshDayOrQuota
    ? []
    : (Array.isArray(params.quotaState?.releasedSlots) ? params.quotaState!.releasedSlots : []).filter(
        (s) => Number.isInteger(s) && s >= 1 && s <= dailyQuota
      );

  const releasedSet = new Set<number>(releasedSlotsToday);
  const { startMs, endMs } = getPersonalQuotaWindowBoundsMs(pktDateStr);
  const schedule = buildPersonalDailyScheduleMs(params.staffUser.id, pktDateStr, dailyQuota);

  if (params.nowMs < startMs) {
    return {
      shouldInitOrResetState: isFreshDayOrQuota,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: schedule[0] ?? null,
      releasedSlotsToday,
    };
  }

  // Find earliest unreleased slot
  let nextSlot: number | null = null;
  let nextSlotTimeMs: number | null = null;
  for (let i = 0; i < schedule.length; i += 1) {
    const slotNum = i + 1;
    if (!releasedSet.has(slotNum)) {
      nextSlot = slotNum;
      nextSlotTimeMs = schedule[i];
      break;
    }
  }

  if (nextSlot === null || nextSlotTimeMs === null) {
    return {
      shouldInitOrResetState: isFreshDayOrQuota,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: null,
      releasedSlotsToday,
    };
  }

  if (params.nowMs > endMs) {
    return {
      shouldInitOrResetState: isFreshDayOrQuota,
      pktDateStr,
      dailyQuota,
      slotToRelease: null,
      scheduledAtMs: null,
      nextScheduledAtMs: null,
      releasedSlotsToday,
    };
  }

  // Anti-dump cooldown: >= 3 min between live releases
  const lastReleasedMs =
    !isFreshDayOrQuota && params.quotaState?.lastTicketReleasedAt
      ? Date.parse(params.quotaState.lastTicketReleasedAt)
      : NaN;
  const cooldownReadyAtMs = Number.isFinite(lastReleasedMs)
    ? lastReleasedMs + MIN_LIVE_DRIP_GAP_MS
    : 0;

  if (params.nowMs >= nextSlotTimeMs && params.nowMs >= cooldownReadyAtMs) {
    return {
      shouldInitOrResetState: isFreshDayOrQuota,
      pktDateStr,
      dailyQuota,
      slotToRelease: nextSlot,
      scheduledAtMs: nextSlotTimeMs,
      nextScheduledAtMs: schedule[nextSlot] ?? null,
      releasedSlotsToday,
    };
  }

  const waitUntil = Math.max(nextSlotTimeMs, cooldownReadyAtMs);
  return {
    shouldInitOrResetState: isFreshDayOrQuota,
    pktDateStr,
    dailyQuota,
    slotToRelease: null,
    scheduledAtMs: null,
    nextScheduledAtMs: Number.isFinite(waitUntil) ? waitUntil : nextSlotTimeMs,
    releasedSlotsToday,
  };
}

export function buildPersonalQuotaSupportTicket(params: {
  staffUser: Pick<UserAccount, 'id' | 'fullName' | 'email'>;
  pktDateStr: string;
  slot: number;
  createdAtIso: string;
}): SupportTicket {
  const personaCount = SOS_EVAL_PERSONAS.length;
  const offset = hashSeed(`${params.staffUser.id}:${params.pktDateStr}`) % personaCount;
  const persona = SOS_EVAL_PERSONAS[(offset + params.slot - 1) % personaCount];
  const ticketId = buildPersonalQuotaTicketId(params.staffUser.id, params.pktDateStr, params.slot);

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
    evalKind: 'personal_daily_quota',
    evalDayKey: params.pktDateStr,
    evalFollowUpText: persona.followUpText,
    evalFollowUpSent: false,
    personalQuotaForStaffId: params.staffUser.id,
    personalQuotaDate: params.pktDateStr,
    personalQuotaSlot: params.slot,
  };
}

/**
 * Returns true if the given staff member is allowed to see a ticket in their SOS queue.
 * - Tickets tagged `personalQuotaForStaffId` are visible ONLY to that staff member.
 * - Regular/global tickets remain visible to staff on the global pool (dailySosQuota === 0)
 *   or if already assigned to them.
 */
export function isTicketVisibleToStaff(
  ticket: SupportTicket,
  staffUser: Pick<UserAccount, 'id' | 'dailySosQuota'>
): boolean {
  const staffKey = String(staffUser.id || '').trim().toLowerCase();
  const personalOwnerKey = String(ticket.personalQuotaForStaffId || '').trim().toLowerCase();
  if (personalOwnerKey) {
    return personalOwnerKey === staffKey;
  }
  const assignedKey = String(ticket.assignedStaffId || '').trim().toLowerCase();
  if (assignedKey && assignedKey === staffKey) {
    return true;
  }
  // If staff has a personal daily quota assigned (>0), focus their queue strictly on their personal tickets
  // plus any tickets already assigned to them (keeping global unassigned tickets out of their personal queue).
  const hasPersonalQuota = normalizeDailySosQuota(staffUser.dailySosQuota) > 0;
  if (hasPersonalQuota && !assignedKey) {
    return false;
  }
  return true;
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
