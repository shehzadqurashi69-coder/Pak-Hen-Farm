import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeParticipantKey,
  uniqueNormalizedParticipantKeys,
  parseFlexibleTimestampMs,
  normalizeAdminStaffChatThread,
  normalizeAdminStaffChatMessage,
  normalizeAndSortChatMessages,
  mergeIncomingChatMessage,
  mergeSnapshotWithLocalPending,
  replaceOptimisticChatMessage,
  markOptimisticChatMessageFailed,
  buildUnifiedStaffInboxThreads,
  doesThreadMatchStaffUser,
} from './staffInboxUtils';
import { AdminStaffChatMessage, AdminStaffChatThread, UserAccount } from '../types/farm';

const makeStaff = (overrides: Partial<UserAccount> = {}): UserAccount => ({
  id: 'STF-FAIZA01',
  email: 'Faiza.Staff@gmail.com',
  password: 'secret',
  fullName: 'Faiza',
  phone: '03001234567',
  easypaisaTitle: 'Faiza',
  easypaisaNumber: '03001234567',
  role: 'staff',
  staffActive: true,
  status: 'active',
  walletBalance: 0,
  activeHens: 0,
  referralCode: 'STF-FAZ1',
  createdAt: '2026-12-01T00:00:00.000Z',
  packages: [],
  ...overrides,
});

test('1. Normalized participant matching unifies Faiza thread docs across case, whitespace, email, and uid aliases', () => {
  const faiza = makeStaff();
  const other = makeStaff({
    id: 'STF-SABA02',
    email: 'saba@gmail.com',
    fullName: 'Saba',
    referralCode: 'STF-SAB2',
  });

  // Simulate legacy/mismatched Firestore thread doc IDs for Faiza
  const thread1 = normalizeAdminStaffChatThread('  stf-faiza01  ', {
    staffEmail: 'faiza.staff@gmail.com',
    staffName: 'Faiza',
    lastMessageText: 'Assalam o Alaikum Admin',
    lastMessageAt: '2026-12-26T08:10:00.000Z',
    unreadByAdminCount: 1,
  });
  const thread2 = normalizeAdminStaffChatThread('faiza.staff@gmail.com', {
    staffId: 'STF-FAIZA01',
    lastMessageText: 'Screenshot bhej diya hai',
    lastMessageAt: '2026-12-26T08:15:00.000Z',
    unreadByAdminCount: 2,
  });
  const sabaThread = normalizeAdminStaffChatThread('STF-SABA02', {
    staffId: 'STF-SABA02',
    staffEmail: 'saba@gmail.com',
    staffName: 'Saba',
    lastMessageText: 'Hi admin',
    lastMessageAt: '2026-12-26T08:00:00.000Z',
    unreadByAdminCount: 0,
  });

  const unified = buildUnifiedStaffInboxThreads([thread1, thread2, sabaThread], [faiza, other]);
  assert.equal(unified.length, 2, 'Faiza must collapse into exactly ONE thread row, keeping Saba untouched');

  const faizaRow = unified.find((u) => normalizeParticipantKey(u.staffName) === 'faiza')!;
  assert.ok(faizaRow);
  assert.equal(faizaRow.threadDocId, 'faiza.staff@gmail.com', 'Uses exact Firestore docId of latest thread');
  assert.ok(faizaRow.candidateThreadDocIds.includes('stf-faiza01'));
  assert.ok(faizaRow.candidateThreadDocIds.includes('faiza.staff@gmail.com'));
  assert.ok(faizaRow.candidateThreadDocIds.includes('STF-FAIZA01'));
  assert.equal(faizaRow.lastMessageText, 'Screenshot bhej diya hai');
  assert.equal(faizaRow.unreadByAdminCount, 2);

  assert.equal(doesThreadMatchStaffUser(thread1, faiza), true);
  assert.equal(doesThreadMatchStaffUser(thread2, faiza), true);
  assert.equal(doesThreadMatchStaffUser(sabaThread, faiza), false);
});

