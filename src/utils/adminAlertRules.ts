import {
  AdminNotification,
  CapitalExitRequest,
  UserAccount,
  WithdrawalRequest,
} from '../types/farm';
import {
  calculateCapitalExitNoticeSchedule,
  getUserAssignedShedIds,
} from './mudarabahRules';

export type CapitalExitStatusFilter = 'all' | 'active' | 'matured' | 'settled' | 'cancelled';

export interface CapitalExitSummaryMetrics {
  totalCount: number;
  activeNoticeCount: number;
  activeNoticeTotalPkr: number;
  maturedReadyCount: number;
  maturedReadyTotalPkr: number;
  openCount: number; // activeNotice + maturedReady
  openTotalPkr: number;
  settledCount: number;
  settledTotalPkr: number;
  cancelledCount: number;
}

/**
 * Builds a persistent AdminNotification payload whenever a user submits a 2-Month Capital Exit Notice.
 */
export function buildAdminAlertFromCapitalExitSubmission(
  req: CapitalExitRequest,
  user?: Partial<UserAccount> | null,
  now: Date = new Date()
): AdminNotification {
  const userName = req.userName || user?.fullName || req.userEmail || 'Investor';
  const userEmail = req.userEmail || user?.email || '';
  const userPhone = req.userPhone || user?.phone || req.payoutAccountNumber || '';
  const shedIds =
    req.userShedIds && req.userShedIds.length > 0
      ? req.userShedIds
      : user
      ? getUserAssignedShedIds({ activeHens: user.activeHens ?? 0, packages: user.packages ?? [] }, now)
      : [];
  const activeHens =
    typeof req.userActiveHens === 'number'
      ? req.userActiveHens
      : Math.max(0, Number(user?.activeHens) || 0);
  const maturityDateStr = (req.noticeEndsAt || '').slice(0, 10);
  const amount = Math.round(Number(req.requestedCapitalPkr) || 0);

  return {
    id: `ADMALERT-CEXIT-${req.id}`,
    type: 'capital_exit_submitted',
    referenceId: req.id,
    userId: req.userId,
    userName,
    userEmail,
    userPhone,
    amountPkr: amount,
    payoutGateway: req.payoutGateway,
    payoutAccountNumber: req.payoutAccountNumber,
    payoutAccountTitle: req.payoutAccountTitle,
    noticeEndsAt: req.noticeEndsAt,
    shedIds,
    activeHens,
    titleEn: `New Capital Exit Notice: Rs. ${amount.toLocaleString()} (${req.id})`,
    titleUr: `نیا 2 ماہ سرمایہ واپسی نوٹس: Rs. ${amount.toLocaleString()} (${req.id})`,
    messageEn: `${userName} (${userPhone || userEmail || req.userId}) submitted a 2-Month Capital Exit Notice for Rs. ${amount.toLocaleString()}. Maturity: ${maturityDateStr}.`,
    messageUr: `${userName} (${userPhone || userEmail || req.userId}) نے Rs. ${amount.toLocaleString()} کا 2 ماہ سرمایہ واپسی نوٹس جمع کروایا۔ میچورٹی تاریخ: ${maturityDateStr}۔`,
    createdAt: req.requestedAt || now.toISOString(),
    read: false,
  };
}

/**
 * Builds a persistent AdminNotification payload whenever a 2-Month Capital Exit Notice is cancelled.
 */
export function buildAdminAlertFromCapitalExitCancellation(
  req: CapitalExitRequest,
  actorUser: Pick<UserAccount, 'id' | 'fullName' | 'email' | 'role' | 'phone'>,
  reason?: string,
  cancelledAtIso: string = new Date().toISOString()
): AdminNotification {
  const amount = Math.round(Number(req.requestedCapitalPkr) || 0);
  const userName = req.userName || actorUser.fullName || req.userEmail || 'Investor';
  const userPhone = req.userPhone || actorUser.phone || req.payoutAccountNumber || '';
  const actorLabelEn = actorUser.role === 'admin' ? 'Admin' : 'Investor';
  const actorLabelUr = actorUser.role === 'admin' ? 'ایڈمن' : 'سرمایہ کار';
  const cleanReason = reason?.trim() ? ` Reason: ${reason.trim()}` : '';

  return {
    id: `ADMALERT-CEXIT-CANCEL-${req.id}`,
    type: 'capital_exit_cancelled',
    referenceId: req.id,
    userId: req.userId,
    userName,
    userEmail: req.userEmail || actorUser.email || '',
    userPhone,
    amountPkr: amount,
    payoutGateway: req.payoutGateway,
    payoutAccountNumber: req.payoutAccountNumber,
    payoutAccountTitle: req.payoutAccountTitle,
    noticeEndsAt: req.noticeEndsAt,
    shedIds: req.userShedIds,
    activeHens: req.userActiveHens,
    titleEn: `Capital Exit Cancelled: Rs. ${amount.toLocaleString()} (${req.id})`,
    titleUr: `سرمایہ واپسی نوٹس منسوخ: Rs. ${amount.toLocaleString()} (${req.id})`,
    messageEn: `${actorLabelEn} cancelled Capital Exit Notice ${req.id} for ${userName} (Rs. ${amount.toLocaleString()}).${cleanReason}`,
    messageUr: `${actorLabelUr} نے ${userName} کا سرمایہ واپسی نوٹس ${req.id} (Rs. ${amount.toLocaleString()}) منسوخ کر دیا۔`,
    createdAt: cancelledAtIso,
    read: false,
  };
}

