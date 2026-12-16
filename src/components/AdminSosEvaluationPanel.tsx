import React, { useMemo, useState } from 'react';
import {
  SosEvaluationBatchState,
  SupportTicket,
  UserAccount,
} from '../types/farm';
import {
  apiReleaseImmediateEvalBatch,
  apiResetSosEvaluationBatch,
  apiSyncSosEvaluationQueue,
  getFriendlyErrorMessage,
} from '../services/api';
import {
  buildStaffSosLeaderboard,
  summarizeEvalBatchProgress,
} from '../utils/sosEvalQueue';
import {
  Trophy,
  RotateCcw,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Play,
  Loader2,
  Award,
  LifeBuoy,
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
  const [isReleasingImmediate, setIsReleasingImmediate] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const summary = useMemo(
    () =>
      summarizeEvalBatchProgress({
        batchState,
        tickets,
        staffMembers,
      }),
    [batchState, tickets, staffMembers]
  );

  const leaderboard = useMemo(
    () => buildStaffSosLeaderboard(staffMembers, tickets),
    [staffMembers, tickets]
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
            ? `${res.newlyReleasedCount} نئے SOS ٹکٹس جاری کر دیے گئے۔`
            : `Released ${res.newlyReleasedCount} due evaluation SOS ticket(s).`
          : isUr
          ? 'شیڈول کے مطابق تمام دستیاب SOS ٹکٹس اپ ٹو ڈیٹ ہیں۔'
          : 'Evaluation queue is up to date for the current PKT schedule window.'
      );
    } catch (err: any) {
      setActionError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsSyncingNow(false);
    }
  };

  const handleReleaseImmediate = async () => {
    if (isReleasingImmediate) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setIsReleasingImmediate(true);
      const res = await apiReleaseImmediateEvalBatch(adminUser);
      onBatchStateUpdated(res.batchState);
      if (onTicketsChanged) onTicketsChanged();
      setActionSuccess(
        isUr
          ? `فوری ٹیسٹ بیچ کے ${res.batchState.immediateReleasedCount} / 3 SOS ٹکٹس اسٹاف قطار میں جاری ہو گئے۔`
          : `Immediate Test Batch active (${res.batchState.immediateReleasedCount} / 3 unassigned SOS tickets now live in Staff Queue).`
      );
    } catch (err: any) {
      setActionError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsReleasingImmediate(false);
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
          ? 'SOS ایویلیوایشن بیچ کامیابی سے ری سیٹ ہو گیا! تمام ٹیسٹ ٹکٹس صاف کر دیے گئے ہیں (موجودہ والٹ بیلنس محفوظ ہیں)۔ کل 17-12-2026 کو صبح 11 بجے شیڈول بیچ خودکار شروع ہوگا۔'
          : 'Evaluation Batch reset cleanly! All evaluation tickets were cleared (real staff & user wallets remain intact), and the 47-ticket batch is ready for 17-12-2026 at 11:00 AM PKT.'
      );
    } catch (err: any) {
      setActionError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div
      data-testid="admin-sos-eval-panel"
      className="rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0b2a1a] via-[#082014] to-[#051a10] p-5 sm:p-6 shadow-2xl space-y-5"
    >
      {/* Header + Action Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#d4af37]/20 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/25">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-[#f3df88] font-serif">
                {isUr
                  ? '50-ٹکٹ SOS ایویلیوایشن کیو اور اسٹاف لیڈر بورڈ'
                  : '50-Ticket SOS Evaluation Queue & Staff Leaderboard'}
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                  summary.isScheduleWindowActiveNow
                    ? 'border-emerald-400/50 bg-emerald-950/60 text-emerald-300'
                    : 'border-[#d4af37]/35 bg-[#051a10] text-[#f3df88]/85'
                }`}
              >
                <Clock className="h-3 w-3" />
                <span>
                  {summary.isScheduleWindowActiveNow
                    ? isUr
                      ? '17-12-2026 شیڈول لائیو (1/منٹ)'
                      : '17-12-2026 Live (1/min PKT)'
                    : isUr
                    ? `شیڈول ونڈو: 17-12-2026 (11 AM–11 PM PKT)`
                    : 'Schedule: 17-12-2026, 11 AM–11 PM PKT'}
                </span>
              </span>
            </div>
            <p className="text-xs text-[#f4efe6]/70 mt-0.5">
              {isUr
                ? 'زیادہ سے زیادہ 50 منفرد SOS ٹکٹس (3 فوری ٹیسٹ + 47 شیڈول شدہ 17 دسمبر 2026 کو 1/منٹ)، خودکار صارف جواب اور Rs. 25 فی حل بونس۔'
                : 'Strict 50-ticket cap (3 Immediate Test + 47 Scheduled strictly on 17-12-2026 at 1/min PKT), realistic user follow-up replies, and Rs. 25 solved bonus tracking.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {summary.immediateReleased < summary.immediateCap && (
            <button
              type="button"
              data-testid="release-immediate-eval-btn"
              onClick={handleReleaseImmediate}
              disabled={isReleasingImmediate || isResetting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-3.5 py-2 text-xs font-black text-emerald-200 hover:bg-emerald-900/70 transition-all cursor-pointer disabled:opacity-50"
            >
              {isReleasingImmediate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {isUr ? '3 ٹیسٹ ٹکٹس جاری کریں' : 'Release 3 Test Tickets'}
              </span>
            </button>
          )}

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
                ? 'کیا آپ واقعی تمام ایویلیوایشن ٹیسٹ SOS ٹکٹس صاف کرنا چاہتے ہیں؟'
                : 'Clear all evaluation SOS tickets before 11:00 AM tomorrow?'}
            </p>
            <p className="text-[11px] text-rose-100/80">
              {isUr
                ? 'یہ صرف 50-ٹکٹ ایویلیوایشن بیچ کو 0 پر ری سیٹ کرے گا۔ صارفین اور اسٹاف کے حقیقی والٹ بیلنس بالکل محفوظ رہیں گے۔'
                : 'Resets the 50-ticket evaluation batch cleanly (0/3 & 0/47) without reducing any real staff or investor wallet balances.'}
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

      {/* 3 Live Batch Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          data-testid="eval-immediate-count"
          className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/90 p-4 space-y-1"
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-[#f3df88]">
            <span>{isUr ? 'فوری ٹیسٹ جاری شدہ' : 'Immediate Test Released'}</span>
            <Sparkles className="h-3.5 w-3.5 text-[#d4af37]" />
          </div>
          <p className="text-2xl font-black font-mono text-[#f3df88]">
            {summary.immediateReleased} / {summary.immediateCap}
          </p>
          <p className="text-[11px] text-[#f4efe6]/55">
            {isUr ? 'اسٹاف فلو کی فوری جانچ کے لیے' : 'Ready immediately in Staff SOS Queue'}
          </p>
        </div>

        <div
          data-testid="eval-scheduled-count"
          className="rounded-2xl border border-sky-500/35 bg-[#051a10]/90 p-4 space-y-1"
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
            <span>
              {isUr
                ? 'شیڈول (17-12-2026، 11AM–11PM PKT)'
                : 'Scheduled (17-12-2026, 11 AM–11 PM PKT)'}
            </span>
            <Clock className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <p className="text-2xl font-black font-mono text-sky-300">
            {summary.scheduledReleased} / {summary.scheduledCap}
          </p>
          <p className="text-[11px] text-[#f4efe6]/55">
            {isUr
              ? 'صرف 17 دسمبر 2026 کو فی منٹ 1 ٹکٹ'
              : 'Strict 1/min release only on 2026-12-17 PKT'}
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
              ? `50-ٹکٹ بیچ میں حل: ${summary.evalBatchSolvedCount} / ${summary.totalCap}`
              : `50-Ticket Batch Solved: ${summary.evalBatchSolvedCount} / ${summary.totalCap}`}
          </p>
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
                          ({row.evalBatchSolvedCount} {isUr ? 'بیچ میں' : 'in batch'})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <span className="font-mono font-black text-sm text-[#f3df88]">
                        Rs. {row.totalSosBonusEarnedPkr.toLocaleString()}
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
