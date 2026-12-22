import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getStaffVerificationStatus,
  isStaffVerified,
  canStaffAccessSosQueue,
  evaluateStaffVerificationSubmission,
  computeHammingDistanceHex,
  detectDuplicateVerificationFlags,
  mergeStaffVerificationEntries,
  summarizeVerificationCounts,
  validateDirectChatMessageInput,
  buildUnreadAdminChatCount,
  buildUnreadStaffChatCount,
  buildChatThreadPreview,
  sanitizeRejectionReason,
} from './staffVerificationRules';
import type { AdminStaffChatThread, StaffVerificationRecord, UserAccount } from '../types/farm';

const makeStaff = (overrides: Partial<UserAccount> = {}): UserAccount => ({
  id: 'STF-1',
  email: 'ali@gmail.com',
  password: 'pw',
  fullName: 'Ali Raza',
  phone: '03001234567',
  easypaisaTitle: 'Ali Raza',
  easypaisaNumber: '03001234567',
  role: 'staff',
  staffActive: true,
  status: 'active',
  walletBalance: 0,
  activeHens: 0,
  referralCode: 'STAFFALI',
  createdAt: '2026-12-20T08:00:00.000Z',
  packages: [],
  ...overrides,
});

describe('staffVerificationRules', () => {
  it('treats missing/legacy verificationStatus as pending_profile and blocks SOS access', () => {
    const legacyStaff = makeStaff({ verificationStatus: undefined });
    assert.equal(getStaffVerificationStatus(legacyStaff), 'pending_profile');
    assert.equal(isStaffVerified(legacyStaff), false);
    const access = canStaffAccessSosQueue(legacyStaff);
    assert.equal(access.allowed, false);
    assert.equal(access.status, 'pending_profile');
  });

  it('allows SOS Queue access ONLY when staff is active AND verified', () => {
    const verified = makeStaff({ verificationStatus: 'verified' });
    assert.equal(isStaffVerified(verified), true);
    assert.equal(canStaffAccessSosQueue(verified).allowed, true);

    const suspendedVerified = makeStaff({ verificationStatus: 'verified', staffActive: false });
    assert.equal(canStaffAccessSosQueue(suspendedVerified).allowed, false);

    const pendingReview = makeStaff({ verificationStatus: 'pending_verification' });
    assert.equal(canStaffAccessSosQueue(pendingReview).allowed, false);
    assert.equal(canStaffAccessSosQueue(pendingReview).status, 'pending_verification');

    const rejected = makeStaff({ verificationStatus: 'rejected' });
    assert.equal(canStaffAccessSosQueue(rejected).allowed, false);
    assert.equal(canStaffAccessSosQueue(rejected).status, 'rejected');
  });

  it('validates mandatory Step A profile photo and Step B live capture before submit', () => {
    assert.equal(
      evaluateStaffVerificationSubmission({ profilePhotoUrl: '', liveCaptureUrl: '/uploads/staff-verification/live.jpg' }).valid,
      false
    );
    assert.equal(
      evaluateStaffVerificationSubmission({ profilePhotoUrl: '/uploads/staff-verification/p.jpg', liveCaptureUrl: '' }).valid,
      false
    );
    assert.equal(
      evaluateStaffVerificationSubmission({
        profilePhotoUrl: 'javascript:alert(1)',
        liveCaptureUrl: '/uploads/staff-verification/live.jpg',
      }).valid,
      false
    );
    assert.equal(
      evaluateStaffVerificationSubmission({
        profilePhotoUrl: '/uploads/staff-verification/p.jpg',
        liveCaptureUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      }).valid,
      true
    );
  });

  it('computes 64-bit hex Hamming distance accurately and detects duplicate flags without auto-banning', () => {
    assert.equal(computeHammingDistanceHex('0000000000000000', '0000000000000000'), 0);
    assert.equal(computeHammingDistanceHex('0000000000000000', '000000000000000f'), 4);
    assert.equal(computeHammingDistanceHex('0000000000000000', 'ffffffffffffffff'), 64);
    assert.equal(computeHammingDistanceHex('bad', '0000000000000000'), null);

    const recA: StaffVerificationRecord = {
      staffId: 'STF-A',
      staffName: 'Usman',
      staffEmail: 'u@gmail.com',
      staffPhone: '03001112222',
      status: 'pending_verification',
      profilePhotoHash: 'abcd1234567890ef',
      liveCaptureHash: '1111222233334444',
      updatedAt: '2026-12-22T10:00:00.000Z',
    };
    const recB: StaffVerificationRecord = {
      staffId: 'STF-B',
      staffName: 'Bilal',
      staffEmail: 'b@gmail.com',
      staffPhone: '03003334444',
      status: 'verified',
      profilePhotoHash: 'abcd1234567890ee', // 1 bit difference
      liveCaptureHash: 'ffffffff00000000',
      updatedAt: '2026-12-22T09:00:00.000Z',
    };
    const recC: StaffVerificationRecord = {
      staffId: 'STF-C',
      staffName: 'Sana',
      staffEmail: 's@gmail.com',
      staffPhone: '03005556666',
      status: 'verified',
      profilePhotoHash: '0f0f0f0f0f0f0f0f',
      liveCaptureHash: 'f0f0f0f0f0f0f0f0',
      updatedAt: '2026-12-22T08:00:00.000Z',
    };

    const flagsA = detectDuplicateVerificationFlags(recA, [recA, recB, recC]);
    assert.equal(flagsA.length, 1);
    assert.equal(flagsA[0].matchedStaffId, 'STF-B');
    assert.equal(flagsA[0].matchType, 'profile_photo');
    assert.equal(flagsA[0].hammingDistance, 1);

    const flagsC = detectDuplicateVerificationFlags(recC, [recA, recB, recC]);
    assert.equal(flagsC.length, 0);
  });

  it('merges legacy staff with verification records and summarizes counts in review priority order', () => {
    const staffList = [
      makeStaff({ id: 'STF-LEGACY', fullName: 'Legacy Staff', verificationStatus: undefined }),
      makeStaff({ id: 'STF-VER', fullName: 'Verified Staff', verificationStatus: 'verified' }),
      makeStaff({ id: 'STF-PEND', fullName: 'Pending Staff', verificationStatus: 'pending_verification' }),
      makeStaff({ id: 'STF-REJ', fullName: 'Rejected Staff', verificationStatus: 'rejected' }),
    ];
    const records: StaffVerificationRecord[] = [
      {
        staffId: 'STF-PEND',
        staffName: 'Pending Staff',
        staffEmail: 'pend@gmail.com',
        staffPhone: '03001111111',
        status: 'pending_verification',
        submittedAt: '2026-12-22T12:00:00.000Z',
        updatedAt: '2026-12-22T12:00:00.000Z',
      },
    ];

    const merged = mergeStaffVerificationEntries(staffList, records);
    assert.equal(merged.length, 4);
    assert.equal(merged[0].staffId, 'STF-PEND');
    assert.equal(merged[1].staffId, 'STF-REJ');
    assert.equal(merged[2].staffId, 'STF-LEGACY');
    assert.equal(merged[3].staffId, 'STF-VER');

    const summary = summarizeVerificationCounts(merged);
    assert.equal(summary.pendingVerification, 1);
    assert.equal(summary.rejected, 1);
    assert.equal(summary.pendingProfile, 1);
    assert.equal(summary.verified, 1);
    assert.equal(summary.totalStaff, 4);
  });

  it('validates direct chat messages, previews, rejection reasons, and unread counts', () => {
    assert.equal(validateDirectChatMessageInput({ text: '   ', imageUrl: '' }).valid, false);
    assert.equal(validateDirectChatMessageInput({ text: 'Hello Admin' }).valid, true);
    assert.equal(
      validateDirectChatMessageInput({ text: '', imageUrl: '/uploads/staff-chat/shot.jpg' }).valid,
      true
    );
    assert.equal(
      validateDirectChatMessageInput({ text: 'x'.repeat(2005) }).valid,
      false
    );
    assert.equal(
      validateDirectChatMessageInput({ text: 'ok', imageUrl: 'vbscript:bad' }).valid,
      false
    );

    assert.equal(buildChatThreadPreview('  ', true), 'Photo attachment');
    assert.equal(buildChatThreadPreview('Need help with SOS ticket', false), 'Need help with SOS ticket');
    assert.equal(sanitizeRejectionReason('  Blurry selfie  '), 'Blurry selfie');

    const threads: AdminStaffChatThread[] = [
      {
        staffId: 'S1',
        staffName: 'A',
        staffEmail: 'a@g.com',
        staffPhone: '0300',
        lastMessageText: 'hi',
        lastMessageSenderRole: 'staff',
        lastMessageAt: '2026-12-22T10:00:00Z',
        unreadByAdminCount: 3,
        unreadByStaffCount: 1,
        updatedAt: '2026-12-22T10:00:00Z',
      },
      {
        staffId: 'S2',
        staffName: 'B',
        staffEmail: 'b@g.com',
        staffPhone: '0301',
        lastMessageText: 'ok',
        lastMessageSenderRole: 'admin',
        lastMessageAt: '2026-12-22T11:00:00Z',
        unreadByAdminCount: 2,
        unreadByStaffCount: 0,
        updatedAt: '2026-12-22T11:00:00Z',
      },
    ];
    assert.equal(buildUnreadAdminChatCount(threads), 5);
    assert.equal(buildUnreadStaffChatCount(threads[0]), 1);
    assert.equal(buildUnreadStaffChatCount(null), 0);
  });
});