/**
 * Builds a persistent AdminNotification payload whenever a user submits a Profit Withdrawal Request.
 */
export function buildAdminAlertFromWithdrawalSubmission(
  withdrawal: WithdrawalRequest,
  user?: Partial<UserAccount> | null,
  now: Date = new Date()
): AdminNotification {
  const amount = Math.round(Number(withdrawal.amount) || 0);
  const userName = withdrawal.userName || user?.fullName || withdrawal.userEmail || 'Investor';
  const userEmail = withdrawal.userEmail || user?.email || '';
  const userPhone = user?.phone || withdrawal.easypaisaNumber || '';
  const shedIds = user
    ? getUserAssignedShedIds({ activeHens: user.activeHens ?? 0, packages: user.packages ?? [] }, now)
    : [];

  const isStaff = withdrawal.walletType === 'staff_combined';
  const gateway = withdrawal.payoutMethod || user?.paymentGateway || 'Easypaisa';

  return {
    id: `ADMALERT-WDR-${withdrawal.id}`,
    type: 'withdrawal_submitted',
    referenceId: withdrawal.id,
    userId: withdrawal.userId,
    userName,
    userEmail,
    userPhone,
    amountPkr: amount,
    payoutGateway: gateway,
    payoutAccountNumber: withdrawal.easypaisaNumber,
    payoutAccountTitle: withdrawal.easypaisaTitle,
    shedIds,
    activeHens: Math.max(0, Number(user?.activeHens) || 0),
    titleEn: isStaff
      ? `New Staff Withdrawal Request: Rs. ${amount.toLocaleString()} (${withdrawal.id})`
      : `New Withdrawal Request: Rs. ${amount.toLocaleString()} (${withdrawal.id})`,
    titleUr: isStaff
      ? `نئی اسٹاف نکلوائی کی درخواست: Rs. ${amount.toLocaleString()} (${withdrawal.id})`
      : `نئی نکلوائی کی درخواست: Rs. ${amount.toLocaleString()} (${withdrawal.id})`,
    messageEn: isStaff
      ? `Staff Member ${userName} (${userPhone || userEmail || withdrawal.userId}) requested a combined Invite + SOS wallet withdrawal of Rs. ${amount.toLocaleString()} via ${gateway} to ${withdrawal.easypaisaTitle} (${withdrawal.easypaisaNumber}).`
      : `${userName} (${userPhone || userEmail || withdrawal.userId}) requested a profit withdrawal of Rs. ${amount.toLocaleString()} to ${withdrawal.easypaisaTitle} (${withdrawal.easypaisaNumber}).`,
    messageUr: isStaff
      ? `اسٹاف ممبر ${userName} (${userPhone || userEmail || withdrawal.userId}) نے ${gateway} (${withdrawal.easypaisaTitle} • ${withdrawal.easypaisaNumber}) پر مجموعی انوائٹ + SOS والٹس سے Rs. ${amount.toLocaleString()} نکلوانے کی درخواست جمع کروائی۔`
      : `${userName} (${userPhone || userEmail || withdrawal.userId}) نے ${withdrawal.easypaisaTitle} (${withdrawal.easypaisaNumber}) پر Rs. ${amount.toLocaleString()} نکلوانے کی درخواست جمع کروائی۔`,
    createdAt: withdrawal.requestedAt || now.toISOString(),
    read: false,
  };
}

/**
 * Merges persistent `adminAlerts` records with any pre-existing active/open Capital Exit Notices
 * (or pending withdrawals) that were created before real-time admin alerts were enabled.
 * Guarantees zero duplicates per (type + referenceId) and preserves read state on persisted alerts.
 */
