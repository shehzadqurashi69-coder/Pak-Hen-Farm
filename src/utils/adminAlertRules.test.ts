import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminAlertFromCapitalExitSubmission,
  buildAdminAlertFromCapitalExitCancellation,
  buildAdminAlertFromWithdrawalSubmission,
  mergeAndHydrateAdminNotifications,
  summarizeCapitalExitNotices,
  filterCapitalExitNotices,
  resolveCapitalExitBucket,
} from './adminAlertRules';
import {
  AdminNotification,
  CapitalExitRequest,
  UserAccount,
  WithdrawalRequest,
} from '../types/farm';

const sampleUser: UserAccount = {
  id: 'USR-EXIT-1',
  email: 'investor@pakhen.test',
  password: 'x',
  fullName: 'Bilal Ahmad',
  phone: '03001234567',
  easypaisaTitle: 'Bilal Ahmad',
  easypaisaNumber: '03001234567',
  role: 'user',
  walletBalance: 4500,
  activeHens: 20,
  referralCode: 'BILAL',
  createdAt: '2026-01-01T00:00:00.000Z',
  packages: [
    {
      id: 'PKG-1',
      packageId: 'pkg-20',
      hens: 20,
      purchasePrice: 20000,
      purchasedAt: '2026-09-01T00:00:00.000Z',
      approvedAt: '2026-09-01T00:00:00.000Z',
      activatedAt: '2026-09-01T00:00:00.000Z',
      expiresAt: '2026-12-01T00:00:00.000Z',
      tid: 'TID-1',
      active: true,
      shedId: 'Shed-101',
    },
  ],
};

function makeExit(overrides: Partial<CapitalExitRequest> = {}): CapitalExitRequest {
  return {
    id: 'CEXIT-ABC123',
    userId: sampleUser.id,
    userName: sampleUser.fullName,
    userEmail: sampleUser.email,
    userPhone: sampleUser.phone,
    requestedCapitalPkr: 15000,
    activeCapitalAtRequestPkr: 20000,
    requestedAt: '2026-12-01T10:00:00.000Z',
    noticeEndsAt: '2027-02-01T10:00:00.000Z',
    noticeMonths: 2,
    status: 'notice_active',
    payoutGateway: 'Easypaisa',
    payoutAccountNumber: '03001234567',
    payoutAccountTitle: 'Bilal Ahmad',
    subjectToActualFarmPnL: true,
    cumulativePnLAdjustmentDuringNoticePkr: 0,
    ...overrides,
  };
}

test('1. Builds accurate persistent Admin Alerts for Capital Exit submit, cancel, and Withdrawal submit', () => {
  const now = new Date('2026-12-10T10:00:00.000Z');
  const exitReq = makeExit();

  const submitAlert = buildAdminAlertFromCapitalExitSubmission(exitReq, sampleUser, now);
  assert.equal(submitAlert.id, 'ADMALERT-CEXIT-CEXIT-ABC123');
  assert.equal(submitAlert.type, 'capital_exit_submitted');
  assert.equal(submitAlert.amountPkr, 15000);
  assert.equal(submitAlert.referenceId, 'CEXIT-ABC123');
  assert.equal(submitAlert.noticeEndsAt, '2027-02-01T10:00:00.000Z');
  assert.equal(submitAlert.userPhone, '03001234567');
  assert.deepEqual(submitAlert.shedIds, ['Shed-101']);
  assert.equal(submitAlert.read, false);

  const cancelAlert = buildAdminAlertFromCapitalExitCancellation(
    exitReq,
    sampleUser,
    'Changed mind',
    '2026-12-10T12:00:00.000Z'
  );
  assert.equal(cancelAlert.id, 'ADMALERT-CEXIT-CANCEL-CEXIT-ABC123');
  assert.equal(cancelAlert.type, 'capital_exit_cancelled');
  assert.ok(cancelAlert.messageEn.includes('Changed mind'));

  const wd: WithdrawalRequest = {
    id: 'WDR-999',
    userId: sampleUser.id,
    userName: sampleUser.fullName,
    userEmail: sampleUser.email,
    amount: 2500,
    eggsEquivalent: 83,
    easypaisaNumber: '03001234567',
    easypaisaTitle: 'Bilal Ahmad',
    status: 'pending',
    requestedAt: '2026-12-10T09:00:00.000Z',
  };
  const wdAlert = buildAdminAlertFromWithdrawalSubmission(wd, sampleUser, now);
  assert.equal(wdAlert.id, 'ADMALERT-WDR-WDR-999');
  assert.equal(wdAlert.type, 'withdrawal_submitted');
  assert.equal(wdAlert.amountPkr, 2500);
  assert.equal(wdAlert.referenceId, 'WDR-999');
});

