import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPersonalDailyScheduleMs,
  buildPersonalQuotaSupportTicket,
  buildPersonalQuotaTicketId,
  getPersonalQuotaWindowBoundsMs,
  isTicketVisibleToStaff,
  planDuePersonalStaffRelease,
} from './personalStaffQueue';
import { MIN_LIVE_DRIP_GAP_MS, MIN_SLOT_GAP_MS } from './sosEvalQueue';
import { SupportTicket } from '../types/farm';

test('Personal daily schedule stays strictly inside 11:00–23:00 PKT with deterministic spacing', () => {
  const dateStr = '2026-12-30';
  const { startMs, endMs } = getPersonalQuotaWindowBoundsMs(dateStr);
  const scheduleA = buildPersonalDailyScheduleMs('STF-100', dateStr, 50);
  const scheduleB = buildPersonalDailyScheduleMs('STF-100', dateStr, 50);
  const scheduleOther = buildPersonalDailyScheduleMs('STF-200', dateStr, 50);

  assert.equal(scheduleA.length, 50);
  assert.deepEqual(scheduleA, scheduleB);
  assert.notDeepEqual(scheduleA, scheduleOther);

  for (let i = 0; i < scheduleA.length; i += 1) {
    assert.ok(scheduleA[i] >= startMs && scheduleA[i] <= endMs);
    if (i > 0) {
      assert.ok(scheduleA[i] - scheduleA[i - 1] >= MIN_SLOT_GAP_MS);
    }
  }
});

test('Personal daily release releases at most 1 due ticket per sync & respects cooldown', () => {
  const staff = {
    id: 'STF-P1',
    role: 'staff' as const,
    staffActive: true,
    status: 'active' as const,
    dailySosQuota: 30,
  };
  const dateStr = '2026-12-30';
  const sched = buildPersonalDailyScheduleMs(staff.id, dateStr, 30);

  // Before 11:00 PKT -> nothing due
  const beforePlan = planDuePersonalStaffRelease({
    staffUser: staff,
    quotaState: null,
    nowMs: Date.parse('2026-12-30T10:55:00+05:00'),
  });
  assert.equal(beforePlan.slotToRelease, null);

  // At first slot -> releases slot 1 only
  const duePlan = planDuePersonalStaffRelease({
    staffUser: staff,
    quotaState: null,
    nowMs: sched[0] + 1000,
  });
  assert.equal(duePlan.slotToRelease, 1);

  // Immediately after release (< 3 min cooldown) -> blocks burst dump
  const cooldownPlan = planDuePersonalStaffRelease({
    staffUser: staff,
    quotaState: {
      id: 'personalSosQuota_STFP1',
      staffId: staff.id,
      date: dateStr,
      dailyQuota: 30,
      releasedSlots: [1],
      lastTicketReleasedAt: new Date(sched[1] - 30_000).toISOString(),
      createdAt: new Date(sched[0]).toISOString(),
    },
    nowMs: sched[1] + 1000,
  });
  assert.equal(cooldownPlan.slotToRelease, null);

  // After cooldown -> releases slot 2
  const afterCooldownPlan = planDuePersonalStaffRelease({
    staffUser: staff,
    quotaState: {
      id: 'personalSosQuota_STFP1',
      staffId: staff.id,
      date: dateStr,
      dailyQuota: 30,
      releasedSlots: [1],
      lastTicketReleasedAt: new Date(sched[1] - MIN_LIVE_DRIP_GAP_MS - 5000).toISOString(),
      createdAt: new Date(sched[0]).toISOString(),
    },
    nowMs: sched[1] + 1000,
  });
  assert.equal(afterCooldownPlan.slotToRelease, 2);

  // Suspended staff or quota=0 -> releases nothing
  assert.equal(
    planDuePersonalStaffRelease({
      staffUser: { ...staff, status: 'suspended', staffActive: false },
      quotaState: null,
      nowMs: sched[0] + 1000,
    }).slotToRelease,
    null
  );
  assert.equal(
    planDuePersonalStaffRelease({
      staffUser: { ...staff, dailySosQuota: 0 },
      quotaState: null,
      nowMs: sched[0] + 1000,
    }).slotToRelease,
    null
  );
});

test('Personal quota ticket IDs are deterministic & isolated from other staff queues', () => {
  const ticketId = buildPersonalQuotaTicketId('stf-ab12', '2026-12-30', 4);
  assert.equal(ticketId, 'SOS-P-STFAB12-20261230-004');

  const ticket = buildPersonalQuotaSupportTicket({
    staffUser: { id: 'STF-AB12', fullName: 'Staff One', email: 'one@gmail.com' },
    pktDateStr: '2026-12-30',
    slot: 4,
    createdAtIso: '2026-12-30T08:00:00Z',
  });
  assert.equal(ticket.personalQuotaForStaffId, 'STF-AB12');
  assert.equal(ticket.evalKind, 'personal_daily_quota');

  const globalTicket: SupportTicket = {
    id: 'SOS-GLOBAL-1',
    userId: 'U-1',
    userName: 'Farmer',
    userEmail: 'f@gmail.com',
    userPhone: '03001234567',
    subject: 'Help',
    message: 'Need help',
    status: 'open',
    createdAt: '2026-12-30T08:00:00Z',
  };

  assert.equal(isTicketVisibleToStaff(ticket, { id: 'STF-AB12', dailySosQuota: 30 }), true);
  assert.equal(isTicketVisibleToStaff(ticket, { id: 'STF-OTHER', dailySosQuota: 0 }), false);
  assert.equal(isTicketVisibleToStaff(globalTicket, { id: 'STF-OTHER', dailySosQuota: 0 }), true);
  assert.equal(isTicketVisibleToStaff(globalTicket, { id: 'STF-AB12', dailySosQuota: 30 }), false);
});
