import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOS_EVAL_IMMEDIATE_CAP,
  SOS_EVAL_SCHEDULED_CAP,
  SOS_EVAL_TOTAL_CAP,
  SOS_EVAL_PERSONAS,
  getPktDateString,
  isWithinSosEvalScheduleWindow,
  computeDueScheduledEvalCount,
  planDueEvaluationReleases,
  buildSupportTicketFromEvalPersona,
  buildFollowUpUserMessageForTicket,
  summarizeEvalBatchProgress,
  buildStaffSosLeaderboard,
} from './sosEvalQueue';
import { SosEvaluationBatchState, SupportTicket, UserAccount } from '../types/farm';

test('1. Strict 50-ticket split (3 immediate + 47 scheduled) with 100% unique personas and zero bot/test/auto labels', () => {
  assert.equal(SOS_EVAL_PERSONAS.length, 50);

  const immediate = SOS_EVAL_PERSONAS.filter((p) => p.kind === 'immediate');
  const scheduled = SOS_EVAL_PERSONAS.filter((p) => p.kind === 'scheduled');
  assert.equal(immediate.length, SOS_EVAL_IMMEDIATE_CAP);
  assert.equal(scheduled.length, SOS_EVAL_SCHEDULED_CAP);

  const names = new Set<string>();
  const emails = new Set<string>();
  const phones = new Set<string>();
  const ticketIds = new Set<string>();
  const userIds = new Set<string>();
  const subjects = new Set<string>();
  const messages = new Set<string>();

  for (let i = 0; i < SOS_EVAL_PERSONAS.length; i++) {
    const p = SOS_EVAL_PERSONAS[i];
    assert.equal(p.slot, i + 1);
    assert.match(p.userPhone, /^03\d{2}-\d{7}$/, `Invalid Pakistani phone: ${p.userPhone}`);
    assert.match(p.userEmail, /^[^\s@]+@gmail\.com$/, `Invalid Gmail: ${p.userEmail}`);

    // Must never contain "auto", "bot", "test", or "eval" in staff-facing ticket fields
    const staffVisibleText = `${p.ticketId} ${p.userId} ${p.userName} ${p.userEmail} ${p.subject} ${p.message}`.toLowerCase();
    assert.equal(/\b(auto|bot|test|eval|simulated)\b/.test(staffVisibleText), false, `Forbidden label in slot ${p.slot}: ${staffVisibleText}`);

    names.add(p.userName.toLowerCase());
    emails.add(p.userEmail.toLowerCase());
    phones.add(p.userPhone);
    ticketIds.add(p.ticketId);
    userIds.add(p.userId);
    subjects.add(p.subject.toLowerCase());
    messages.add(p.message.toLowerCase());
  }

  assert.equal(names.size, 50);
  assert.equal(emails.size, 50);
  assert.equal(phones.size, 50);
  assert.equal(ticketIds.size, 50);
  assert.equal(userIds.size, 50);
  assert.equal(subjects.size, 50);
  assert.equal(messages.size, 50);
});

test('2. Scheduled batch releases ONLY on 2026-12-17 between 11:00 AM and 11:00 PM PKT at 1 ticket/min (never > 47)', () => {
  // Dec 16, 2026 PKT -> strictly 0
  const dec16Night = Date.parse('2026-12-16T23:55:00+05:00');
  assert.equal(getPktDateString(dec16Night), '2026-12-16');
  assert.equal(isWithinSosEvalScheduleWindow(dec16Night), false);
  assert.equal(computeDueScheduledEvalCount(dec16Night), 0);

  // Dec 17, 2026 at 10:59:59 PKT (before 11:00 AM) -> strictly 0
  const dec17Before = Date.parse('2026-12-17T10:59:59+05:00');
  assert.equal(getPktDateString(dec17Before), '2026-12-17');
  assert.equal(computeDueScheduledEvalCount(dec17Before), 0);

  // Dec 17, 2026 at 11:00:00 PKT -> 1st scheduled ticket
  assert.equal(computeDueScheduledEvalCount(Date.parse('2026-12-17T11:00:00+05:00')), 1);

  // Dec 17, 2026 at 11:09:45 PKT -> 10th scheduled ticket (1/min)
  assert.equal(computeDueScheduledEvalCount(Date.parse('2026-12-17T11:09:45+05:00')), 10);

  // Dec 17, 2026 at 11:46:00 PKT -> all 47 scheduled tickets due
  assert.equal(computeDueScheduledEvalCount(Date.parse('2026-12-17T11:46:00+05:00')), 47);

  // Dec 17, 2026 at 10:59:00 PM PKT -> still capped at 47 (never 48+)
  assert.equal(computeDueScheduledEvalCount(Date.parse('2026-12-17T22:59:00+05:00')), 47);

  // Dec 17, 2026 at 11:00:01 PM PKT (after 11:00 PM) -> window closed -> 0 new scheduled
  assert.equal(computeDueScheduledEvalCount(Date.parse('2026-12-17T23:00:01+05:00')), 0);

  // Dec 18, 2026 -> strictly 0
  assert.equal(computeDueScheduledEvalCount(Date.parse('2026-12-18T12:00:00+05:00')), 0);
});

