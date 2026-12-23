import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIP_SUPPORT_MIN_HENS_EXCLUSIVE,
  resolveUserHenCountForVip,
  isVipSupportEligible,
  hasStaffRepliedToTicket,
  buildSafePublicOfficerCard,
  resolveTicketSupportDisplay,
  getDisplaySenderLabelForUserTicket,
  sanitizeTicketForPrivacy,
} from './vipSupportRules';
import type { SupportTicket, SupportTicketMessage, UserAccount } from '../types/farm';

const makeTicket = (overrides: Partial<SupportTicket> = {}): SupportTicket => ({
  id: 'TKT-101',
  userId: 'USR-1',
  userName: 'Investor',
  userEmail: 'inv@gmail.com',
  userPhone: '03001112222',
  subject: 'Withdraw help',
  message: 'When will my withdrawal arrive?',
  status: 'in_progress',
  createdAt: '2026-12-22T10:00:00.000Z',
  assignedStaffId: 'STF-42',
  assignedStaffName: 'Ayesha Khan',
  assignedStaffEmail: 'ayesha.staff@gmail.com',
  staffReply: 'Your withdrawal is being processed today.',
  messages: [
    {
      id: 'M1',
      senderRole: 'user',
      senderId: 'USR-1',
      senderName: 'Investor',
      text: 'When will my withdrawal arrive?',
      createdAt: '2026-12-22T10:00:00.000Z',
    },
    {
      id: 'M2',
      senderRole: 'staff',
      senderId: 'STF-42',
      senderName: 'Ayesha Khan',
      text: 'Your withdrawal is being processed today.',
      createdAt: '2026-12-22T10:05:00.000Z',
    },
  ],
  ...overrides,
});

describe('vipSupportRules', () => {
  it('enforces strictly > 500 hens boundary (500 is NOT VIP, 501 IS VIP)', () => {
    assert.equal(VIP_SUPPORT_MIN_HENS_EXCLUSIVE, 500);
    assert.equal(isVipSupportEligible(0), false);
    assert.equal(isVipSupportEligible(499), false);
    assert.equal(isVipSupportEligible(500), false);
    assert.equal(isVipSupportEligible(501), true);
    assert.equal(isVipSupportEligible(1200), true);
  });

  it('resolves user hen count cleanly from activeHens or active packages', () => {
    const userByField = { activeHens: 550, packages: [] } as Pick<UserAccount, 'activeHens' | 'packages'>;
    assert.equal(resolveUserHenCountForVip(userByField), 550);

    const userByPackages = {
      activeHens: 100,
      packages: [
        {
          id: 'P1',
          packageId: 'pkg-500',
          hens: 520,
          purchasePrice: 52000,
          purchasedAt: '2026-12-01T00:00:00.000Z',
          approvedAt: '2026-12-01T00:00:00.000Z',
          tid: 'TID1',
          active: true,
        },
      ],
    } as Pick<UserAccount, 'activeHens' | 'packages'>;
    assert.equal(resolveUserHenCountForVip(userByPackages), 520);
  });

  it('hides staff identity/photo/email/phone for users with 500 or fewer hens', () => {
    const ticket = makeTicket();
    const staffMap = {
      'STF-42': {
        staffId: 'STF-42',
        fullName: 'Ayesha Khan',
        email: 'ayesha.staff@gmail.com',
        phone: '03009998888',
        profilePhotoUrl: '/uploads/staff-verification/ayesha.jpg',
      },
    };

    const res500 = resolveTicketSupportDisplay({
      ticket,
      userHenCount: 500,
      officerByStaffId: staffMap,
    });
    assert.equal(res500.showVipCard, false);
    assert.equal(res500.officer, null);
    assert.equal(res500.genericLabelEn, 'Support Team (STF-42)');

    const staffMsg = ticket.messages![1] as SupportTicketMessage;
    assert.equal(getDisplaySenderLabelForUserTicket(staffMsg, ticket, 500, 'en', staffMap), 'Support Team');
    assert.equal(getDisplaySenderLabelForUserTicket(staffMsg, ticket, 500, 'ur', staffMap), 'سپورٹ ٹیم');
  });

  it('shows Assigned Support Officer card ONLY when hens > 500 AND staff has replied', () => {
    const unanswered = makeTicket({
      staffReply: undefined,
      messages: [
        {
          id: 'M1',
          senderRole: 'user',
          senderId: 'USR-1',
          senderName: 'Investor',
          text: 'Hello?',
          createdAt: '2026-12-22T10:00:00.000Z',
        },
      ],
    });
    assert.equal(hasStaffRepliedToTicket(unanswered), false);
    assert.equal(
      resolveTicketSupportDisplay({ ticket: unanswered, userHenCount: 700 }).showVipCard,
      false
    );

    const answered = makeTicket();
    const staffMap = {
      'STF-42': {
        staffId: 'STF-42',
        fullName: 'Ayesha Khan',
        email: 'ayesha.staff@gmail.com',
        phone: '03009998888',
        profilePhotoUrl: '/uploads/staff-verification/ayesha.jpg',
      },
    };
    const resVip = resolveTicketSupportDisplay({
      ticket: answered,
      userHenCount: 501,
      officerByStaffId: staffMap,
    });
    assert.equal(resVip.showVipCard, true);
    assert.deepEqual(resVip.officer, staffMap['STF-42']);
    assert.equal(
      getDisplaySenderLabelForUserTicket(answered.messages![1], answered, 501, 'en', staffMap),
      'Ayesha Khan'
    );
  });

  it('NEVER includes liveCaptureUrl or unsafe URLs in the public officer card', () => {
    const rawStaffWithSelfie = {
      id: 'STF-42',
      fullName: 'Ayesha Khan',
      email: 'ayesha.staff@gmail.com',
      phone: '03009998888',
      profilePhotoUrl: '/uploads/staff-verification/profile.jpg',
      liveCaptureUrl: '/uploads/staff-verification/secret_live_selfie.jpg',
    } as Partial<UserAccount>;

    const card = buildSafePublicOfficerCard('STF-42', rawStaffWithSelfie);
    assert.ok(card);
    assert.equal('liveCaptureUrl' in (card as unknown as Record<string, unknown>), false);
    assert.equal(card!.profilePhotoUrl, '/uploads/staff-verification/profile.jpg');

    const badPhotoCard = buildSafePublicOfficerCard('STF-42', {
      ...rawStaffWithSelfie,
      profilePhotoUrl: 'javascript:alert(1)',
    });
    assert.equal(badPhotoCard!.profilePhotoUrl, undefined);
  });

  it('strips staff PII when sanitizing tickets for non-VIP view or localStorage cache', () => {
    const ticket = makeTicket();
    const cleaned = sanitizeTicketForPrivacy(ticket);
    assert.equal(cleaned.assignedStaffEmail, undefined);
    assert.equal(cleaned.assignedStaffName, undefined);
    assert.equal(cleaned.seenByStaffName, undefined);
    assert.equal(cleaned.solvedByStaffName, undefined);
    assert.equal(cleaned.messages![1].senderName, 'Support Team');
    assert.equal(cleaned.assignedStaffId, 'STF-42');
    assert.equal(cleaned.messages![0].senderName, 'Investor');
  });
});
