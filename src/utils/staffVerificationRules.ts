/**
 * Pak Hen Farm - Pure Staff Verification & Direct Admin Chat Rules
 *
 * Zero React / Firebase imports so every rule is 100% unit-testable via `node:test`.
 */

import {
  AdminStaffChatThread,
  StaffVerificationRecord,
  StaffVerificationStatus,
  UserAccount,
} from '../types/farm';

export const DUPLICATE_HASH_HAMMING_THRESHOLD = 8; // <= 8 of 64 bits different triggers review warning
export const MAX_CHAT_MESSAGE_LENGTH = 2000;
export const MAX_REJECTION_REASON_LENGTH = 400;

export type VerificationStatusLabel = {
  en: string;
  ur: string;
};

/**
 * Returns the canonical verification status for a staff member.
 * Any missing/legacy value is treated as 'pending_profile' so only explicitly
 * Admin-verified staff can access or lock/solve SOS tickets.
 */
export function getStaffVerificationStatus(
  user?: Pick<UserAccount, 'role' | 'verificationStatus'> | null
): StaffVerificationStatus {
  if (!user) return 'pending_profile';
  const status = user.verificationStatus;
  if (
    status === 'pending_profile' ||
    status === 'pending_verification' ||
    status === 'verified' ||
    status === 'rejected'
  ) {
    return status;
  }
  return 'pending_profile';
}

export function isStaffVerified(
  user?: Pick<UserAccount, 'role' | 'verificationStatus'> | null
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'staff') return false;
  return getStaffVerificationStatus(user) === 'verified';
}

export function canStaffAccessSosQueue(
  user?: Pick<UserAccount, 'role' | 'staffActive' | 'status' | 'verificationStatus'> | null
): {
  allowed: boolean;
  status: StaffVerificationStatus;
  reasonEn?: string;
  reasonUr?: string;
} {
  if (!user || user.role !== 'staff') {
    return {
      allowed: false,
      status: 'pending_profile',
      reasonEn: 'Only verified staff accounts can access the SOS Queue.',
      reasonUr: 'صرف تصدیق شدہ اسٹاف اکاؤنٹس SOS قطار استعمال کر سکتے ہیں۔',
    };
  }
  const active = user.staffActive !== false && user.status !== 'suspended' && user.status !== 'banned';
  const status = getStaffVerificationStatus(user);
  if (!active) {
    return {
      allowed: false,
      status,
      reasonEn: 'Your staff account is inactive. Please contact Admin.',
      reasonUr: 'آپ کا اسٹاف اکاؤنٹ غیر فعال ہے۔ براہِ کرم ایڈمن سے رابطہ کریں۔',
    };
  }
  if (status === 'verified') {
    return { allowed: true, status };
  }
  if (status === 'pending_verification') {
    return {
      allowed: false,
      status,
      reasonEn:
        'Your profile photo and live selfie are pending Admin verification. SOS Queue access unlocks once approved.',
      reasonUr:
        'آپ کی پروفائل تصویر اور لائیو سیلفی ایڈمن کی تصدیق کے لیے زیرِ جائزہ ہیں۔ منظوری کے بعد SOS قطار کھل جائے گی۔',
    };
  }
  if (status === 'rejected') {
    return {
      allowed: false,
      status,
      reasonEn:
        'Your verification was rejected by Admin. Please re-submit a clear profile photo and live selfie to unlock the SOS Queue.',
      reasonUr:
        'ایڈمن نے آپ کی تصدیق مسترد کر دی ہے۔ SOS قطار کھولنے کے لیے دوبارہ واضح پروفائل تصویر اور لائیو سیلفی جمع کروائیں۔',
    };
  }
  return {
    allowed: false,
    status: 'pending_profile',
    reasonEn:
      'Complete your mandatory Profile Photo & Live Face Verification before accessing the SOS Queue.',
    reasonUr:
      'SOS قطار تک رسائی سے پہلے اپنی لازمی پروفائل تصویر اور لائیو چہرے کی تصدیق مکمل کریں۔',
  };
}

