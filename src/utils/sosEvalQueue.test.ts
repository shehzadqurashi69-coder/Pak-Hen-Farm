import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOS_EVAL_ACTIVE_DATE,
  SOS_EVAL_END_DATE,
  SOS_EVAL_BATCH_RUN_KEY,
  SOS_EVAL_SCHEDULE_MODE,
  SOS_EVAL_7DAY_SCHEDULE,
  SOS_EVAL_TOTAL_CAP,
  SOS_EVAL_PERSONAS,
  MIN_SLOT_GAP_MS,
  MIN_LIVE_DRIP_GAP_MS,
  getPktDateString,
  getDayWindowBoundsMs,
  isWithinSosEvalScheduleWindow,
  buildDaySlotTimestampsMs,
  buildFull7DaySlotTimestampsMs,
  isLegacyOrDifferentBatchState,
  planDueEvaluationReleases,
  getNextEvaluationCheckDelayMs,
  buildSupportTicketFromEvalPersona,
  buildFollowUpUserMessageForTicket,
  summarizeEvalBatchProgress,
  buildStaffSosLeaderboard,
  formatNextReleaseCountdown,
} from './sosEvalQueue';
import { SosEvaluationBatchState, SupportTicket, UserAccount } from '../types/farm';

test('1. Rolling 7-day schedule (2026-12-26 to 2027-01-01) has exact 70/50/60/70/50/60/70 = 430 unique Pakistani personas', () => {
  const expectedDays = [
    { date: '2026-12-26', start: '14:35', end: '23:00', cap: 70 },
    { date: '2026-12-27', start: '11:00', end: '23:00', cap: 50 },
    { date: '2026-12-28', start: '11:00', end: '23:00', cap: 60 },
    { date: '2026-12-29', start: '11:00', end: '23:00', cap: 70 },
    { date: '2026-12-30', start: '11:00', end: '23:00', cap: 50 },
    { date: '2026-12-31', start: '11:00', end: '23:00', cap: 60 },
    { date: '2027-01-01', start: '11:00', end: '23:00', cap: 70 },
  ];

  assert.equal(SOS_EVAL_ACTIVE_DATE, '2026-12-26');
  assert.equal(SOS_EVAL_END_DATE, '2027-01-01');
  assert.equal(SOS_EVAL_BATCH_RUN_KEY, 'batch_2026_12_26_7d');
  assert.equal(SOS_EVAL_7DAY_SCHEDULE.length, 7);

  for (let i = 0; i < 7; i++) {
    assert.equal(SOS_EVAL_7DAY_SCHEDULE[i].date, expectedDays[i].date);
    assert.equal(SOS_EVAL_7DAY_SCHEDULE[i].startTimePkt, expectedDays[i].start);
    assert.equal(SOS_EVAL_7DAY_SCHEDULE[i].endTimePkt, expectedDays[i].end);
    assert.equal(SOS_EVAL_7DAY_SCHEDULE[i].cap, expectedDays[i].cap);
  }

  assert.equal(SOS_EVAL_TOTAL_CAP, 430);
  assert.equal(SOS_EVAL_PERSONAS.length, 430);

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

  assert.equal(names.size, 430);
  assert.equal(emails.size, 430);
  assert.equal(phones.size, 430);
  assert.equal(ticketIds.size, 430);
  assert.equal(userIds.size, 430);
  assert.equal(subjects.size, 430);
  assert.equal(messages.size, 430);
});

test('2. Every day fits its staggered quota strictly inside PKT windows with >= 3 min gaps', () => {
  for (const dayCfg of SOS_EVAL_7DAY_SCHEDULE) {
    const tsMap = buildDaySlotTimestampsMs(dayCfg);
    assert.equal(tsMap.size, dayCfg.cap);
    const { startMs, endMs } = getDayWindowBoundsMs(dayCfg);

    const times: number[] = [];
    for (let s = dayCfg.startSlot; s <= dayCfg.endSlot; s++) {
      const t = tsMap.get(s)!;
      assert.ok(Number.isFinite(t));
      assert.ok(t >= startMs && t < endMs, `Slot ${s} outside ${dayCfg.date} ${dayCfg.startTimePkt}-${dayCfg.endTimePkt} PKT`);
      times.push(t);
    }

    for (let i = 1; i < times.length; i++) {
      assert.ok(times[i] - times[i - 1] >= MIN_SLOT_GAP_MS, `Gap too small on ${dayCfg.date}`);
    }
  }

  const full = buildFull7DaySlotTimestampsMs();
  assert.equal(full.size, 430);

  // Day 1 starts at 14:35 PKT for immediate staggered release; Days 2–7 start at 11:00 PKT
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-25T18:00:00+05:00')), false);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-26T14:34:59+05:00')), false);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-26T14:35:00+05:00')), true);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-26T22:59:59+05:00')), true);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-27T10:59:59+05:00')), false);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2026-12-27T11:00:00+05:00')), true);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2027-01-01T22:59:00+05:00')), true);
  assert.equal(isWithinSosEvalScheduleWindow(Date.parse('2027-01-02T15:00:00+05:00')), false);
  assert.equal(getPktDateString(Date.parse('2026-12-26T01:37:22-08:00')), '2026-12-26');
});