test('2. Message normalization and sorting NEVER drops messages with missing or Firestore-Timestamp createdAt', () => {
  const mIso = normalizeAdminStaffChatMessage(
    'MSG-1',
    {
      senderRole: 'staff',
      senderName: 'Faiza',
      text: 'First ISO message',
      createdAt: '2026-12-26T09:00:00.000Z',
    },
    'STF-FAIZA01'
  );
  const mFirestoreTs = normalizeAdminStaffChatMessage(
    'MSG-2',
    {
      senderRole: 'admin',
      senderName: 'Admin',
      message: 'Reply with Timestamp object',
      timestamp: { toDate: () => new Date('2026-12-26T09:05:00.000Z') },
    },
    'STF-FAIZA01'
  );
  const mSecondsObj = normalizeAdminStaffChatMessage(
    'MSG-3',
    {
      senderRole: 'staff',
      senderName: 'Faiza',
      body: 'Reply with seconds field',
      sentAt: { seconds: Math.floor(Date.parse('2026-12-26T09:02:00.000Z') / 1000) },
    },
    'STF-FAIZA01'
  );
  const mMissingTs = normalizeAdminStaffChatMessage(
    'MSG-4',
    {
      senderRole: 'admin',
      senderName: 'Admin',
      text: 'Message missing createdAt completely',
    },
    'STF-FAIZA01'
  );

  const sorted = normalizeAndSortChatMessages([mMissingTs, mFirestoreTs, mSecondsObj, mIso]);
  assert.equal(sorted.length, 4, 'All 4 messages must be preserved — zero dropped!');
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['MSG-1', 'MSG-3', 'MSG-2', 'MSG-4']
  );
  assert.equal(sorted[1].text, 'Reply with seconds field');
  assert.equal(sorted[2].text, 'Reply with Timestamp object');
  assert.equal(sorted[3].text, 'Message missing createdAt completely');
  assert.equal(parseFlexibleTimestampMs(null), 0);
  assert.equal(parseFlexibleTimestampMs('not-a-date'), 0);
});

test('3. Immediate local append and snapshot merge preserve Admin-sent messages with zero flicker or duplication', () => {
  const initial: AdminStaffChatMessage[] = [
    {
      id: 'M-1',
      threadStaffId: 'STF-FAIZA01',
      senderRole: 'staff',
      senderId: 'STF-FAIZA01',
      senderName: 'Faiza',
      text: 'Hello Admin',
      createdAt: '2026-12-26T10:00:00.000Z',
    },
  ];
  const adminSent: AdminStaffChatMessage = {
    id: 'M-2',
    threadStaffId: 'STF-FAIZA01',
    senderRole: 'admin',
    senderId: 'ADM-1',
    senderName: 'Admin',
    text: 'Walikum Assalam Faiza, verified!',
    createdAt: '2026-12-26T10:01:00.000Z',
  };

  // Immediately append after send
  const afterSend = mergeIncomingChatMessage(initial, adminSent);
  assert.equal(afterSend.length, 2);
  assert.equal(afterSend[1].id, 'M-2');

  // Stale snapshot arrives WITHOUT M-2 yet -> M-2 stays visible!
  const beforeRoundTrip = mergeSnapshotWithLocalPending(initial, [adminSent]);
  assert.equal(beforeRoundTrip.merged.length, 2);
  assert.equal(beforeRoundTrip.remainingPending.length, 1);

  // Fresh snapshot arrives WITH M-2 -> deduplicated cleanly and pending cleared
  const afterRoundTrip = mergeSnapshotWithLocalPending([...initial, adminSent], [adminSent]);
  assert.equal(afterRoundTrip.merged.length, 2);
  assert.equal(afterRoundTrip.remainingPending.length, 0);
});

test('4. uniqueNormalizedParticipantKeys trims, lowercases, and deduplicates across all staff IDs', () => {
  const keys = uniqueNormalizedParticipantKeys([
    '  STF-ALI01 ',
    'stf-ali01',
    'ALI.Staff@gmail.com',
    'ali.staff@gmail.com',
    '',
    null,
    undefined,
    'UID-99',
  ]);
  assert.deepEqual(keys, ['stf-ali01', 'ali.staff@gmail.com', 'uid-99']);
});