test('3. Release planner enforces 3+47=50 idempotent cap and respects Admin reset state', () => {
  const dec16Ms = Date.parse('2026-12-16T23:30:00+05:00');

  // Fresh first deploy on Dec 16 -> initializes batch doc and releases ONLY the 3 immediate tickets
  const initialPlan = planDueEvaluationReleases({ batchState: null, nowMs: dec16Ms });
  assert.equal(initialPlan.shouldInitBatchDoc, true);
  assert.deepEqual(initialPlan.immediateSlotsToRelease, [1, 2, 3]);
  assert.deepEqual(initialPlan.scheduledSlotsToRelease, []);

  // Re-running after 3 immediate already released on Dec 16 -> 0 releases (never duplicates)
  const batchAfterImmediate: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    releasedSlots: [1, 2, 3],
    immediateReleasedCount: 3,
    scheduledReleasedCount: 0,
    resetCount: 0,
    createdAt: new Date(dec16Ms).toISOString(),
  };
  const repeatDec16 = planDueEvaluationReleases({ batchState: batchAfterImmediate, nowMs: dec16Ms });
  assert.equal(repeatDec16.allSlotsToRelease.length, 0);

  // After Admin Reset before 11 AM tomorrow -> immediate stays 0/3 until Admin chooses,
  // while on Dec 17 11:04 PKT scheduled slots 4..8 (5 tickets) release cleanly!
  const resetBatch: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    immediateClearedAfterReset: true,
    releasedSlots: [],
    immediateReleasedCount: 0,
    scheduledReleasedCount: 0,
    resetCount: 1,
    createdAt: new Date(dec16Ms).toISOString(),
  };
  const dec17At1104 = Date.parse('2026-12-17T11:04:10+05:00');
  const dec17Plan = planDueEvaluationReleases({ batchState: resetBatch, nowMs: dec17At1104 });
  assert.deepEqual(dec17Plan.immediateSlotsToRelease, []);
  assert.deepEqual(dec17Plan.scheduledSlotsToRelease, [4, 5, 6, 7, 8]);

  // All 50 slots already released -> strictly 0 further releases
  const fullBatch: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    releasedSlots: Array.from({ length: SOS_EVAL_TOTAL_CAP }, (_, i) => i + 1),
    immediateReleasedCount: 3,
    scheduledReleasedCount: 47,
    resetCount: 0,
    createdAt: new Date(dec16Ms).toISOString(),
  };
  const fullPlan = planDueEvaluationReleases({
    batchState: fullBatch,
    nowMs: Date.parse('2026-12-17T15:00:00+05:00'),
  });
  assert.equal(fullPlan.allSlotsToRelease.length, 0);
});

test('4. Realistic follow-up user reply fires strictly once after staff reply and never on resolved tickets', () => {
  const persona = SOS_EVAL_PERSONAS[0];
  const ticket = buildSupportTicketFromEvalPersona(persona, '2026-12-16T18:00:00.000Z');
  assert.equal(ticket.status, 'open');
  assert.equal(ticket.messages?.length, 1);
  assert.equal(ticket.evalFollowUpSent, false);

  const followUp = buildFollowUpUserMessageForTicket(ticket, '2026-12-16T18:01:00.000Z');
  assert.ok(followUp);
  assert.equal(followUp.senderRole, 'user');
  assert.equal(followUp.senderName, persona.userName);
  assert.equal(followUp.text, persona.followUpText);

  // Already sent -> strictly null (idempotent)
  const sentTicket: SupportTicket = { ...ticket, evalFollowUpSent: true };
  assert.equal(buildFollowUpUserMessageForTicket(sentTicket, '2026-12-16T18:02:00.000Z'), null);

  // Already resolved -> strictly null
  const resolvedTicket: SupportTicket = { ...ticket, status: 'resolved' };
  assert.equal(buildFollowUpUserMessageForTicket(resolvedTicket, '2026-12-16T18:02:00.000Z'), null);
});