test('3. Hard-overrides old Dec 18-24 & Dec 26 single-day batches cleanly and releases immediately on Day 1', () => {
  const launchNow = Date.parse('2026-12-26T14:37:22+05:00');
  const legacyBatch: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    scheduleMode: '7day_staggered',
    releasedSlots: [1, 2, 3, 4],
    scheduledReleasedCount: 4,
    resetCount: 1,
    createdAt: '2026-12-18T06:00:00Z',
  };
  const prevSingleDayBatch: SosEvaluationBatchState = {
    id: 'sosEvaluationBatch',
    enabled: true,
    scheduleMode: 'single_day_2026_12_26',
    batchRunKey: 'sos-daily-2026-12-26-78',
    releasedSlots: [1, 2],
    scheduledReleasedCount: 2,
    resetCount: 0,
    createdAt: '2026-12-26T08:00:00Z',
  };
  assert.equal(isLegacyOrDifferentBatchState(legacyBatch), true);
  assert.equal(isLegacyOrDifferentBatchState(prevSingleDayBatch), true);

  // Immediately releases slot 1 at 14:37 PKT on Day 1!
  const overridePlan = planDueEvaluationReleases({ batchState: legacyBatch, nowMs: launchNow });
  assert.equal(overridePlan.shouldInitOrUpgradeBatchDoc, true);
  assert.equal(overridePlan.slotToRelease, 1);

  const activeBatch: SosEvaluationBatchState = {
    id: SOS_EVAL_BATCH_RUN_KEY,
    enabled: true,
    scheduleMode: SOS_EVAL_SCHEDULE_MODE,
    batchRunKey: SOS_EVAL_BATCH_RUN_KEY,
    activeDate: SOS_EVAL_ACTIVE_DATE,
    totalCap: SOS_EVAL_TOTAL_CAP,
    scheduleActivatedAt: new Date(launchNow).toISOString(),
    releasedSlots: [1],
    releasedByDay: { '2026-12-26': 1 },
    lastTicketReleasedAt: new Date(launchNow).toISOString(),
    lastTicketReleasedDate: '2026-12-26',
    scheduledReleasedCount: 1,
    resetCount: 1,
    createdAt: new Date(launchNow).toISOString(),
  };
  assert.equal(isLegacyOrDifferentBatchState(activeBatch), false);

  // Cooldown blocks rapid duplicate dump
  assert.equal(planDueEvaluationReleases({ batchState: activeBatch, nowMs: launchNow + 60 * 1000 }).slotToRelease, null);

  // Day 2 releases slot 71 at 11:15 PKT (never touches Day 1 or Day 3)
  const day2Morning = Date.parse('2026-12-27T11:15:00+05:00');
  const day2Plan = planDueEvaluationReleases({ batchState: activeBatch, nowMs: day2Morning });
  assert.equal(day2Plan.slotToRelease, 71);

  // Day 1 fully released -> waits for Day 2
  const day1Done: SosEvaluationBatchState = {
    ...activeBatch,
    releasedSlots: Array.from({ length: 70 }, (_, i) => i + 1),
    releasedByDay: { '2026-12-26': 70 },
    scheduledReleasedCount: 70,
  };
  const endDay1Plan = planDueEvaluationReleases({
    batchState: day1Done,
    nowMs: Date.parse('2026-12-26T22:00:00+05:00'),
  });
  assert.equal(endDay1Plan.slotToRelease, null);
  assert.ok(endDay1Plan.nextScheduledAtMs && endDay1Plan.nextScheduledAtMs >= Date.parse('2026-12-27T11:00:00+05:00'));

  // After cooldown on Day 1 -> next slot when due
  const day1Later = planDueEvaluationReleases({
    batchState: activeBatch,
    nowMs: Date.parse('2026-12-26T16:00:00+05:00'),
  });
  assert.equal(day1Later.slotToRelease, 2);

  // Delay check works cleanly
  const delay = getNextEvaluationCheckDelayMs(activeBatch, launchNow + 30 * 1000);
  assert.ok(delay !== null && delay >= 5000 && delay <= 5 * 60 * 1000);
});