test('2. Hydrates past/existing active Capital Exit Notices into Admin Alerts without duplicating persisted alerts', () => {
  const now = new Date('2026-12-10T10:00:00.000Z');
  const legacyActiveExit = makeExit({
    id: 'CEXIT-LEGACY-01',
    requestedAt: '2026-11-20T08:00:00.000Z',
    noticeEndsAt: '2027-01-20T08:00:00.000Z',
    requestedCapitalPkr: 10000,
  });
  const newActiveExit = makeExit({
    id: 'CEXIT-NEW-02',
    requestedAt: '2026-12-10T08:00:00.000Z',
    noticeEndsAt: '2027-02-10T08:00:00.000Z',
    requestedCapitalPkr: 20000,
  });
  const settledOldExit = makeExit({
    id: 'CEXIT-OLD-SETTLED',
    status: 'settled',
  });

  const persistedAlert: AdminNotification = {
    ...buildAdminAlertFromCapitalExitSubmission(newActiveExit, sampleUser, now),
    read: true,
  };

  const merged = mergeAndHydrateAdminNotifications(
    [persistedAlert],
    [legacyActiveExit, newActiveExit, settledOldExit],
    [],
    new Map([[sampleUser.id, sampleUser]]),
    new Set(),
    now
  );

  // Should contain 2 alerts: persisted CEXIT-NEW-02 (read=true) + synthesized CEXIT-LEGACY-01 (unread, syntheticBackfill=true)
  // Settled exit should NOT create a synthetic unread alert!
  assert.equal(merged.length, 2);
  assert.equal(merged[0].referenceId, 'CEXIT-NEW-02');
  assert.equal(merged[0].read, true);
  assert.equal(merged[1].referenceId, 'CEXIT-LEGACY-01');
  assert.equal(merged[1].syntheticBackfill, true);
  assert.equal(merged[1].read, false);
});

test('3. Summarizes and filters Capital Exit Notices accurately across Active, Matured, Settled, and Cancelled buckets', () => {
  const now = new Date('2026-12-10T10:00:00.000Z');
  const activeNotice = makeExit({
    id: 'CEXIT-ACTIVE',
    requestedAt: '2026-12-05T10:00:00.000Z',
    noticeEndsAt: '2027-02-05T10:00:00.000Z',
    requestedCapitalPkr: 10000,
  });
  const maturedNotice = makeExit({
    id: 'CEXIT-MATURED',
    userName: 'Zainab Khan',
    requestedAt: '2026-10-01T10:00:00.000Z',
    noticeEndsAt: '2026-12-01T10:00:00.000Z',
    requestedCapitalPkr: 25000,
  });
  const settledNotice = makeExit({
    id: 'CEXIT-SETTLED',
    status: 'settled',
    requestedCapitalPkr: 12000,
    finalSettlementPkr: 12600,
  });
  const cancelledNotice = makeExit({
    id: 'CEXIT-CANCELLED',
    status: 'cancelled',
    requestedCapitalPkr: 8000,
  });

  const list = [activeNotice, maturedNotice, settledNotice, cancelledNotice];
  assert.equal(resolveCapitalExitBucket(activeNotice, now), 'active');
  assert.equal(resolveCapitalExitBucket(maturedNotice, now), 'matured');
  assert.equal(resolveCapitalExitBucket(settledNotice, now), 'settled');
  assert.equal(resolveCapitalExitBucket(cancelledNotice, now), 'cancelled');

  const summary = summarizeCapitalExitNotices(list, now);
  assert.equal(summary.totalCount, 4);
  assert.equal(summary.activeNoticeCount, 1);
  assert.equal(summary.activeNoticeTotalPkr, 10000);
  assert.equal(summary.maturedReadyCount, 1);
  assert.equal(summary.maturedReadyTotalPkr, 25000);
  assert.equal(summary.openCount, 2);
  assert.equal(summary.openTotalPkr, 35000);
  assert.equal(summary.settledCount, 1);
  assert.equal(summary.settledTotalPkr, 12600);
  assert.equal(summary.cancelledCount, 1);

  assert.equal(filterCapitalExitNotices(list, 'all', '', new Map(), now).length, 4);
  assert.equal(filterCapitalExitNotices(list, 'active', '', new Map(), now).length, 2); // Both active + matured open notices
  assert.equal(filterCapitalExitNotices(list, 'matured', '', new Map(), now).length, 1);
  assert.equal(filterCapitalExitNotices(list, 'settled', '', new Map(), now).length, 1);
  assert.equal(filterCapitalExitNotices(list, 'cancelled', '', new Map(), now).length, 1);
  assert.equal(filterCapitalExitNotices(list, 'all', 'zainab', new Map(), now)[0].id, 'CEXIT-MATURED');
  assert.equal(filterCapitalExitNotices(list, 'all', 'CEXIT-ACTIVE', new Map(), now)[0].id, 'CEXIT-ACTIVE');
});
