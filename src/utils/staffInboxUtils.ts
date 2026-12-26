/**
 * Pak Hen Farm - Pure Admin-Staff Inbox Normalization & Thread Matching Utilities
 *
 * Zero React/Firebase runtime dependencies — 100% deterministic & unit-tested via node:test:
 * - Normalized participant/thread ID matching (trim + lowercase across docId, staffId, email, uid)
 * - Resilient timestamp parsing (ISO string, epoch ms, Date, Firestore Timestamp / { seconds })
 * - Message normalization & chronological sort that NEVER drops messages missing `createdAt`
 * - Safe message deduplication & immediate local append after Admin/Staff send
 * - Unified thread list builder preserving the EXACT Firestore docId for `onSnapshot` listeners
 */

import { AdminStaffChatMessage, AdminStaffChatThread, UserAccount } from '../types/farm';

export interface UnifiedStaffInboxThread {
  canonicalKey: string; // Normalized key used for stable UI selection & React keys
  threadDocId: string; // Exact Firestore doc ID under adminStaffChats/{threadDocId}
  candidateThreadDocIds: string[]; // All exact Firestore doc IDs matched to this staff member
  staffId: string;
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  staffProfilePhotoUrl?: string;
  lastMessageText: string;
  lastMessageHasImage?: boolean;
  lastMessageAt?: string;
  unreadByAdminCount: number;
}

export function normalizeParticipantKey(value?: string | null): string {
  return String(value ?? '').trim().toLowerCase();
}

export function uniqueNormalizedParticipantKeys(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const k = normalizeParticipantKey(raw);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

export function uniqueNonEmptyExactIds(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Parses ISO strings, numeric epoch ms/seconds, Date instances, or Firestore Timestamp-like
 * objects (`{ toDate() }` or `{ seconds, nanoseconds }`) into epoch milliseconds.
 * Returns 0 if missing or unparseable (never NaN).
 */
export function parseFlexibleTimestampMs(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    // Heuristic: < 1e12 is likely Unix seconds
    return raw > 0 && raw < 1e12 ? raw * 1000 : raw;
  }

  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && /^\d+(\.\d+)?$/.test(trimmed)) {
      return asNum > 0 && asNum < 1e12 ? asNum * 1000 : asNum;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  if (typeof raw === 'object') {
    const obj = raw as { toDate?: () => Date; seconds?: number; _seconds?: number; nanoseconds?: number; _nanoseconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        const ms = d instanceof Date ? d.getTime() : 0;
        return Number.isFinite(ms) ? ms : 0;
      } catch {
        return 0;
      }
    }
    const sec = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      const ns = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : (obj._nanoseconds || 0);
      return sec * 1000 + Math.floor(ns / 1e6);
    }
  }

  return 0;
}

export function normalizeTimestampToIso(raw: unknown): string {
  const ms = parseFlexibleTimestampMs(raw);
  return ms > 0 ? new Date(ms).toISOString() : '';
}

function getParticipantKeysForThread(thread: AdminStaffChatThread): string[] {
  const rawRecord = thread as AdminStaffChatThread & {
    uid?: string;
    staffUid?: string;
    email?: string;
    participantId?: string;
  };
  const extraKeys = Array.isArray(thread.participantKeys) ? thread.participantKeys : [];
  const values = [
    thread.docId,
    thread.staffId,
    thread.staffIdLower,
    thread.uid,
    rawRecord.staffUid,
    rawRecord.participantId,
    thread.staffEmail,
    thread.staffEmailLower,
    rawRecord.email,
    ...extraKeys,
  ];
  return uniqueNormalizedParticipantKeys(values);
}

