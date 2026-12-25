import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOS_EVAL_7DAY_SCHEDULE,
  SOS_EVAL_TOTAL_CAP,
  SOS_EVAL_PERSONAS,
  MIN_SLOT_GAP_MS,
  MIN_LIVE_DRIP_GAP_MS,
  getPktDateString,
  isWithinSosEvalScheduleWindow,
  buildDaySlotTimestampsMs,
  planDueEvaluationReleases,
  getNextEvaluationCheckDelayMs,
  buildSupportTicketFromEvalPersona,
  buildFollowUpUserMessageForTicket,
  summarizeEvalBatchProgress,
  buildStaffSosLeaderboard,
} from './sosEvalQueue';
import { SosEvaluationBatchState, SupportTicket, UserAccount } from '../types/farm';

test('1. Strict 7-day daily caps (40/50/32/44/36/48/35 = 285) with 100% unique Pakistani personas and zero bot/test/auto labels', () => {
  const expectedDays = [
    { date: '2026-12-18', cap: 40 },
    { date: '2026-12-19', cap: 50 },
    { date: '2026-12-20', cap: 32 },
    { date: '2026-12-21', cap: 44 },
    { date: '2026-12-22', cap: 36 },
    { date: '2026-12-23', cap: 48 },
    { date: '2026-12-24', cap: 35 },
  ];

  assert.equal(SOS_EVAL_7DAY_SCHEDULE.length, 7);
  for (let i = 0; i < 7; i++) {
    assert.equal(SOS_EVAL_7DAY_SCHEDULE[i].date, expectedDays[i].date);
    assert.equal(SOS_EVAL_7DAY_SCHEDULE[i].cap, expectedDays[i].cap);
    assert.ok(SOS_EVAL_7DAY_SCHEDULE[i].cap >= 30 && SOS_EVAL_7DAY_SCHEDULE[i].cap <= 50);
  }

  assert.equal(SOS_EVAL_TOTAL_CAP, 285);
  assert.equal(SOS_EVAL_PERSONAS.length, 285);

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

    const staffVisibleText = `${p.ticketId} ${p.userId} ${p.userName} ${p.userEmail} ${p.subject} ${p.message} ${p.followUpText}`.toLowerCase();
    assert.equal(
      /\b(auto|bot|test|eval|simulated)\b/.test(staffVisibleText),
      false,
      `Forbidden label in slot ${p.slot}: ${staffVisibleText}`
    );

    names.add(p.userName.toLowerCase());
    emails.add(p.userEmail.toLowerCase());
    phones.add(p.userPhone);
    ticketIds.add(p.ticketId);
    userIds.add(p.userId);
    subjects.add(p.subject.toLowerCase());
    messages.add(p.message.toLowerCase());
  }

  assert.equal(names.size, 285);
  assert.equal(emails.size, 285);
  assert.equal(phones.size, 285);
  assert.equal(ticketIds.size, 285);
  assert.equal(userIds.size, 285);
  assert.equal(subjects.size, 285);
  assert.equal(messages.size, 285);
});

test('2. Anti-pattern natural pacing (12:00 PM - 11:00 PM PKT) spreads every day cleanly with randomized gaps & quiet pauses', () => {
  for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
    const tsMap = buildDaySlotTimestampsMs(dayCfg);
    assert.equal(tsMap.size, dayCfg.cap);

    const startMs = Date.parse(`${dayCfg.date}T12:00:00+05:00`);
    const endMs = Date.parse(`${dayCfg.date}T23:00:00+05:00`);

    const times: number[] = [];
    for (let s = dayCfg.startSlot; s <= dayCfg.endSlot; s++) {
      const t = tsMap.get(s)!;
      assert.ok(Number.isFinite(t));
      assert.ok(t >= startMs && t <= endMs, `Slot ${s} outside 12 PM - 11 PM PKT`);
      times.push(t);
    }

    const gaps: number[] = [];
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1];
      assert.ok(gap >= MIN_SLOT_GAP_MS, `Gap too small on ${dayCfg.date}: ${gap}ms`);
      gaps.push(gap);
    }

    const minGap = Math.min(...gaps);
    const maxGap = Math.max(...gaps);
    // Proves non-uniform randomized spacing + at least one quiet pause (>= 22 mins)
    assert.ok(maxGap - minGap >= 10 * 60 * 1000, `Gaps look too uniform on ${dayCfg.date}`);
    assert.ok(maxGap >= 22 * 60 * 1000, `Missing natural quiet pause on ${dayCfg.date}: max=${maxGap}`);
  }

  // PKT active window check
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-18T11:10:00+05:00')), false);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-18T12:05:00+05:00')), true);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-18T23:00:01+05:00')), false);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-24T22:55:00+05:00')), true);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-25T14:00:00+05:00')), false);
  assert.equal(getPktDateString(Date.parse('2026-12-17T22:09:12-08:00')), '2026-12-18');
});