export function getVerificationStatusLabel(status: StaffVerificationStatus): VerificationStatusLabel {
  switch (status) {
    case 'verified':
      return { en: 'Verified', ur: 'تصدیق شدہ' };
    case 'pending_verification':
      return { en: 'Pending Review', ur: 'تصدیق زیرِ التواء' };
    case 'rejected':
      return { en: 'Rejected', ur: 'مسترد شدہ' };
    default:
      return { en: 'Pending Profile', ur: 'پروفائل نامکمل' };
  }
}

export function evaluateStaffVerificationSubmission(input: {
  profilePhotoUrl?: string;
  liveCaptureUrl?: string;
}): {
  valid: boolean;
  errorEn?: string;
  errorUr?: string;
} {
  const profileUrl = (input.profilePhotoUrl || '').trim();
  const liveUrl = (input.liveCaptureUrl || '').trim();

  if (!profileUrl) {
    return {
      valid: false,
      errorEn: 'Step A required: Please upload a clear profile photo first.',
      errorUr: 'مرحلہ A ضروری ہے: پہلے واضح پروفائل تصویر اپ لوڈ کریں۔',
    };
  }
  if (!liveUrl) {
    return {
      valid: false,
      errorEn: 'Step B required: Please capture your live camera snapshot before submitting.',
      errorUr: 'مرحلہ B ضروری ہے: جمع کروانے سے پہلے لائیو کیمرے سے تصویر لیں۔',
    };
  }
  if (!isSafeImageUrl(profileUrl) || !isSafeImageUrl(liveUrl)) {
    return {
      valid: false,
      errorEn: 'One of the uploaded images is invalid. Please try uploading again.',
      errorUr: 'اپ لوڈ کی گئی تصاویر میں سے ایک درست نہیں ہے۔ دوبارہ کوشش کریں۔',
    };
  }
  return { valid: true };
}

export function isSafeImageUrl(url?: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  if (clean.startsWith('/uploads/')) return true;
  if (clean.startsWith('https://') || clean.startsWith('http://')) return true;
  if (clean.startsWith('data:image/jpeg;base64,')) return true;
  if (clean.startsWith('data:image/png;base64,')) return true;
  if (clean.startsWith('data:image/webp;base64,')) return true;
  return false;
}

/**
 * Computes Hamming distance between two 16-character hex 64-bit perceptual hashes (aHash).
 * Returns null if either hash is missing or malformed.
 */