export function mergeAndHydrateAdminNotifications(
  persistedAlerts: AdminNotification[],
  capitalExits: CapitalExitRequest[] = [],
  withdrawals: WithdrawalRequest[] = [],
  usersById: Map<string, UserAccount> = new Map(),
  dismissedSyntheticIds: Set<string> = new Set(),
  now: Date = new Date()
): AdminNotification[] {
  const byKey = new Map<string, AdminNotification>();

  for (const alert of persistedAlerts || []) {
    if (!alert || !alert.id) continue;
    const key = `${alert.type}:${alert.referenceId}`;
    byKey.set(key, alert);
  }

  // Ensure ALL past/existing open Capital Exit Notices appear in the Admin Alerts queue
  for (const exitReq of capitalExits || []) {
    if (!exitReq || !exitReq.id) continue;
    const isOpen = exitReq.status === 'notice_active' || exitReq.status === 'ready_for_settlement';
    if (!isOpen) continue;

    const key = `capital_exit_submitted:${exitReq.id}`;
    if (!byKey.has(key)) {
      const userObj = usersById.get(exitReq.userId) || null;
      const synthetic = buildAdminAlertFromCapitalExitSubmission(exitReq, userObj, now);
      synthetic.syntheticBackfill = true;
      if (dismissedSyntheticIds.has(synthetic.id)) {
        synthetic.read = true;
      }
      byKey.set(key, synthetic);
    }
  }

  // Also ensure any pre-existing pending withdrawal requests without a persisted alert are surfaced
  for (const w of withdrawals || []) {
    if (!w || !w.id || w.status !== 'pending') continue;
    const key = `withdrawal_submitted:${w.id}`;
    if (!byKey.has(key)) {
      const userObj = usersById.get(w.userId) || null;
      const synthetic = buildAdminAlertFromWithdrawalSubmission(w, userObj, now);
      synthetic.syntheticBackfill = true;
      if (dismissedSyntheticIds.has(synthetic.id)) {
        synthetic.read = true;
      }
      byKey.set(key, synthetic);
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

/**
 * Classifies a Capital Exit Notice into its effective display status bucket.
 */
export function resolveCapitalExitBucket(
  req: CapitalExitRequest,
  now: Date = new Date()
): 'active' | 'matured' | 'settled' | 'cancelled' {
  if (req.status === 'settled') return 'settled';
  if (req.status === 'cancelled') return 'cancelled';
  const schedule = calculateCapitalExitNoticeSchedule(
    req.requestedAt,
    now,
    req.noticeMonths || 2
  );
  if (req.status === 'ready_for_settlement' || schedule.isMaturedForSettlement) {
    return 'matured';
  }
  return 'active';
}

/**
 * Computes summary counts & totals across all Capital Exit Notices.
 */
export function summarizeCapitalExitNotices(
  notices: CapitalExitRequest[],
  now: Date = new Date()
): CapitalExitSummaryMetrics {
  let activeNoticeCount = 0;
  let activeNoticeTotalPkr = 0;
  let maturedReadyCount = 0;
  let maturedReadyTotalPkr = 0;
  let settledCount = 0;
  let settledTotalPkr = 0;
  let cancelledCount = 0;

  for (const req of notices || []) {
    if (!req) continue;
    const bucket = resolveCapitalExitBucket(req, now);
    const reqAmt = Math.max(0, Number(req.requestedCapitalPkr) || 0);
    if (bucket === 'active') {
      activeNoticeCount += 1;
      activeNoticeTotalPkr += reqAmt;
    } else if (bucket === 'matured') {
      maturedReadyCount += 1;
      maturedReadyTotalPkr += reqAmt;
    } else if (bucket === 'settled') {
      settledCount += 1;
      settledTotalPkr += Math.max(0, Number(req.finalSettlementPkr ?? reqAmt) || 0);
    } else {
      cancelledCount += 1;
    }
  }

  return {
    totalCount: (notices || []).length,
    activeNoticeCount,
    activeNoticeTotalPkr,
    maturedReadyCount,
    maturedReadyTotalPkr,
    openCount: activeNoticeCount + maturedReadyCount,
    openTotalPkr: activeNoticeTotalPkr + maturedReadyTotalPkr,
    settledCount,
    settledTotalPkr,
    cancelledCount,
  };
}

/**
 * Filters Capital Exit Notices by status bucket & search query (Notice ID, name, email, userId, phone, account).
 */
export function filterCapitalExitNotices(
  notices: CapitalExitRequest[],
  statusFilter: CapitalExitStatusFilter,
  searchQuery: string = '',
  usersById: Map<string, UserAccount> = new Map(),
  now: Date = new Date()
): CapitalExitRequest[] {
  const q = searchQuery.trim().toLowerCase();
  return (notices || [])
    .filter((req) => {
      if (!req) return false;
      const bucket = resolveCapitalExitBucket(req, now);
      if (statusFilter === 'active' && bucket !== 'active' && bucket !== 'matured') return false;
      if (statusFilter === 'matured' && bucket !== 'matured') return false;
      if (statusFilter === 'settled' && bucket !== 'settled') return false;
      if (statusFilter === 'cancelled' && bucket !== 'cancelled') return false;

      if (!q) return true;
      const user = usersById.get(req.userId);
      const haystack = [
        req.id,
        req.userId,
        req.userName,
        req.userEmail,
        req.userPhone,
        user?.phone,
        req.payoutAccountNumber,
        req.payoutAccountTitle,
        req.payoutGateway,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime());
}