function getParticipantKeysForStaff(staff: UserAccount): string[] {
  const rawRecord = staff as UserAccount & { uid?: string; staffId?: string };
  const values = [staff.id, rawRecord.staffId, rawRecord.uid, staff.email];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const k = normalizeParticipantKey(v);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

/**
 * Normalizes a raw Firestore thread document so `docId`, `staffId`, and timestamps are never lost
 * or corrupted by missing/mismatched fields.
 */
export function normalizeAdminStaffChatThread(
  docId: string,
  raw: Record<string, unknown>
): AdminStaffChatThread {
  const trimmedDocId = String(docId || '').trim();
  const rawStaffId = String(raw.staffId ?? raw.staffUid ?? raw.uid ?? trimmedDocId).trim();
  const rawEmail = String(raw.staffEmail ?? raw.email ?? '').trim();
  const rawName = String(raw.staffName ?? raw.fullName ?? rawEmail ?? rawStaffId).trim();
  const lastMsgAtIso =
    normalizeTimestampToIso(raw.lastMessageAt) ||
    normalizeTimestampToIso(raw.lastMessageAtServer) ||
    normalizeTimestampToIso(raw.updatedAt) ||
    normalizeTimestampToIso(raw.updatedAtServer) ||
    normalizeTimestampToIso(raw.createdAt) ||
    '';
  const updatedAtIso =
    normalizeTimestampToIso(raw.updatedAt) ||
    normalizeTimestampToIso(raw.updatedAtServer) ||
    lastMsgAtIso;

  const participantKeys = uniqueNormalizedParticipantKeys([
    trimmedDocId,
    rawStaffId,
    rawEmail,
    raw.uid ? String(raw.uid) : '',
    raw.staffIdLower ? String(raw.staffIdLower) : '',
    raw.staffEmailLower ? String(raw.staffEmailLower) : '',
    ...(Array.isArray(raw.participantKeys) ? raw.participantKeys.map((k) => String(k ?? '')) : []),
  ]);

  return {
    docId: trimmedDocId || rawStaffId,
    staffId: rawStaffId || trimmedDocId,
    staffIdLower: normalizeParticipantKey(rawStaffId || trimmedDocId),
    staffEmailLower: normalizeParticipantKey(rawEmail),
    participantKeys,
    uid: raw.uid ? String(raw.uid).trim() : undefined,
    staffName: rawName,
    staffEmail: rawEmail,
    staffPhone: String(raw.staffPhone ?? raw.phone ?? '').trim(),
    staffProfilePhotoUrl: raw.staffProfilePhotoUrl ? String(raw.staffProfilePhotoUrl).trim() : undefined,
    lastMessageText: String(raw.lastMessageText ?? raw.lastMessage ?? '').trim(),
    lastMessageHasImage: Boolean(raw.lastMessageHasImage),
    lastMessageSenderRole: raw.lastMessageSenderRole === 'admin' ? 'admin' : 'staff',
    lastMessageAt: lastMsgAtIso,
    unreadByAdminCount: Math.max(0, Number(raw.unreadByAdminCount ?? 0) || 0),
    unreadByStaffCount: Math.max(0, Number(raw.unreadByStaffCount ?? 0) || 0),
    updatedAt: updatedAtIso,
  };
}

/**
 * Normalizes a raw Firestore message document without EVER dropping messages missing `createdAt`
 * or using alternate timestamp/text field names (`timestamp`, `sentAt`, `message`, `body`).
 */
export function normalizeAdminStaffChatMessage(
  docId: string,
  raw: Record<string, unknown>,
  fallbackThreadDocId: string
): AdminStaffChatMessage {
  const cleanId = String(raw.id ?? docId ?? '').trim() || docId;
  const cleanThreadId = String(raw.threadStaffId ?? fallbackThreadDocId ?? '').trim();
  const rawRole = normalizeParticipantKey(raw.senderRole as string);
  const senderRole: 'admin' | 'staff' = rawRole === 'admin' ? 'admin' : 'staff';
  const createdAtIso =
    normalizeTimestampToIso(raw.createdAt) ||
    normalizeTimestampToIso(raw.createdAtServer) ||
    normalizeTimestampToIso(raw.sentAt) ||
    normalizeTimestampToIso(raw.timestamp) ||
    normalizeTimestampToIso(raw.updatedAt) ||
    '';

  const rawText = raw.text ?? raw.message ?? raw.body ?? '';
  const imageUrl = raw.imageUrl ? String(raw.imageUrl).trim() : undefined;

  return {
    id: cleanId,
    threadStaffId: cleanThreadId,
    threadStaffIdLower: normalizeParticipantKey(cleanThreadId),
    senderRole,
    senderId: String(raw.senderId ?? '').trim(),
    senderIdLower: normalizeParticipantKey(raw.senderId as string),
    senderName: String(raw.senderName ?? (senderRole === 'admin' ? 'Admin' : 'Staff')).trim(),
    text: String(rawText ?? ''),
    imageUrl: imageUrl || undefined,
    imageSizeBytes:
      typeof raw.imageSizeBytes === 'number' && Number.isFinite(raw.imageSizeBytes)
        ? raw.imageSizeBytes
        : undefined,
    createdAt: createdAtIso,
    readByAdminAt: normalizeTimestampToIso(raw.readByAdminAt) || undefined,
    readByStaffAt: normalizeTimestampToIso(raw.readByStaffAt) || undefined,
    deliveryStatus: 'sent',
  };
}

/**
 * Deduplicates by message ID (preferring the version with a valid timestamp/richer fields)
 * and sorts chronologically ascending. Messages missing `createdAt` are KEPT (sorted after
 * timestamped messages in stable ID order, never dropped!).
 */
export function normalizeAndSortChatMessages(
  messages: AdminStaffChatMessage[]
): AdminStaffChatMessage[] {
  const byId = new Map<string, AdminStaffChatMessage>();
  for (const msg of messages) {
    if (!msg) continue;
    const key = (msg.id || '').trim();
    if (!key) continue;
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, msg);
      continue;
    }
    const existingMs = parseFlexibleTimestampMs(existing.createdAt);
    const incomingMs = parseFlexibleTimestampMs(msg.createdAt);
    byId.set(key, {
      ...existing,
      ...msg,
      text: msg.text || existing.text,
      imageUrl: msg.imageUrl || existing.imageUrl,
      createdAt: incomingMs > 0 ? msg.createdAt : existing.createdAt || (existingMs > 0 ? existing.createdAt : ''),
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    const msA = parseFlexibleTimestampMs(a.createdAt);
    const msB = parseFlexibleTimestampMs(b.createdAt);
    if (msA > 0 && msB > 0 && msA !== msB) return msA - msB;
    if (msA > 0 && msB === 0) return -1;
    if (msA === 0 && msB > 0) return 1;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Immediately merges a single sent/received message into the active thread state.
 */
export function mergeIncomingChatMessage(
  current: AdminStaffChatMessage[],
  incoming: AdminStaffChatMessage
): AdminStaffChatMessage[] {
  return normalizeAndSortChatMessages([...current, incoming]);
}

/**
 * Replaces an optimistic placeholder message with the Firestore-confirmed message.
 */
export function replaceOptimisticChatMessage(
  current: AdminStaffChatMessage[],
  optimisticId: string,
  confirmed: AdminStaffChatMessage
): AdminStaffChatMessage[] {
  const withoutOpt = current.filter((m) => m.id !== optimisticId);
  return normalizeAndSortChatMessages([
    ...withoutOpt,
    { ...confirmed, deliveryStatus: 'sent' },
  ]);
}

/**
 * Marks an optimistic message as failed so the sender clearly sees delivery failed (never silently dropped).
 */
export function markOptimisticChatMessageFailed(
  current: AdminStaffChatMessage[],
  optimisticId: string
): AdminStaffChatMessage[] {
  return current.map((m) =>
    m.id === optimisticId ? { ...m, deliveryStatus: 'failed' as const } : m
  );
}

/**
 * Safely merges a live Firestore snapshot list with locally-confirmed pending or failed optimistic
 * messages so a message sent by Admin/Staff never flickers out or silently disappears.
 */
export function mergeSnapshotWithLocalPending(
  liveMessages: AdminStaffChatMessage[],
  localPending: AdminStaffChatMessage[]
): { merged: AdminStaffChatMessage[]; remainingPending: AdminStaffChatMessage[] } {
  const liveIds = new Set(liveMessages.map((m) => (m.id || '').trim()).filter(Boolean));
  const remainingPending = localPending.filter((m) => !liveIds.has((m.id || '').trim()));
  return {
    merged: normalizeAndSortChatMessages([...liveMessages, ...remainingPending]),
    remainingPending,
  };
}

/**
 * Merges Firestore chat threads and staffMember accounts using normalized trim+lowercase
 * matching across `docId`, `staffId`, `email`, and `uid`.
 *
 * Guarantees:
 * - Faiza (or any staff member with case/whitespace/email-keyed thread docs) appears as ONE unified row
 * - `threadDocId` always preserves the EXACT Firestore doc ID so `onSnapshot` never misses the subcollection
 * - `candidateThreadDocIds` collects every matching Firestore doc ID so split legacy docs are merged transparently
 */
export function buildUnifiedStaffInboxThreads(
  threads: AdminStaffChatThread[],
  staffMembers: UserAccount[]
): UnifiedStaffInboxThread[] {
  const items: UnifiedStaffInboxThread[] = [];
  const keyToIndex = new Map<string, number>();

  const registerKeys = (keys: string[], idx: number) => {
    for (const k of keys) {
      if (k && !keyToIndex.has(k)) {
        keyToIndex.set(k, idx);
      }
    }
  };

  const findExistingIndex = (keys: string[]): number => {
    for (const k of keys) {
      const idx = keyToIndex.get(k);
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  // Pass 1: Add all real Firestore threads first (preserving exact docId!)
  for (const rawThread of threads) {
    if (!rawThread) continue;
    const exactDocId = String(rawThread.docId || rawThread.staffId || '').trim();
    if (!exactDocId) continue;
    const keys = getParticipantKeysForThread(rawThread);
    const existingIdx = findExistingIndex(keys);

    if (existingIdx >= 0) {
      const existing = items[existingIdx];
      const existingMs = parseFlexibleTimestampMs(existing.lastMessageAt);
      const nextMs = parseFlexibleTimestampMs(rawThread.lastMessageAt || rawThread.updatedAt);
      const preferNext = nextMs >= existingMs;
      items[existingIdx] = {
        ...existing,
        threadDocId: preferNext ? exactDocId : existing.threadDocId,
        candidateThreadDocIds: uniqueNonEmptyExactIds([
          ...existing.candidateThreadDocIds,
          exactDocId,
          rawThread.staffId,
        ]),
        staffName: existing.staffName || rawThread.staffName || rawThread.staffEmail,
        staffEmail: existing.staffEmail || rawThread.staffEmail || '',
        staffPhone: existing.staffPhone || rawThread.staffPhone || '',
        staffProfilePhotoUrl: existing.staffProfilePhotoUrl || rawThread.staffProfilePhotoUrl,
        lastMessageText: preferNext
          ? rawThread.lastMessageText || existing.lastMessageText
          : existing.lastMessageText || rawThread.lastMessageText,
        lastMessageHasImage: preferNext
          ? rawThread.lastMessageHasImage ?? existing.lastMessageHasImage
          : existing.lastMessageHasImage ?? rawThread.lastMessageHasImage,
        lastMessageAt: preferNext
          ? rawThread.lastMessageAt || rawThread.updatedAt || existing.lastMessageAt
          : existing.lastMessageAt || rawThread.lastMessageAt || rawThread.updatedAt,
        unreadByAdminCount: Math.max(
          existing.unreadByAdminCount,
          Number(rawThread.unreadByAdminCount || 0)
        ),
      };
      registerKeys(keys, existingIdx);
    } else {
      const canonicalKey =
        normalizeParticipantKey(rawThread.staffId) ||
        normalizeParticipantKey(exactDocId) ||
        normalizeParticipantKey(rawThread.staffEmail);
      const newIdx = items.length;
      items.push({
        canonicalKey,
        threadDocId: exactDocId,
        candidateThreadDocIds: uniqueNonEmptyExactIds([exactDocId, rawThread.staffId]),
        staffId: String(rawThread.staffId || exactDocId).trim(),
        staffName: rawThread.staffName || rawThread.staffEmail || exactDocId,
        staffEmail: rawThread.staffEmail || '',
        staffPhone: rawThread.staffPhone || '',
        staffProfilePhotoUrl: rawThread.staffProfilePhotoUrl,
        lastMessageText: rawThread.lastMessageText || '',
        lastMessageHasImage: rawThread.lastMessageHasImage,
        lastMessageAt: rawThread.lastMessageAt || rawThread.updatedAt || undefined,
        unreadByAdminCount: Math.max(0, Number(rawThread.unreadByAdminCount || 0)),
      });
      registerKeys(keys, newIdx);
    }
  }

  // Pass 2: Merge staffMember directory records using normalized ID/email/uid matching
  for (const s of staffMembers) {
    if (!s || !s.id || s.role !== 'staff') continue;
    const trimmedId = String(s.id).trim();
    const keys = getParticipantKeysForStaff(s);
    const existingIdx = findExistingIndex(keys);

    if (existingIdx >= 0) {
      const existing = items[existingIdx];
      items[existingIdx] = {
        ...existing,
        staffId: existing.staffId || trimmedId,
        staffName: s.fullName || existing.staffName || s.email,
        staffEmail: existing.staffEmail || s.email || '',
        staffPhone: existing.staffPhone || s.phone || '',
        staffProfilePhotoUrl: existing.staffProfilePhotoUrl || s.profilePhotoUrl,
      };
      registerKeys(keys, existingIdx);
    } else {
      const canonicalKey =
        normalizeParticipantKey(trimmedId) || normalizeParticipantKey(s.email);
      const newIdx = items.length;
      items.push({
        canonicalKey,
        threadDocId: trimmedId,
        candidateThreadDocIds: [trimmedId],
        staffId: trimmedId,
        staffName: s.fullName || s.email || trimmedId,
        staffEmail: s.email || '',
        staffPhone: s.phone || '',
        staffProfilePhotoUrl: s.profilePhotoUrl,
        lastMessageText: '',
        unreadByAdminCount: 0,
      });
      registerKeys(keys, newIdx);
    }
  }

  return items.sort((a, b) => {
    if (b.unreadByAdminCount !== a.unreadByAdminCount) {
      return b.unreadByAdminCount - a.unreadByAdminCount;
    }
    const timeA = parseFlexibleTimestampMs(a.lastMessageAt);
    const timeB = parseFlexibleTimestampMs(b.lastMessageAt);
    if (timeB !== timeA) return timeB - timeA;
    return a.staffName.localeCompare(b.staffName);
  });
}

/**
 * Checks whether a thread matches a staff user using normalized trim+lowercase ID/email/uid matching.
 */
export function doesThreadMatchStaffUser(
  thread: AdminStaffChatThread,
  staffUser: Pick<UserAccount, 'id' | 'email'> & { uid?: string }
): boolean {
  const threadKeys = new Set(getParticipantKeysForThread(thread));
  const staffKeys = [
    normalizeParticipantKey(staffUser.id),
    normalizeParticipantKey(staffUser.uid),
    normalizeParticipantKey(staffUser.email),
  ].filter(Boolean);
  return staffKeys.some((k) => threadKeys.has(k));
}