export function computeHammingDistanceHex(hashA?: string, hashB?: string): number | null {
  const a = (hashA || '').trim().toLowerCase();
  const b = (hashB || '').trim().toLowerCase();
  if (!a || !b || a.length !== 16 || b.length !== 16) return null;
  if (!/^[0-9a-f]{16}$/.test(a) || !/^[0-9a-f]{16}$/.test(b)) return null;

  let distance = 0;
  for (let i = 0; i < 16; i++) {
    let xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

export interface DuplicateVerificationFlag {
  matchedStaffId: string;
  matchedStaffName: string;
  matchType: 'profile_photo' | 'live_capture' | 'cross_match';
  hammingDistance: number;
  reasonEn: string;
  reasonUr: string;
}

/**
 * Non-blocking advisory duplicate-face / duplicate-photo detector for Admin review.
 * Never auto-bans or auto-rejects any staff member.
 */
export function detectDuplicateVerificationFlags(
  target: StaffVerificationRecord,
  allRecords: StaffVerificationRecord[],
  threshold: number = DUPLICATE_HASH_HAMMING_THRESHOLD
): DuplicateVerificationFlag[] {
  const flags: DuplicateVerificationFlag[] = [];
  if (!target.profilePhotoHash && !target.liveCaptureHash) return flags;

  for (const other of allRecords) {
    if (!other || other.staffId === target.staffId) continue;

    const profileDist = computeHammingDistanceHex(target.profilePhotoHash, other.profilePhotoHash);
    const liveDist = computeHammingDistanceHex(target.liveCaptureHash, other.liveCaptureHash);
    const crossDist1 = computeHammingDistanceHex(target.profilePhotoHash, other.liveCaptureHash);
    const crossDist2 = computeHammingDistanceHex(target.liveCaptureHash, other.profilePhotoHash);

    const bestCross = [crossDist1, crossDist2]
      .filter((d): d is number => d !== null)
      .sort((x, y) => x - y)[0];

    if (liveDist !== null && liveDist <= threshold) {
      flags.push({
        matchedStaffId: other.staffId,
        matchedStaffName: other.staffName || other.staffEmail,
        matchType: 'live_capture',
        hammingDistance: liveDist,
        reasonEn: `Live capture looks very similar to ${other.staffName || other.staffId} (${other.staffId}). Review manually.`,
        reasonUr: `لائیو تصویر ${other.staffName || other.staffId} (${other.staffId}) سے مشابہ ہے۔ براہِ کرم دستی جائزہ لیں۔`,
      });
    } else if (profileDist !== null && profileDist <= threshold) {
      flags.push({
        matchedStaffId: other.staffId,
        matchedStaffName: other.staffName || other.staffEmail,
        matchType: 'profile_photo',
        hammingDistance: profileDist,
        reasonEn: `Profile photo matches or resembles ${other.staffName || other.staffId} (${other.staffId}). Review manually.`,
        reasonUr: `پروفائل تصویر ${other.staffName || other.staffId} (${other.staffId}) سے مشابہ ہے۔ براہِ کرم دستی جائزہ لیں۔`,
      });
    } else if (bestCross !== undefined && bestCross <= threshold) {
      flags.push({
        matchedStaffId: other.staffId,
        matchedStaffName: other.staffName || other.staffEmail,
        matchType: 'cross_match',
        hammingDistance: bestCross,
        reasonEn: `Submitted photo resembles ${other.staffName || other.staffId} (${other.staffId}). Review manually.`,
        reasonUr: `جمع کرائی گئی تصویر ${other.staffName || other.staffId} (${other.staffId}) سے مشابہ ہے۔ براہِ کرم دستی جائزہ لیں۔`,
      });
    }
  }

  return flags;
}

export interface VerificationSummaryCounts {
  pendingVerification: number;
  pendingProfile: number;
  verified: number;
  rejected: number;
  totalStaff: number;
  flaggedCount: number;
}

/**
 * Merges staff user directory with verification records so legacy staff without a
 * `staffVerifications` doc still appear cleanly in the Admin Staff Verification panel.
 */
export function mergeStaffVerificationEntries(
  staffMembers: UserAccount[],
  records: StaffVerificationRecord[]
): StaffVerificationRecord[] {
  const map = new Map<string, StaffVerificationRecord>();

  for (const rec of records) {
    if (rec?.staffId) {
      map.set(rec.staffId, rec);
    }
  }

  for (const staff of staffMembers) {
    if (!staff?.id || staff.role !== 'staff') continue;
    const existing = map.get(staff.id);
    if (existing) {
      map.set(staff.id, {
        ...existing,
        staffName: existing.staffName || staff.fullName || staff.email,
        staffEmail: existing.staffEmail || staff.email,
        staffPhone: existing.staffPhone || staff.phone || '',
        profilePhotoUrl: existing.profilePhotoUrl || staff.profilePhotoUrl,
        liveCaptureUrl: existing.liveCaptureUrl || staff.liveCaptureUrl,
      });
    } else {
      map.set(staff.id, {
        staffId: staff.id,
        staffName: staff.fullName || staff.email,
        staffEmail: staff.email,
        staffPhone: staff.phone || '',
        status: getStaffVerificationStatus(staff),
        profilePhotoUrl: staff.profilePhotoUrl,
        liveCaptureUrl: staff.liveCaptureUrl,
        submittedAt: staff.verificationSubmittedAt,
        reviewedAt: staff.verificationReviewedAt,
        reviewedBy: staff.verificationReviewedBy,
        rejectionReason: staff.verificationRejectionReason,
        updatedAt:
          staff.verificationReviewedAt ||
          staff.verificationSubmittedAt ||
          staff.staffRegisteredAt ||
          staff.createdAt ||
          new Date(0).toISOString(),
      });
    }
  }

  const priority = (s: StaffVerificationStatus): number => {
    if (s === 'pending_verification') return 0;
    if (s === 'rejected') return 1;
    if (s === 'pending_profile') return 2;
    return 3;
  };

  return Array.from(map.values()).sort((a, b) => {
    const pDiff = priority(a.status) - priority(b.status);
    if (pDiff !== 0) return pDiff;
    return (
      new Date(b.submittedAt || b.updatedAt || 0).getTime() -
      new Date(a.submittedAt || a.updatedAt || 0).getTime()
    );
  });
}

export function summarizeVerificationCounts(
  mergedRecords: StaffVerificationRecord[]
): VerificationSummaryCounts {
  let pendingVerification = 0;
  let pendingProfile = 0;
  let verified = 0;
  let rejected = 0;
  let flaggedCount = 0;

  for (const rec of mergedRecords) {
    if (rec.status === 'pending_verification') pendingVerification += 1;
    else if (rec.status === 'verified') verified += 1;
    else if (rec.status === 'rejected') rejected += 1;
    else pendingProfile += 1;

    if (detectDuplicateVerificationFlags(rec, mergedRecords).length > 0) {
      flaggedCount += 1;
    }
  }

  return {
    pendingVerification,
    pendingProfile,
    verified,
    rejected,
    totalStaff: mergedRecords.length,
    flaggedCount,
  };
}

export function validateDirectChatMessageInput(input: {
  text?: string;
  imageUrl?: string;
}): {
  valid: boolean;
  cleanText: string;
  cleanImageUrl?: string;
  errorEn?: string;
  errorUr?: string;
} {
  const cleanText = (input.text || '').trim();
  const rawImg = (input.imageUrl || '').trim();

  if (!cleanText && !rawImg) {
    return {
      valid: false,
      cleanText: '',
      errorEn: 'Please type a message or attach a photo before sending.',
      errorUr: 'بھیجنے سے پہلے پیغام لکھیں یا تصویر منسلک کریں۔',
    };
  }
  if (cleanText.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      valid: false,
      cleanText: '',
      errorEn: `Message is too long (maximum ${MAX_CHAT_MESSAGE_LENGTH} characters).`,
      errorUr: `پیغام بہت طویل ہے (زیادہ سے زیادہ ${MAX_CHAT_MESSAGE_LENGTH} حروف)۔`,
    };
  }
  if (rawImg && !isSafeImageUrl(rawImg)) {
    return {
      valid: false,
      cleanText: '',
      errorEn: 'Attached image URL is invalid.',
      errorUr: 'منسلک تصویر کا لنک درست نہیں ہے۔',
    };
  }

  return {
    valid: true,
    cleanText,
    cleanImageUrl: rawImg || undefined,
  };
}

export function sanitizeRejectionReason(raw?: string): string {
  return (raw || '').trim().slice(0, MAX_REJECTION_REASON_LENGTH);
}

export function buildUnreadAdminChatCount(threads: AdminStaffChatThread[]): number {
  return threads.reduce((sum, t) => sum + Math.max(0, Number(t.unreadByAdminCount || 0)), 0);
}

export function buildUnreadStaffChatCount(thread?: AdminStaffChatThread | null): number {
  if (!thread) return 0;
  return Math.max(0, Number(thread.unreadByStaffCount || 0));
}

export function buildChatThreadPreview(text: string, hasImage: boolean): string {
  const clean = (text || '').trim();
  if (clean) return clean.length > 90 ? `${clean.slice(0, 87)}...` : clean;
  if (hasImage) return 'Photo attachment';
  return '';
}