test('5. Optimistic message lifecycle handles sending -> sent replacement and failed retry preservation', () => {
  const base: AdminStaffChatMessage[] = [
    {
      id: 'M-1',
      threadStaffId: 'STF-AYESHA01',
      senderRole: 'staff',
      senderId: 'STF-AYESHA01',
      senderName: 'Ayesha',
      text: 'Initial message',
      createdAt: '2026-12-26T11:00:00.000Z',
      deliveryStatus: 'sent',
    },
  ];
  const optimistic: AdminStaffChatMessage = {
    id: 'OPT-123',
    threadStaffId: 'STF-AYESHA01',
    senderRole: 'admin',
    senderId: 'ADM-1',
    senderName: 'Admin',
    text: 'Working on it!',
    createdAt: '2026-12-26T11:01:00.000Z',
    deliveryStatus: 'sending',
  };

  // Show immediately while sending
  const sendingList = mergeIncomingChatMessage(base, optimistic);
  assert.equal(sendingList.length, 2);
  assert.equal(sendingList[1].deliveryStatus, 'sending');

  // Mark failed if Firestore write fails -> stays visible for retry
  const failedList = markOptimisticChatMessageFailed(sendingList, 'OPT-123');
  assert.equal(failedList.length, 2);
  assert.equal(failedList[1].deliveryStatus, 'failed');

  // Replace cleanly on retry success with server-confirmed message
  const confirmed: AdminStaffChatMessage = {
    ...optimistic,
    id: 'ADMMSG-REAL-1',
    deliveryStatus: 'sent',
  };
  const replaced = replaceOptimisticChatMessage(failedList, 'OPT-123', confirmed);
  assert.equal(replaced.length, 2);
  assert.equal(replaced[1].id, 'ADMMSG-REAL-1');
  assert.equal(replaced[1].deliveryStatus, 'sent');
  assert.ok(!replaced.some((m) => m.id === 'OPT-123'));
});

test('6. Threads with empty/missing updatedAt or lastMessageAt stay visible and honor *Server timestamp fallbacks', () => {
  const noTsThread = normalizeAdminStaffChatThread('STF-NOMAN05', {
    staffId: 'STF-NOMAN05',
    staffName: 'Noman',
    staffEmail: 'noman@gmail.com',
    lastMessageText: 'Hello without timestamps',
    updatedAt: '',
    lastMessageAt: null,
  });
  const serverTsThread = normalizeAdminStaffChatThread('STF-HIRA06', {
    staffId: 'STF-HIRA06',
    staffName: 'Hira',
    staffEmail: 'hira@gmail.com',
    lastMessageText: 'Uses server timestamp',
    lastMessageAtServer: { seconds: Math.floor(Date.parse('2026-12-26T12:30:00.000Z') / 1000) },
  });
  const serverTsMsg = normalizeAdminStaffChatMessage(
    'MSG-SRV-1',
    {
      senderRole: 'staff',
      senderId: 'STF-HIRA06',
      senderName: 'Hira',
      text: 'Checking server timestamp fallback',
      createdAtServer: { toDate: () => new Date('2026-12-26T12:30:00.000Z') },
    },
    'STF-HIRA06'
  );

  assert.equal(serverTsThread.lastMessageAt, '2026-12-26T12:30:00.000Z');
  assert.equal(serverTsMsg.createdAt, '2026-12-26T12:30:00.000Z');
  assert.equal(serverTsMsg.deliveryStatus, 'sent');
  assert.deepEqual(noTsThread.participantKeys, ['stf-noman05', 'noman@gmail.com']);

  const unified = buildUnifiedStaffInboxThreads([noTsThread, serverTsThread], []);
  assert.equal(unified.length, 2, 'Thread missing updatedAt/lastMessageAt must NOT be hidden');
  assert.equal(unified[0].staffId, 'STF-HIRA06');
  assert.equal(unified[1].staffId, 'STF-NOMAN05');
  assert.equal(unified[1].lastMessageText, 'Hello without timestamps');
});