test('5. Staff SOS Performance Leaderboard sorts highest solved count to lowest and batch summary tracks progress', () => {
  const staffList: UserAccount[] = [
    {
      id: 'STF-1',
      email: 'a@gmail.com',
      password: 'x',
      fullName: 'Saba',
      phone: '03001111111',
      easypaisaTitle: 'Saba',
      easypaisaNumber: '03001111111',
      role: 'staff',
      staffActive: true,
      status: 'active',
      walletBalance: 0,
      activeHens: 0,
      referralCode: 'STF-SAB1',
      createdAt: '2026-01-01T00:00:00Z',
      packages: [],
      staffSolvedTicketsCount: 2,
      staffSosWalletBalance: 50,
    },
    {
      id: 'STF-2',
      email: 'b@gmail.com',
      password: 'x',
      fullName: 'Faiza',
      phone: '03002222222',
      easypaisaTitle: 'Faiza',
      easypaisaNumber: '03002222222',
      role: 'staff',
      staffActive: true,
      status: 'active',
      walletBalance: 0,
      activeHens: 0,
      referralCode: 'STF-FAI2',
      createdAt: '2026-01-01T00:00:00Z',
      packages: [],
      staffSolvedTicketsCount: 15,
      staffSosWalletBalance: 375,
    },
    {
      id: 'STF-3',
      email: 'c@gmail.com',
      password: 'x',
      fullName: 'Shehzad',
      phone: '03003333333',
      easypaisaTitle: 'Shehzad',
      easypaisaNumber: '03003333333',
      role: 'staff',
      staffActive: true,
      status: 'active',
      walletBalance: 0,
      activeHens: 0,
      referralCode: 'STF-SHE3',
      createdAt: '2026-01-01T00:00:00Z',
      packages: [],
      staffSolvedTicketsCount: 9,
      staffSosWalletBalance: 225,
    },
  ];

  const evalTickets: SupportTicket[] = [
    {
      ...buildSupportTicketFromEvalPersona(SOS_EVAL_PERSONAS[0], '2026-12-16T18:00:00Z'),
      status: 'resolved',
      solvedByStaffId: 'STF-2',
      assignedStaffId: 'STF-2',
    },
    {
      ...buildSupportTicketFromEvalPersona(SOS_EVAL_PERSONAS[1], '2026-12-16T18:00:00Z'),
      status: 'resolved',
      solvedByStaffId: 'STF-2',
      assignedStaffId: 'STF-2',
    },
  ];

  const leaderboard = buildStaffSosLeaderboard(staffList, evalTickets);
  assert.equal(leaderboard.length, 3);
  assert.equal(leaderboard[0].fullName, 'Faiza');
  assert.equal(leaderboard[0].rank, 1);
  assert.equal(leaderboard[0].totalSosSolvedCount, 15);
  assert.equal(leaderboard[0].totalSosBonusEarnedPkr, 375);
  assert.equal(leaderboard[0].evalBatchSolvedCount, 2);

  assert.equal(leaderboard[1].fullName, 'Shehzad');
  assert.equal(leaderboard[1].rank, 2);
  assert.equal(leaderboard[1].totalSosSolvedCount, 9);
  assert.equal(leaderboard[1].totalSosBonusEarnedPkr, 225);

  assert.equal(leaderboard[2].fullName, 'Saba');
  assert.equal(leaderboard[2].rank, 3);
  assert.equal(leaderboard[2].totalSosSolvedCount, 2);
  assert.equal(leaderboard[2].totalSosBonusEarnedPkr, 50);

  const summary = summarizeEvalBatchProgress({
    batchState: {
      id: 'sosEvaluationBatch',
      enabled: true,
      releasedSlots: [1, 2, 3, 4, 5],
      immediateReleasedCount: 3,
      scheduledReleasedCount: 2,
      resetCount: 0,
      createdAt: '2026-12-16T18:00:00Z',
    },
    tickets: evalTickets,
    staffMembers: staffList,
    nowMs: Date.parse('2026-12-17T11:02:00+05:00'),
  });

  assert.equal(summary.immediateReleased, 3);
  assert.equal(summary.scheduledReleased, 2);
  assert.equal(summary.totalReleased, 5);
  assert.equal(summary.evalBatchSolvedCount, 2);
  assert.equal(summary.totalSolvedAllStaff, 26);
  assert.equal(summary.isScheduleWindowActiveNow, true);
});