test('3. Anti-bulk-dump planner activates cleanly, releases at most 1 ticket/sync with cooldown, never dumps past or future days', () => {
  // Activation at 11:10 AM PKT on Day 1 -> initializes 7-day doc immediately, 0 tickets released before 12 PM PKT
  const dec18Morning = Date.parse('2026-12-18T11:10:00+05:00');
  const initPlan = planDueEvaluationReleases({ batchState: null, nowMs: dec18Morning });
  assert.equal(initPlan.shouldInitOrUpgradeBatchDoc, true);
  assert.equal(initPlan.slotToRelease, null);
  assert.deepEqual(initPlan.allSlotsToRelease, []);
  assert.ok(initPlan.nextScheduledAtMs && initPlan.nextScheduledAtMs >= Date.parse('2026-12-18T12:00:00+05:00'));

  // Upgrading legacy Dec 17 batch state triggers seamless migration without dumping
  const legacyBatch: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    releasedSlots: [1, 2, 3],
    scheduledReleasedCount: 0,
    resetCount: 1,
    createdAt: '2026-12-17T10:00:00Z',
  };
  const upgradePlan = planDueEvaluationReleases({ batchState: legacyBatch, nowMs: dec18Morning });
  assert.equal(upgradePlan.shouldInitOrUpgradeBatchDoc, true);
  assert.equal(upgradePlan.slotToRelease, null);

  // Mid-day at 4:00 PM PKT on Day 1 -> multiple slots might be past due, MUST release strictly ONLY 1 ticket!
  const dec18MidDay = Date.parse('2026-12-18T16:00:00+05:00');
  const activeBatch: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    scheduleMode: '7day_staggered',
    scheduleActivatedAt: new Date(dec18Morning).toISOString(),
    releasedSlots: [],
    releasedByDay: {},
    scheduledReleasedCount: 0,
    resetCount: 0,
    createdAt: new Date(dec18Morning).toISOString(),
  };
  const midDayPlan = planDueEvaluationReleases({ batchState: activeBatch, nowMs: dec18MidDay });
  assert.equal(midDayPlan.shouldInitOrUpgradeBatchDoc, false);
  assert.equal(midDayPlan.allSlotsToRelease.length, 1);
  assert.equal(midDayPlan.slotToRelease, 1);
  assert.ok(midDayPlan.dueSlotsAvailableCount > 1);

  // Calling again 60 seconds later -> blocked by MIN_LIVE_DRIP_GAP_MS (no dump!)
  const afterFirstBatch: SosEvaluationBatchState = {
    ...activeBatch,
    releasedSlots: [1],
    releasedByDay: { '2026-12-18': 1 },
    lastTicketReleasedAt: new Date(dec18MidDay).toISOString(),
    lastTicketReleasedDate: '2026-12-18',
    scheduledReleasedCount: 1,
  };
  const tooSoonPlan = planDueEvaluationReleases({
    batchState: afterFirstBatch,
    nowMs: dec18MidDay + 60 * 1000,
  });
  assert.equal(tooSoonPlan.slotToRelease, null);

  // After cooldown (>= 4 mins) -> releases strictly slot 2 (1 ticket)
  const afterCooldownPlan = planDueEvaluationReleases({
    batchState: afterFirstBatch,
    nowMs: dec18MidDay + MIN_LIVE_DRIP_GAP_MS + 1000,
  });
  assert.equal(afterCooldownPlan.slotToRelease, 2);

  // Enforces strict daily cap: if all 40 slots for Day 1 are released, Day 1 stops at 40 (never spills into Day 2 slots 41+)
  const day1FullBatch: SosEvaluationBatchState = {
    ...activeBatch,
    releasedSlots: Array.from({ length: 40 }, (_, i) => i + 1),
    releasedByDay: { '2026-12-18': 40 },
    scheduledReleasedCount: 40,
  };
  const day1Capped = planDueEvaluationReleases({
    batchState: day1FullBatch,
    nowMs: Date.parse('2026-12-18T22:50:00+05:00'),
  });
  assert.equal(day1Capped.slotToRelease, null);

  // On Day 2 (2026-12-19 12:15 PM PKT), even if Day 1 only had 15 released, Day 2 starts cleanly at slot 41 (never backfills Day 1)
  const day1PartialBatch: SosEvaluationBatchState = {
    ...activeBatch,
    releasedSlots: Array.from({ length: 15 }, (_, i) => i + 1),
    releasedByDay: { '2026-12-18': 15 },
    scheduledReleasedCount: 15,
    lastTicketReleasedAt: '2026-12-18T17:00:00.000Z',
    lastTicketReleasedDate: '2026-12-18',
  };
  const day2StartPlan = planDueEvaluationReleases({
    batchState: day1PartialBatch,
    nowMs: Date.parse('2026-12-19T12:15:00+05:00'),
  });
  assert.equal(day2StartPlan.slotToRelease, 41);

  // Next check delay is bounded and non-null before/during active window
  const delayBefore = getNextEvaluationCheckDelayMs(activeBatch, dec18Morning);
  assert.ok(delayBefore !== null && delayBefore >= 5000 && delayBefore <= 5 * 60 * 1000);
});

