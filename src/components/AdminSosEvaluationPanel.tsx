import React, { useEffect, useMemo, useState } from 'react';
import {
  SosEvaluationBatchState,
  SupportTicket,
  UserAccount,
} from '../types/farm';
import {
  apiResetSosEvaluationBatch,
  apiSyncSosEvaluationQueue,
  getFriendlyErrorMessage,
} from '../services/api';
import {
  PKT_OFFSET_MS,
  buildStaffSosLeaderboard,
  formatNextReleaseCountdown,
  summarizeEvalBatchProgress,
} from '../utils/sosEvalQueue';
import { STAFF_SOS_SOLVED_BONUS_PKR } from '../utils/staffRules';
import {
  Trophy,
  RotateCcw,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  CalendarDays,
  Loader2,
  Award,
  LifeBuoy,
  Sparkles,
} from 'lucide-react';

interface AdminSosEvaluationPanelProps {
  adminUser: UserAccount;
  staffMembers: UserAccount[];
  tickets: SupportTicket[];
  batchState: SosEvaluationBatchState | null;
  lang: 'en' | 'ur';
  isRefreshing: boolean;
  onRefreshAll: () => void;
  onBatchStateUpdated: (next: SosEvaluationBatchState) => void;
  onTicketsChanged?: () => void;
}

function formatPktClockTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const pkt = new Date(ms + PKT_OFFSET_MS);
  let hours = pkt.getUTCHours();
  const minutes = String(pkt.getUTCMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes} ${ampm} PKT`;
}

export const AdminSosEvaluationPanel: React.FC<AdminSosEvaluationPanelProps> = ({
  adminUser,
  staffMembers,
  tickets,
  batchState,
  lang,
  isRefreshing,
  onRefreshAll,
  onBatchStateUpdated,
  onTicketsChanged,
}) => {
  const isUr = lang === 'ur';

  const [confirmingReset, setConfirmingReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  // Purely local 1-second UI tick for live countdown display (zero Firestore reads/writes)
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const summary = useMemo(
    () =>
      summarizeEvalBatchProgress({
        batchState,
        tickets,
        staffMembers,
        nowMs,
      }),
    [batchState, tickets, staffMembers, nowMs]
  );

  const leaderboard = useMemo(
    () => buildStaffSosLeaderboard(staffMembers, tickets),
    [staffMembers, tickets]
  );

  const nextArrivalLabel = useMemo(
    () => formatPktClockTime(summary.nextScheduledAtMs),
    [summary.nextScheduledAtMs]
  );
  const liveCountdown = useMemo(
    () => formatNextReleaseCountdown(summary.nextScheduledAtMs, nowMs),
    [summary.nextScheduledAtMs, nowMs]
  );

  const handleSyncNow = async () => {
    if (isSyncingNow) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setIsSyncingNow(true);
      const res = await apiSyncSosEvaluationQueue();
      onBatchStateUpdated(res.batchState);
      if (res.newlyReleasedCount > 0 && onTicketsChanged) {
        onTicketsChanged();
      } else {
        onRefreshAll();
      }
      setActionSuccess(
        res.newlyReleasedCount > 0
          ? isUr
            ? `شیڈول کے مطابق ${res.newlyReleasedCount} نیا SOS ٹکٹ اسٹاف قطار میں جاری ہو گیا۔`
            : `Released ${res.newlyReleasedCount} due SOS ticket into the Staff Queue.`
          : isUr
          ? `7 روزہ رولنگ SOS شیڈول (${summary.batchRunKey}) فعال اور اپ ٹو ڈیٹ ہے۔`
          : `7-day rolling SOS Auto-Queue (${summary.batchRunKey}) is active and synchronized (430 total).`
      );
    } catch (err: any) {
      setActionError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSyncingNow(false);
    }
  };

  const handleConfirmReset = async () => {
    if (isResetting) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setIsResetting(true);
      const next = await apiResetSosEvaluationBatch(adminUser);
      onBatchStateUpdated(next);
      setConfirmingReset(false);
      if (onTicketsChanged) onTicketsChanged();
      setActionSuccess(
        isUr
          ? `بیچ ${summary.batchRunKey} ری سیٹ ہو گیا! تمام حل شدہ ٹکٹس اور حقیقی والٹس مکمل محفوظ ہیں۔`
          : `Batch ${summary.batchRunKey} reset cleanly! Unsolved batch tickets & stale caches were cleared while solved tickets and real wallets remain intact.`
      );
    } catch (err: any) {
      setActionError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsResetting(false);
    }
  };

  const windowBadgeText = (() => {
    switch (summary.windowStatusKind) {
      case 'active_window':
        return isUr
          ? `فعال • ${liveCountdown || 'لائیو'}`
          : `ACTIVE${liveCountdown ? ` • Next ${liveCountdown}` : ''}`;
      case 'upcoming_today':
        return isUr
          ? `آج شروع ہوگا${liveCountdown ? ` • ${liveCountdown}` : ''}`
          : `Opens Today${liveCountdown ? ` • ${liveCountdown}` : ''}`;
      case 'after_window':
        return isUr
          ? 'آج کی ونڈو مکمل (11:00 PM PKT)'
          : 'Today Window Closed (11:00 PM PKT)';
      case 'completed':
        return isUr ? '7 روزہ شیڈول مکمل' : '7-Day Schedule Complete';
      default:
        return isUr
          ? 'شروع: 26 دسمبر (2:35 PM PKT)'
          : 'Starts Dec 26 (14:35 PKT)';
    }
  })();

  const totalStaffBonusEarnedPkr = leaderboard.reduce(
    (sum, r) => sum + r.totalSosBonusEarnedPkr,
    0
  );

  return (
    <div
      data-testid="admin-sos-eval-panel"
      className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0b2a1a] via-[#082014] to-[#051a10] p-5 sm:p-6 shadow-2xl space-y-5"
    >
      {/* Header + Live ACTIVE Badge + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#d4af37]/20 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/25">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-[#f3df88] font-serif">
                {isUr
                  ? '7 روزہ SOS آٹو کیو (26 دسمبر تا 1 جنوری) اور لیڈر بورڈ'
                  : '7-Day Rolling SOS Auto-Queue (Dec 26–Jan 1) & Leaderboard'}
              </h3>
              <span
                data-testid="eval-window-status-badge"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                  summary.windowStatusKind === 'active_window'
                    ? 'border-emerald-400/60 bg-emerald-950/70 text-emerald-300'
                    : summary.windowStatusKind === 'upcoming_today'
                    ? 'border-[#d4af37]/50 bg-[#d4af37]/15 text-[#f3df88]'
                    : 'border-[#d4af37]/30 bg-[#051a10] text-[#f3df88]/80'
                }`}
              >
                <Clock className={`h-3 w-3 ${summary.windowStatusKind === 'active_window' ? 'animate-pulse' : ''}`} />
                <span className="font-mono">{windowBadgeText}</span>
              </span>
            </div>
            <p className="text-xs text-[#f4efe6]/70 mt-0.5">
              {isUr
                ? `26 دسمبر 2026 تا 1 جنوری 2027 PKT (70 / 50 / 60 / 70 / 50 / 60 / 70 = 430)، بیچ ${summary.batchRunKey}، اور Rs. ${STAFF_SOS_SOLVED_BONUS_PKR} فی حل بونس۔`
                : `Dec 26, 2026 – Jan 1, 2027 PKT (70 / 50 / 60 / 70 / 50 / 60 / 70 = 430 total), batch ${summary.batchRunKey}, and Rs. ${STAFF_SOS_SOLVED_BONUS_PKR} solved bonus tracking.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={isSyncingNow || isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncingNow || isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'کیو سنک / ریفریش' : 'Sync / Refresh'}</span>
          </button>

          <button
            type="button"
            data-testid="reset-eval-batch-btn"
            onClick={() => {
              setActionError(null);
              setConfirmingReset((prev) => !prev);
            }}
            disabled={isResetting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-950/50 px-3.5 py-2 text-xs font-black text-rose-200 hover:bg-rose-950/80 transition-all cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{isUr ? 'ایویلیوایشن بیچ ری سیٹ کریں' : 'Reset Evaluation Batch'}</span>
          </button>
        </div>
      </div>

      {/* Inline Safe Confirmation Bar (never window.confirm) */}
      {confirmingReset && (
        <div
          data-testid="reset-eval-confirm-box"
          className="rounded-2xl border border-rose-500/50 bg-rose-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-100"
        >
          <div className="space-y-0.5">
            <p className="font-black text-rose-200">
              {isUr
                ? `کیا آپ واقعی بیچ (${summary.batchRunKey}) ری سیٹ کرنا چاہتے ہیں؟`
                : `Clear unsolved tickets & stale cache for ${summary.batchRunKey}?`}
            </p>
            <p className="text-[11px] text-rose-100/80">
              {isUr
                ? 'صرف حل نہ ہونے والے بیچ ٹکٹس اور پرانا لوکل کیش صاف ہوگا۔ پہلے سے حل شدہ ٹکٹس اور حقیقی والٹس مکمل محفوظ رہیں گے۔'
                : 'Deletes only unsolved batch tickets and clears stale local/Firestore batch state. Already solved tickets and real staff/investor wallet balances remain untouched.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmingReset(false)}
              disabled={isResetting}
              className="rounded-xl border border-white/20 bg-[#051a10] px-3 py-1.5 font-bold text-[#f4efe6] hover:bg-[#0a2618] cursor-pointer"
            >
              {isUr ? 'منسوخ' : 'Cancel'}
            </button>
            <button
              type="button"
              data-testid="confirm-reset-eval-btn"
              onClick={handleConfirmReset}
              disabled={isResetting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 font-black text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
            >
              {isResetting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>{isUr ? 'جی ہاں، ری سیٹ کریں' : 'Confirm Reset Batch'}</span>
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/60 px-4 py-3 text-xs text-rose-100">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/60 px-4 py-3 text-xs text-emerald-100">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* 3 Top Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          data-testid="eval-today-quota-card"
          className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/90 p-4 space-y-1"
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-[#f3df88]">
            <span>
              {summary.activeDay
                ? isUr
                  ? `فعال دن کا کوٹہ (${summary.activeDay.labelUr})`
                  : `Active Day Quota (${summary.activeDay.labelEn})`
                : isUr
                ? 'فعال دن کا کوٹہ'
                : 'Active Day Quota'}
            </span>
            <Sparkles className="h-3.5 w-3.5 text-[#d4af37]" />
          </div>
          <p className="text-2xl font-black font-mono text-[#f3df88]">
            {summary.activeDay
              ? `${summary.activeDay.releasedCount} / ${summary.activeDay.cap}`
              : '0 / 0'}
          </p>
          <p className="text-[11px] text-[#f4efe6]/60">
            {summary.activeDay
              ? `${isUr ? 'حل شدہ' : 'Solved'}: ${summary.activeDay.solvedCount} / ${summary.activeDay.cap}${
                  liveCountdown
                    ? ` • ${isUr ? 'اگلا' : 'Next'}: ${liveCountdown}`
                    : nextArrivalLabel
                    ? ` • ${nextArrivalLabel}`
                    : ''
                }`
              : `${isUr ? 'PKT تاریخ' : 'PKT Date'}: ${summary.pktDateNow}`}
          </p>
        </div>

        <div
          data-testid="eval-scheduled-count"
          className="rounded-2xl border border-sky-500/35 bg-[#051a10]/90 p-4 space-y-1"
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
            <span>{isUr ? '7 روزہ کل جاری کردہ' : '7-Day Total Released'}</span>
            <CalendarDays className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <p className="text-2xl font-black font-mono text-sky-300">
            {summary.totalReleased} / {summary.totalCap}
          </p>
          <p className="text-[11px] text-[#f4efe6]/60">
            {isUr
              ? `بیچ میں حل شدہ: ${summary.evalBatchSolvedCount} / ${summary.totalCap}`
              : `Batch Solved: ${summary.evalBatchSolvedCount} / ${summary.totalCap}`}
          </p>
        </div>

        <div
          data-testid="eval-total-solved-count"
          className="rounded-2xl border border-emerald-500/40 bg-[#051a10]/90 p-4 space-y-1"
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
            <span>{isUr ? 'تمام اسٹاف کی کل حل شدہ SOS' : 'Total Solved Across All Staff'}</span>
            <LifeBuoy className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="text-2xl font-black font-mono text-emerald-300">
            {summary.totalSolvedAllStaff}
          </p>
          <p className="text-[11px] text-[#f4efe6]/60">
            {isUr
              ? `کل SOS بونس: Rs. ${totalStaffBonusEarnedPkr.toLocaleString()}`
              : `Total Bonus Earned: Rs. ${totalStaffBonusEarnedPkr.toLocaleString()}`}
          </p>
        </div>
      </div>

      {/* PER-DAY STAGGERED QUOTA Cards (Days 1..7 = 430 total) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-black uppercase tracking-wider text-[#f3df88] flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>
              {isUr
                ? 'روزانہ کی بنیاد پر شیڈول کوٹہ (430 کل)'
                : 'PER-DAY STAGGERED QUOTA (430 TOTAL)'}
            </span>
          </span>
          <span className="text-[11px] text-[#f4efe6]/55">
            {isUr ? 'بیچ کی: ' : 'Batch Key: '}
            <strong className="font-mono text-[#f3df88]">{summary.batchRunKey}</strong>
            {' • '}
            {isUr ? 'PKT: ' : 'PKT: '}
            <strong className="font-mono text-[#f3df88]">{summary.pktDateNow}</strong>
            {nextArrivalLabel ? ` • ${isUr ? 'اگلا:' : 'Next:'} ${nextArrivalLabel}` : ''}
          </span>
        </div>

        <div
          data-testid="eval-day-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5"
        >
          {summary.days.map((day) => {
            const isToday = day.date === summary.pktDateNow;
            const releasePct = day.cap > 0 ? Math.min(100, Math.round((day.releasedCount / day.cap) * 100)) : 0;
            const solvedPct = day.cap > 0 ? Math.min(100, Math.round((day.solvedCount / day.cap) * 100)) : 0;

            return (
              <div
                key={day.date}
                data-testid={`eval-day-card-${day.dayIndex}`}
                className={`rounded-2xl border p-3 space-y-2 transition-all ${
                  day.status === 'active_window' || isToday
                    ? 'border-[#d4af37] bg-[#0d3320]/90 shadow-lg shadow-[#d4af37]/15'
                    : day.status === 'completed'
                    ? 'border-emerald-500/40 bg-[#051a10]/90'
                    : 'border-[#d4af37]/25 bg-[#051a10]/85'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-black text-[#f3df88]">
                    {isUr ? `دن ${day.dayIndex}` : `Day ${day.dayIndex}`}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase ${
                      day.status === 'active_window'
                        ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                        : day.status === 'upcoming_today'
                        ? 'bg-[#d4af37]/20 text-[#f3df88] border border-[#d4af37]/40'
                        : day.status === 'completed'
                        ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/30'
                        : 'bg-white/5 text-[#f4efe6]/55 border border-white/10'
                    }`}
                  >
                    {day.status === 'active_window'
                      ? isUr
                        ? 'فعال'
                        : 'ACTIVE'
                      : day.status === 'upcoming_today'
                      ? isUr
                        ? 'آج'
                        : 'TODAY'
                      : day.status === 'completed'
                      ? isUr
                        ? 'مکمل'
                        : 'DONE'
                      : day.status === 'after_window'
                      ? isUr
                        ? 'بند'
                        : 'CLOSED'
                      : day.status === 'past'
                      ? isUr
                        ? 'گزرا'
                        : 'PAST'
                      : isUr
                      ? 'آئندہ'
                      : 'WAIT'}
                  </span>
                </div>

                <div>
                  <p className="text-xs font-black text-[#f4efe6]">
                    {isUr ? day.labelUr : day.labelEn}
                  </p>
                  <p className="text-[10px] font-mono text-[#f4efe6]/55">
                    {day.date}
                  </p>
                  <p className="text-[9px] font-mono text-[#f3df88]/70 mt-0.5">
                    {day.timeRangePkt} PKT
                  </p>
                </div>

                <div className="space-y-1 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#f4efe6]/65">{isUr ? 'جاری:' : 'Released:'}</span>
                    <span className="font-mono font-black text-sky-300">
                      {day.releasedCount} / {day.cap}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#0a2618] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-400 transition-all"
                      style={{ width: `${releasePct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-[#f4efe6]/65">{isUr ? 'حل:' : 'Solved:'}</span>
                    <span className="font-mono font-black text-emerald-300">
                      {day.solvedCount} / {day.cap}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#0a2618] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all"
                      style={{ width: `${solvedPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Staff SOS Performance Leaderboard Table */}
      <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/85 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4af37]/20 px-4 py-3 bg-[#0a2618]/80">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#d4af37]" />
            <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#f3df88]">
              {isUr ? 'اسٹاف SOS کارکردگی لیڈر بورڈ' : 'Staff SOS Performance Leaderboard'}
            </h4>
          </div>
          <span className="text-[11px] text-[#f4efe6]/60">
            {isUr
              ? 'مستقل بھرتی کے لیے سب سے زیادہ حل کرنے والے سے ترتیب دیا گیا'
              : 'Sorted highest Total SOS Solved to lowest for permanent hiring selection'}
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#f4efe6]/55">
            {isUr
              ? 'لیڈر بورڈ دیکھنے کے لیے نیچے کم از کم ایک اسٹاف ممبر رجسٹر کریں۔'
              : 'Register staff members below to track their SOS Solved performance leaderboard.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              data-testid="staff-sos-leaderboard-table"
              className="w-full text-left border-collapse text-xs"
            >
              <thead>
                <tr className="border-b border-[#d4af37]/20 text-[10px] uppercase tracking-wider text-[#d4af37]/85 bg-[#051a10]">
                  <th className="py-2.5 px-3.5">{isUr ? 'درجہ' : 'Rank'}</th>
                  <th className="py-2.5 px-3.5">{isUr ? 'اسٹاف نام / کوڈ' : 'Staff Name / Code'}</th>
                  <th className="py-2.5 px-3.5 text-center">
                    {isUr ? 'کل SOS حل شدہ' : 'Total SOS Solved'}
                  </th>
                  <th className="py-2.5 px-3.5 text-right">
                    {isUr ? 'کل SOS بونس کمائی (Rs.)' : 'Total SOS Bonus Earned (Rs.)'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d4af37]/10">
                {leaderboard.map((row) => (
                  <tr
                    key={row.staffId}
                    className={
                      row.rank === 1 && row.totalSosSolvedCount > 0
                        ? 'bg-[#d4af37]/10'
                        : 'hover:bg-[#0a2618]/50'
                    }
                  >
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-black font-mono ${
                          row.rank === 1
                            ? 'border-[#d4af37] bg-[#d4af37] text-[#051a10]'
                            : row.rank === 2
                            ? 'border-slate-300/40 bg-slate-800/70 text-slate-200'
                            : row.rank === 3
                            ? 'border-amber-600/50 bg-amber-950/60 text-amber-200'
                            : 'border-[#d4af37]/20 bg-[#0a2618] text-[#f4efe6]/70'
                        }`}
                      >
                        {row.rank === 1 && <Trophy className="h-3 w-3" />}
                        <span>#{row.rank}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#f4efe6]">{row.fullName}</span>
                        {row.referralCode && (
                          <span className="rounded-md border border-[#d4af37]/25 bg-[#0a2618] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#f3df88]">
                            {row.referralCode}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase ${
                            row.isActive
                              ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/35'
                              : 'bg-rose-950/70 text-rose-300 border border-rose-500/35'
                          }`}
                        >
                          {row.isActive ? (isUr ? 'فعال' : 'Active') : isUr ? 'بند' : 'Inactive'}
                        </span>
                        {typeof row.sosRewardRate === 'number' && (
                          <span className="rounded-md border border-emerald-400/30 bg-emerald-950/45 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                            Rs. {row.sosRewardRate}/SOS
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-[#f4efe6]/50 font-mono mt-0.5">
                        {row.email} • {row.phone}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 text-center whitespace-nowrap">
                      <span className="font-mono font-black text-sm text-sky-300">
                        {row.totalSosSolvedCount}
                      </span>
                      {row.evalBatchSolvedCount > 0 && (
                        <span className="block text-[10px] text-emerald-300/80 font-mono">
                          ({row.evalBatchSolvedCount} {isUr ? 'موجودہ بیچ میں' : 'in 7-day batch'})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <span className="font-mono font-black text-sm text-[#f3df88]">
                        Rs. {row.totalSosBonusEarnedPkr.toLocaleString()}
                      </span>
                      <span className="block text-[10px] text-[#f4efe6]/50 font-mono">
                        {isUr ? 'موجودہ والٹ' : 'Wallet'}: Rs. {row.currentSosWalletBalancePkr.toLocaleString()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