test('4. Realistic follow-up user reply fires strictly once after staff reply and never on resolved tickets', () => {
  const persona = SOS_EVAL_PERSONAS[0];
  const ticket = buildSupportTicketFromEvalPersona(persona, '2026-12-26T09:37:00.000Z');
  assert.equal(ticket.status, 'open');
  assert.equal(ticket.evalDayKey, '2026-12-26');
  assert.equal(ticket.evalDayIndex, 1);
  assert.equal(ticket.evalKind, 'rolling_7day_2026_12_26');
  assert.equal(ticket.messages?.length, 1);
  assert.equal(ticket.evalFollowUpSent, false);

  const followUp = buildFollowUpUserMessageForTicket(ticket, '2026-12-26T09:38:00.000Z');
  assert.ok(followUp);
  assert.equal(followUp.senderRole, 'user');
  assert.equal(followUp.senderName, persona.userName);
  assert.equal(followUp.text, persona.followUpText);

  assert.equal(buildFollowUpUserMessageForTicket({ ...ticket, evalFollowUpSent: true }, '2026-12-26T09:39:00.000Z'), null);
  assert.equal(buildFollowUpUserMessageForTicket({ ...ticket, status: 'resolved' }, '2026-12-26T09:39:00.000Z'), null);
});

test('5. Summary shows ACTIVE on 2026-12-26 (never 0/0 or WAIT), tracks 430 total, and leaderboard keeps Rs. 50 reward', () => {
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
      staffSosWalletBalance: 100,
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
      staffSosWalletBalance: 750,
    },
  ];

  const evalTickets: SupportTicket[] = [
    {
      ...buildSupportTicketFromEvalPersona(SOS_EVAL_PERSONAS[0], '2026-12-26T09:40:00Z'),
      status: 'resolved',
      solvedByStaffId: 'STF-2',
      assignedStaffId: 'STF-2',
    },
    {
      ...buildSupportTicketFromEvalPersona(SOS_EVAL_PERSONAS[70], '2026-12-27T06:20:00Z'), // Slot 71 = Day 2
      status: 'resolved',
      solvedByStaffId: 'STF-2',
      assignedStaffId: 'STF-2',
    },
  ];

  const leaderboard = buildStaffSosLeaderboard(staffList, evalTickets);
  assert.equal(leaderboard[0].fullName, 'Faiza');
  assert.equal(leaderboard[0].totalSosBonusEarnedPkr, 750);
  assert.equal(leaderboard[0].evalBatchSolvedCount, 2);

  const summary = summarizeEvalBatchProgress({
    batchState: {
      id: SOS_EVAL_BATCH_RUN_KEY,
      enabled: true,
      scheduleMode: SOS_EVAL_SCHEDULE_MODE,
      batchRunKey: SOS_EVAL_BATCH_RUN_KEY,
      activeDate: SOS_EVAL_ACTIVE_DATE,
      totalCap: SOS_EVAL_TOTAL_CAP,
      releasedSlots: [1, 2, 71],
      scheduledReleasedCount: 3,
      resetCount: 0,
      createdAt: '2026-12-26T08:00:00Z',
    },
    tickets: evalTickets,
    staffMembers: staffList,
    nowMs: Date.parse('2026-12-26T14:37:22+05:00'),
  });

  assert.equal(summary.days.length, 7);
  assert.deepEqual(
    summary.days.map((d) => d.cap),
    [70, 50, 60, 70, 50, 60, 70]
  );
  assert.equal(summary.activeDay?.date, '2026-12-26');
  assert.equal(summary.activeDay?.cap, 70);
  assert.equal(summary.activeDay?.releasedCount, 2);
  assert.equal(summary.activeDay?.status, 'active_window');
  assert.equal(summary.days[0].status, 'active_window');
  assert.equal(summary.days[1].status, 'future');
  assert.equal(summary.days[1].releasedCount, 1);
  assert.equal(summary.totalReleased, 3);
  assert.equal(summary.totalCap, 430);
  assert.equal(summary.evalBatchSolvedCount, 2);
  assert.equal(summary.isScheduleWindowActiveNow, true);
  assert.equal(summary.windowStatusKind, 'active_window');

  const nowTest = Date.parse('2026-12-26T14:40:00+05:00');
  assert.equal(formatNextReleaseCountdown(nowTest + 225 * 1000, nowTest), '03:45');
  assert.equal(formatNextReleaseCountdown(nowTest - 1000, nowTest), 'Due now');
  assert.equal(formatNextReleaseCountdown(nowTest + 4320 * 1000, nowTest), '1h 12m');
});