test('4. Realistic follow-up user reply fires strictly once after staff reply and never on resolved tickets', () => {
  const persona = SOS_EVAL_PERSONAS[0];
  const ticket = buildSupportTicketFromEvalPersona(persona, '2026-12-18T07:05:00.000Z');
  assert.equal(ticket.status, 'open');
  assert.equal(ticket.evalDayKey, '2026-12-18');
  assert.equal(ticket.evalDayIndex, 1);
  assert.equal(ticket.messages?.length, 1);
  assert.equal(ticket.evalFollowUpSent, false);

  const followUp = buildFollowUpUserMessageForTicket(ticket, '2026-12-18T07:06:00.000Z');
  assert.ok(followUp);
  assert.equal(followUp.senderRole, 'user');
  assert.equal(followUp.senderName, persona.userName);
  assert.equal(followUp.text, persona.followUpText);

  assert.equal(buildFollowUpUserMessageForTicket({ ...ticket, evalFollowUpSent: true }, '2026-12-18T07:07:00.000Z'), null);
  assert.equal(buildFollowUpUserMessageForTicket({ ...ticket, status: 'resolved' }, '2026-12-18T07:07:00.000Z'), null);
});

test('5. Admin Leaderboard sorts highest solved count to lowest and per-day summary reports exact X / cap for all 7 days', () => {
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
      ...buildSupportTicketFromEvalPersona(SOS_EVAL_PERSONAS[0], '2026-12-18T07:10:00Z'),
      status: 'resolved',
      solvedByStaffId: 'STF-2',
      assignedStaffId: 'STF-2',
    },
    {
      ...buildSupportTicketFromEvalPersona(SOS_EVAL_PERSONAS[40], '2026-12-19T07:15:00Z'), // Slot 41 = Day 2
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
  assert.equal(leaderboard[0].totalSosBonusEarnedPkr, 750);
  assert.equal(leaderboard[0].evalBatchSolvedCount, 2);
  assert.equal(leaderboard[1].rank, 2);
  assert.equal(leaderboard[2].rank, 3);

  const summary = summarizeEvalBatchProgress({
    batchState: {
      id: 'sosEvaluationBatch',
      enabled: true,
      scheduleMode: '7day_staggered',
      releasedSlots: [1, 2, 3, 41],
      scheduledReleasedCount: 4,
      resetCount: 0,
      createdAt: '2026-12-18T06:00:00Z',
    },
    tickets: evalTickets,
    staffMembers: staffList,
    nowMs: Date.parse('2026-12-19T14:00:00+05:00'),
  });

  assert.equal(summary.days.length, 7);
  assert.equal(summary.days[0].cap, 40);
  assert.equal(summary.days[0].releasedCount, 3);
  assert.equal(summary.days[0].solvedCount, 1);
  assert.equal(summary.days[1].cap, 50);
  assert.equal(summary.days[1].releasedCount, 1);
  assert.equal(summary.days[1].solvedCount, 1);
  assert.equal(summary.totalReleased, 4);
  assert.equal(summary.totalCap, 285);
  assert.equal(summary.evalBatchSolvedCount, 2);
  assert.equal(summary.totalSolvedAllStaff, 26);
  assert.equal(summary.isScheduleWindowActiveNow, true);
  assert.equal(summary.windowStatusKind, 'active_window');
});
