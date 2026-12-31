import React, { useMemo, useState } from 'react';
import {
  CapitalExitRequest,
  PurchasedPackage,
  UserAccount,
} from '../types/farm';
import { normalizePackagesList } from '../utils/safeFormat';
import {
  calculateCapitalExitNoticeSchedule,
  calculateCapitalExitSettlement,
  getUserAssignedShedIds,
} from '../utils/mudarabahRules';
import {
  CapitalExitStatusFilter,
  filterCapitalExitNotices,
  resolveCapitalExitBucket,
  summarizeCapitalExitNotices,
} from '../utils/adminAlertRules';
import {
  calculateActiveHens,
  getUserActiveHensByShed,
} from '../utils/farmRules';
import {
  apiCancelCapitalExit,
  apiSettleCapitalExit,
  getFriendlyErrorMessage,
} from '../services/api';
import { useKeyedActionLock } from '../utils/actionLock';
import {
  CalendarClock,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Search,
  Eye,
  X,
  User,
  Phone,
  Mail,
  Warehouse,
  Wallet,
  Feather,
  AlertTriangle,
  ShieldAlert,
  Clock,
  CreditCard,
} from 'lucide-react';

interface AdminCapitalExitNoticesPanelProps {
  adminUser: UserAccount;
  lang: 'en' | 'ur';
  capitalExits: CapitalExitRequest[];
  users: UserAccount[];
  highlightedExitId?: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onExitUpdated: (updated: CapitalExitRequest) => void;
  onExitCancelled: (requestId: string) => void;
}

export const AdminCapitalExitNoticesPanel: React.FC<AdminCapitalExitNoticesPanelProps> = ({
  adminUser,
  lang,
  capitalExits,
  users,
  highlightedExitId = null,
  isRefreshing,
  onRefresh,
  onExitUpdated,
  onExitCancelled,
}) => {
  const isUr = lang === 'ur';
  const now = new Date();

  const [statusFilter, setStatusFilter] = useState<CapitalExitStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNoticeId, setSelectedNoticeId] = useState<string | null>(highlightedExitId);

  const [pnlOverrides, setPnlOverrides] = useState<Record<string, string>>({});
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [earlyOverrides, setEarlyOverrides] = useState<Record<string, boolean>>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { isKeyLocked: isRowLocked, runKeyLocked: runRowLocked } = useKeyedActionLock();

  const usersById = useMemo(() => {
    const map = new Map<string, UserAccount>();
    const safeUsers = Array.isArray(users) ? users : [];
    for (const u of safeUsers) {
      if (u && u.id) map.set(u.id, u);
    }
    return map;
  }, [users]);

  const summary = useMemo(() => summarizeCapitalExitNotices(capitalExits, now), [capitalExits]);

  const filteredNotices = useMemo(
    () => filterCapitalExitNotices(capitalExits, statusFilter, searchQuery, usersById, now),
    [capitalExits, statusFilter, searchQuery, usersById]
  );

  const inspectedNotice = useMemo(() => {
    const targetId = selectedNoticeId || highlightedExitId;
    if (!targetId) return null;
    return capitalExits.find((c) => c.id === targetId) || null;
  }, [capitalExits, selectedNoticeId, highlightedExitId]);

  const inspectedUser = inspectedNotice ? usersById.get(inspectedNotice.userId) || null : null;

  const handleSettle = async (req: CapitalExitRequest) => {
    setSuccessMsg(null);
    setErrorMsg(null);
    await runRowLocked(req.id, async () => {
      try {
        const rawAdj = pnlOverrides[req.id];
        const pnlOverride =
          rawAdj !== undefined && rawAdj.trim() !== '' && Number.isFinite(Number(rawAdj))
            ? Number(rawAdj)
            : Number(req.cumulativePnLAdjustmentDuringNoticePkr) || 0;

        const settled = await apiSettleCapitalExit(adminUser, req.id, {
          pnlAdjustmentOverridePkr: pnlOverride,
          adminNote: adminNotes[req.id]?.trim() || undefined,
          allowEarlySettlement: !!earlyOverrides[req.id],
        });
        onExitUpdated(settled);
        setSuccessMsg(
          isUr
            ? `سرمایہ واپسی نوٹس ${settled.id} کامیابی سے Rs. ${(settled.finalSettlementPkr ?? settled.requestedCapitalPkr).toLocaleString()} پر سیٹل کر دیا گیا۔`
            : `Capital Exit Notice ${settled.id} marked settled at Rs. ${(settled.finalSettlementPkr ?? settled.requestedCapitalPkr).toLocaleString()}.`
        );
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleCancel = async (req: CapitalExitRequest) => {
    setSuccessMsg(null);
    setErrorMsg(null);
    await runRowLocked(req.id, async () => {
      try {
        await apiCancelCapitalExit(
          adminUser,
          req.id,
          adminNotes[req.id]?.trim() || 'Cancelled by Admin'
        );
        onExitCancelled(req.id);
        setSuccessMsg(
          isUr
            ? `سرمایہ واپسی نوٹس ${req.id} منسوخ کر دیا گیا۔`
            : `Capital Exit Notice ${req.id} cancelled.`
        );
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const getStatusBadge = (req: CapitalExitRequest) => {
    const bucket = resolveCapitalExitBucket(req, now);
    const schedule = calculateCapitalExitNoticeSchedule(req.requestedAt, now, req.noticeMonths || 2);
    if (bucket === 'settled') {
      return {
        label: isUr ? 'سیٹل / مکمل' : 'Matured / Settled',
        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      };
    }
    if (bucket === 'cancelled') {
      return {
        label: isUr ? 'منسوخ شدہ' : 'Cancelled',
        cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      };
    }
    if (bucket === 'matured') {
      return {
        label: isUr ? 'میچور — سیٹلمنٹ تیار' : 'Matured — Ready',
        cls: 'bg-[#d4af37]/25 text-[#f3df88] border-[#d4af37]/55',
      };
    }
    return {
      label: isUr
        ? `فعال نوٹس (${schedule.daysRemaining} دن باقی)`
        : `Active Notice (${schedule.daysRemaining}d left)`,
      cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    };
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 shadow-xl">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <CalendarClock className="h-6 w-6 text-[#d4af37]" />
            <h3 className="text-lg font-extrabold text-[#f4efe6]">
              {isUr
                ? '2 ماہ کے سرمایہ واپسی نوٹسز (Capital Exit Notices)'
                : 'Capital Exit Notices (2-Month Principal Exit Queue)'}
            </h3>
            {summary.openCount > 0 && (
              <span className="rounded-full bg-amber-500/25 border border-amber-400/50 px-2.5 py-0.5 text-[11px] font-black text-amber-200">
                {summary.openCount} {isUr ? 'زیرِ عمل' : 'Open'}
              </span>
            )}
          </div>
          <p className="text-xs text-[#f3df88]/80 mt-1">
            {isUr
              ? 'تمام موجودہ اور نئے جمع کروائے گئے 2 ماہ کے سرمایہ واپسی نوٹسز یہاں لائیو دکھائی دیتے ہیں۔ صارف اور شیڈ کی مکمل تفصیل دیکھیں، باقی دن اور P&L ایڈجسٹمنٹ ٹریک کریں، اور میچور ہونے پر سیٹلمنٹ مکمل کریں۔'
              : 'Displays all existing and newly submitted 2-month principal capital exit notices in real time. Inspect full investor & shed details, track remaining days and P&L adjustments, and mark settlement completed when due.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="admin-btn text-xs font-bold self-start sm:self-center whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isUr ? 'نوٹسز ریفریش کریں' : 'Refresh Notices'}</span>
        </button>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-4 text-xs sm:text-sm font-semibold text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-xs sm:text-sm font-semibold text-rose-200">
          <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-amber-500/35 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-amber-300/85 block">
            {isUr ? 'فعال نوٹسز (2 ماہ)' : 'Active Notices'}
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-black font-mono text-amber-300">
              {summary.activeNoticeCount}
            </span>
            <span className="text-xs font-mono font-bold text-[#f3df88]">
              Rs. {summary.activeNoticeTotalPkr.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#d4af37]/45 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-[#f3df88] block">
            {isUr ? 'میچور / سیٹلمنٹ تیار' : 'Matured / Ready'}
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-black font-mono text-[#f3df88]">
              {summary.maturedReadyCount}
            </span>
            <span className="text-xs font-mono font-bold text-emerald-300">
              Rs. {summary.maturedReadyTotalPkr.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/35 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-emerald-300/85 block">
            {isUr ? 'سیٹل / مکمل شدہ' : 'Settled'}
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-black font-mono text-emerald-300">
              {summary.settledCount}
            </span>
            <span className="text-xs font-mono font-bold text-emerald-200">
              Rs. {summary.settledTotalPkr.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-rose-500/35 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-rose-300/85 block">
            {isUr ? 'منسوخ شدہ نوٹسز' : 'Cancelled'}
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-black font-mono text-rose-300">
              {summary.cancelledCount}
            </span>
            <span className="text-[11px] font-mono text-[#f4efe6]/55">
              {summary.totalCount} {isUr ? 'کل' : 'Total'}
            </span>
          </div>
        </div>
      </div>

      {/* Filter Pills & Search Bar */}
      <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', labelEn: `All (${summary.totalCount})`, labelUr: `تمام (${summary.totalCount})` },
              {
                id: 'active',
                labelEn: `Active Notice (${summary.openCount})`,
                labelUr: `فعال نوٹس (${summary.openCount})`,
              },
              {
                id: 'matured',
                labelEn: `Matured / Ready (${summary.maturedReadyCount})`,
                labelUr: `میچور (${summary.maturedReadyCount})`,
              },
              {
                id: 'settled',
                labelEn: `Settled (${summary.settledCount})`,
                labelUr: `سیٹل شدہ (${summary.settledCount})`,
              },
              {
                id: 'cancelled',
                labelEn: `Cancelled (${summary.cancelledCount})`,
                labelUr: `منسوخ (${summary.cancelledCount})`,
              },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#d4af37] text-[#051a10] border-[#fff2b2] shadow-sm'
                    : 'bg-[#051a10] text-[#f3df88]/80 border-[#d4af37]/25 hover:border-[#d4af37]/60'
                }`}
              >
                {isUr ? tab.labelUr : tab.labelEn}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="h-3.5 w-3.5 text-[#d4af37] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isUr
                ? 'CEXIT ID، نام، ای میل یا فون تلاش کریں...'
                : 'Search CEXIT ID, user, email, phone...'
            }
            className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] pl-9 pr-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
          />
        </div>
      </div>

      {/* Capital Exit Notices Table */}
      <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4 sm:p-5 shadow-xl space-y-3">
        {filteredNotices.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d4af37]/25 bg-[#051a10]/60 p-8 text-center text-xs text-[#f4efe6]/60">
            {isUr
              ? 'اس فلٹر کے تحت کوئی سرمایہ واپسی نوٹس موجود نہیں۔'
              : 'No capital exit notices match this filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/85">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0a2618] text-[#f3df88]/85 uppercase text-[10px] font-bold">
                <tr>
                  <th className="px-2.5 py-2.5">{isUr ? 'نوٹس ID و تاریخ' : 'Notice ID'}</th>
                  <th className="px-2.5 py-2.5">{isUr ? 'سرمایہ کار / رابطہ' : 'Investor & Shed'}</th>
                  <th className="px-2.5 py-2.5">{isUr ? 'رقم (PKR)' : 'Exit Capital'}</th>
                  <th className="px-2.5 py-2.5">{isUr ? 'میچورٹی / دن' : 'Maturity'}</th>
                  <th className="px-2.5 py-2.5">{isUr ? 'P&L' : 'P&L Adj.'}</th>
                  <th className="px-2.5 py-2.5">{isUr ? 'حالت' : 'Status'}</th>
                  <th className="px-2.5 py-2.5 text-right">{isUr ? 'کارروائی' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d4af37]/15 text-[#f4efe6]/85">
                {filteredNotices.map((req) => {
                  const userObj = usersById.get(req.userId);
                  const badge = getStatusBadge(req);
                  const schedule = calculateCapitalExitNoticeSchedule(
                    req.requestedAt,
                    now,
                    req.noticeMonths || 2
                  );
                  const pnlAdj = Number(req.cumulativePnLAdjustmentDuringNoticePkr) || 0;
                  const settlement = calculateCapitalExitSettlement(req.requestedCapitalPkr, pnlAdj);
                  const isHighlighted = inspectedNotice?.id === req.id;
                  const contactPhone = req.userPhone || userObj?.phone || req.payoutAccountNumber;
                  const userSheds =
                    req.userShedIds && req.userShedIds.length > 0
                      ? req.userShedIds
                      : userObj
                      ? getUserAssignedShedIds(userObj, now)
                      : [];

                  return (
                    <tr
                      key={req.id}
                      className={`transition-colors ${
                        isHighlighted ? 'bg-[#d4af37]/12' : 'hover:bg-[#0a2618]/65'
                      }`}
                    >
                      <td className="px-2.5 py-3 font-mono whitespace-nowrap">
                        <span className="font-black text-[#f3df88] text-[11px] block">{req.id}</span>
                        <span className="text-[10px] text-[#f4efe6]/55">
                          {new Date(req.requestedAt).toLocaleString(isUr ? 'ur-PK' : 'en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 max-w-[205px]">
                        <span className="font-bold text-[#f4efe6] block truncate">{req.userName}</span>
                        <span className="text-[10px] font-mono text-[#f4efe6]/60 block truncate">
                          {req.userEmail}
                        </span>
                        <span className="text-[10px] font-mono text-[#d4af37]/85 block truncate">
                          {contactPhone} • {req.userId}
                          {userSheds.length > 0 ? ` • ${userSheds.join(', ')}` : ''}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 font-mono whitespace-nowrap">
                        <span className="font-black text-[#d4af37] text-[13px] block">
                          Rs. {req.requestedCapitalPkr.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-[#f4efe6]/55">
                          {isUr ? 'حتمی:' : 'Est:'} Rs.{' '}
                          {(req.finalSettlementPkr ?? settlement.finalSettlementPkr).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 font-mono whitespace-nowrap">
                        <span className="text-[#f4efe6] text-[11px] block">
                          {new Date(req.noticeEndsAt).toLocaleDateString(isUr ? 'ur-PK' : 'en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                        <span className="text-[10px] text-[#f3df88]/75">
                          {req.status === 'settled'
                            ? isUr
                              ? 'سیٹل مکمل'
                              : 'Completed'
                            : req.status === 'cancelled'
                            ? isUr
                              ? 'منسوخ'
                              : 'Cancelled'
                            : schedule.isMaturedForSettlement
                            ? isUr
                              ? 'میچور (0 دن)'
                              : 'Matured (0d)'
                            : `${schedule.daysRemaining}d ${isUr ? 'باقی' : 'left'}`}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 font-mono whitespace-nowrap text-[11px]">
                        <span
                          className={`font-bold ${
                            pnlAdj < 0
                              ? 'text-rose-300'
                              : pnlAdj > 0
                              ? 'text-emerald-300'
                              : 'text-[#f4efe6]/65'
                          }`}
                        >
                          {pnlAdj >= 0 ? '+' : ''}Rs. {pnlAdj.toLocaleString()}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-2.5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedNoticeId((prev) => (prev === req.id ? null : req.id))
                          }
                          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold border transition-all cursor-pointer ${
                            isHighlighted
                              ? 'bg-[#d4af37] text-[#051a10] border-[#fff2b2]'
                              : 'bg-[#0a2618] text-[#f3df88] border-[#d4af37]/40 hover:border-[#d4af37]'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>
                            {isHighlighted
                              ? isUr
                                ? 'تفصیل کھلی ہے'
                                : 'Inspecting'
                              : isUr
                              ? 'تفصیل و سیٹل'
                              : 'Inspect'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Investor, Shed & Settlement Action Inspector Drawer */}
      {inspectedNotice && (() => {
        const req = inspectedNotice;
        const schedule = calculateCapitalExitNoticeSchedule(req.requestedAt, now, req.noticeMonths || 2);
        const rawOverride = pnlOverrides[req.id];
        const effectiveAdj =
          rawOverride !== undefined && rawOverride.trim() !== '' && Number.isFinite(Number(rawOverride))
            ? Number(rawOverride)
            : Number(req.cumulativePnLAdjustmentDuringNoticePkr) || 0;
        const previewSettlement = calculateCapitalExitSettlement(req.requestedCapitalPkr, effectiveAdj);
        const isOpen = req.status === 'notice_active' || req.status === 'ready_for_settlement';
        const locked = isRowLocked(req.id);

        const inspectedPkgs = normalizePackagesList<PurchasedPackage>(inspectedUser?.packages);
        const activeHens = inspectedUser
          ? inspectedPkgs.length > 0
            ? calculateActiveHens(inspectedPkgs, now)
            : Math.max(0, Number(inspectedUser.activeHens) || 0)
          : req.userActiveHens || 0;
        const hensByShed = inspectedUser
          ? getUserActiveHensByShed(
              { activeHens, packages: inspectedPkgs },
              now
            )
          : {};
        const shedEntries = Object.entries(hensByShed).filter(([, count]) => count > 0);
        const fallbackSheds = req.userShedIds || [];

        return (
          <div className="rounded-3xl border-2 border-[#d4af37]/55 bg-gradient-to-br from-[#0a2618] via-[#0d3320] to-[#051a10] p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#d4af37]/25 pb-3.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-lg bg-[#d4af37] px-2.5 py-0.5 text-xs font-mono font-black text-[#051a10]">
                    {req.id}
                  </span>
                  <h4 className="text-base font-extrabold text-[#f4efe6]">
                    {isUr
                      ? `سرمایہ واپسی نوٹس کی مکمل تفصیل — ${req.userName}`
                      : `Full Capital Exit Inspection — ${req.userName}`}
                  </h4>
                </div>
                <p className="text-xs text-[#f3df88]/75 mt-1 font-mono">
                  {isUr ? 'جمع کرانے کا وقت:' : 'Submitted:'}{' '}
                  {new Date(req.requestedAt).toLocaleString()} •{' '}
                  {isUr ? 'میچورٹی تاریخ:' : 'Maturity Date:'}{' '}
                  {new Date(req.noticeEndsAt).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNoticeId(null)}
                aria-label={isUr ? 'بند کریں' : 'Close inspector'}
                className="rounded-xl border border-[#d4af37]/35 bg-[#051a10] p-2 text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Investor Profile + Shed Details + Payout Account */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f3df88] font-bold uppercase text-[10px]">
                  <User className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>{isUr ? 'سرمایہ کار کی تفصیل' : 'Investor Details'}</span>
                </div>
                <div className="font-bold text-[#f4efe6] text-sm">{req.userName}</div>
                <div className="font-mono text-[11px] text-[#f4efe6]/75 flex items-center gap-1.5">
                  <Mail className="h-3 w-3 text-[#d4af37]" />
                  <span className="truncate">{req.userEmail}</span>
                </div>
                <div className="font-mono text-[11px] text-[#f4efe6]/75 flex items-center gap-1.5">
                  <Phone className="h-3 w-3 text-[#d4af37]" />
                  <span>{req.userPhone || inspectedUser?.phone || req.payoutAccountNumber}</span>
                </div>
                <div className="font-mono text-[10px] text-[#f4efe6]/55">
                  User ID: {req.userId}
                </div>
                {inspectedUser && (
                  <div className="pt-1 border-t border-white/10 flex justify-between text-[11px] font-mono">
                    <span className="text-[#f4efe6]/60">{isUr ? 'والٹ بیلنس:' : 'Wallet:'}</span>
                    <span className="text-emerald-300 font-bold">
                      Rs. {(Number(inspectedUser.walletBalance) || 0).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f3df88] font-bold uppercase text-[10px]">
                  <Warehouse className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>{isUr ? 'شیڈز اور فعال فلاک' : 'Assigned Sheds & Active Flock'}</span>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-sm font-black text-emerald-300">
                  <Feather className="h-4 w-4 text-[#d4af37]" />
                  <span>
                    {activeHens.toLocaleString()} {isUr ? 'فعال مرغیاں' : 'Active Hens'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {shedEntries.length > 0 ? (
                    shedEntries.map(([sid, count]) => (
                      <span
                        key={sid}
                        className="rounded-lg bg-[#0a2618] border border-[#d4af37]/35 px-2 py-0.5 text-[10px] font-mono font-bold text-[#f3df88]"
                      >
                        {sid}: {count}h
                      </span>
                    ))
                  ) : fallbackSheds.length > 0 ? (
                    fallbackSheds.map((sid) => (
                      <span
                        key={sid}
                        className="rounded-lg bg-[#0a2618] border border-[#d4af37]/35 px-2 py-0.5 text-[10px] font-mono font-bold text-[#f3df88]"
                      >
                        {sid}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-[#f4efe6]/55">
                      {isUr ? 'شیڈ ڈیٹا دستیاب نہیں' : 'No shed assignment recorded'}
                    </span>
                  )}
                </div>
                <div className="pt-1 border-t border-white/10 flex justify-between text-[11px] font-mono">
                  <span className="text-[#f4efe6]/60">
                    {isUr ? 'نوٹس وقت سرمایہ:' : 'Active Capital at Req:'}
                  </span>
                  <span className="text-[#f3df88] font-bold">
                    Rs. {(Number(req.activeCapitalAtRequestPkr) || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[#f3df88] font-bold uppercase text-[10px]">
                  <CreditCard className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>{isUr ? 'ذاتی ادائیگی اکاؤنٹ' : 'Personal Payout Account'}</span>
                </div>
                <div className="font-bold text-[#f4efe6] text-sm">
                  {req.payoutGateway}
                  {req.payoutBankName ? ` (${req.payoutBankName})` : ''}
                </div>
                <div className="font-mono text-xs text-[#f3df88] font-bold">
                  {req.payoutAccountNumber}
                </div>
                <div className="text-[11px] text-[#f4efe6]/80">
                  {isUr ? 'اکاؤنٹ ٹائٹل:' : 'Title:'} {req.payoutAccountTitle}
                </div>
                <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#f4efe6]/60 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#d4af37]" />
                    {isUr ? 'باقی دن:' : 'Days Left:'}
                  </span>
                  <span className="text-amber-300 font-black">
                    {schedule.isMaturedForSettlement
                      ? isUr
                        ? 'میچور (0 دن)'
                        : '0d (Matured)'
                      : `${schedule.daysRemaining}d`}
                  </span>
                </div>
              </div>
            </div>

            {req.userNote && (
              <div className="rounded-xl border border-[#d4af37]/20 bg-[#051a10]/70 px-3.5 py-2.5 text-xs text-[#f4efe6]/80">
                <span className="font-bold text-[#f3df88] mr-1.5">
                  {isUr ? 'صارف کا نوٹ:' : 'Investor Note:'}
                </span>
                {req.userNote}
              </div>
            )}

            {/* Settlement Controls */}
            {isOpen ? (
              <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/20 p-3">
                    <span className="text-[10px] text-[#f4efe6]/60 block">
                      {isUr ? 'درخواست شدہ سرمایہ' : 'Requested Capital'}
                    </span>
                    <span className="text-sm font-black text-[#d4af37]">
                      Rs. {req.requestedCapitalPkr.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/20 p-3">
                    <span className="text-[10px] text-[#f4efe6]/60 block">
                      {isUr ? 'P&L ایڈجسٹمنٹ (+/-)' : 'Notice P&L Adjustment'}
                    </span>
                    <span
                      className={`text-sm font-black ${
                        effectiveAdj < 0 ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {effectiveAdj >= 0 ? '+' : ''}Rs. {effectiveAdj.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#0a2618] border border-emerald-500/30 p-3">
                    <span className="text-[10px] text-[#f4efe6]/60 block">
                      {isUr ? 'حتمی ادائیگی رقم' : 'Final Settlement Payout'}
                    </span>
                    <span className="text-sm font-black text-emerald-300">
                      Rs. {previewSettlement.finalSettlementPkr.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
                      {isUr ? 'نوٹس مدت کا P&L ایڈجسٹمنٹ (+/- PKR)' : 'Notice Period P&L Adjustment (+/- PKR)'}
                    </label>
                    <input
                      type="number"
                      value={pnlOverrides[req.id] ?? String(req.cumulativePnLAdjustmentDuringNoticePkr || 0)}
                      onChange={(e) =>
                        setPnlOverrides((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
                      {isUr ? 'ایڈمن سیٹلمنٹ نوٹ / حوالہ' : 'Admin Settlement Reference / Note'}
                    </label>
                    <input
                      type="text"
                      value={adminNotes[req.id] || ''}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder={
                        isUr ? 'مثلاً بینک / ایزی پیسہ حوالہ نمبر' : 'e.g. Bank / Easypaisa payout TRX ref'
                      }
                      className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                    />
                  </div>
                </div>

                {!schedule.isMaturedForSettlement && (
                  <label className="flex items-center gap-2 text-[11px] text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!earlyOverrides[req.id]}
                      onChange={(e) =>
                        setEarlyOverrides((prev) => ({ ...prev, [req.id]: e.target.checked }))
                      }
                      className="accent-[#d4af37]"
                    />
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isUr
                        ? 'ایڈمن اوور رائیڈ: 2 ماہ کی میچورٹی تاریخ سے پہلے سیٹلمنٹ مکمل کرنے کی اجازت دیں'
                        : 'Admin override: allow marking settlement completed before 2-month maturity date'}
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSettle(req)}
                    disabled={locked || (!schedule.isMaturedForSettlement && !earlyOverrides[req.id])}
                    className="admin-btn-primary text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {locked ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wallet className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isUr
                        ? `سیٹلمنٹ مکمل نشان زد کریں (Rs. ${previewSettlement.finalSettlementPkr.toLocaleString()})`
                        : `Mark Settlement Completed (Rs. ${previewSettlement.finalSettlementPkr.toLocaleString()})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCancel(req)}
                    disabled={locked}
                    className="admin-btn-danger text-xs font-bold disabled:opacity-50"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>{isUr ? 'نوٹس منسوخ کریں' : 'Cancel Notice'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#051a10]/70 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#f4efe6]/75">
                  {req.status === 'settled'
                    ? isUr
                      ? `مکمل سیٹل شدہ رقم: Rs. ${(req.finalSettlementPkr ?? req.requestedCapitalPkr).toLocaleString()} (${req.settledAt ? new Date(req.settledAt).toLocaleString() : ''})`
                      : `Settled at Rs. ${(req.finalSettlementPkr ?? req.requestedCapitalPkr).toLocaleString()} on ${req.settledAt ? new Date(req.settledAt).toLocaleString() : ''}`
                    : isUr
                    ? `منسوخ شدہ: ${req.cancelledAt ? new Date(req.cancelledAt).toLocaleString() : ''}`
                    : `Cancelled on ${req.cancelledAt ? new Date(req.cancelledAt).toLocaleString() : ''}`}
                </span>
                {req.adminNote && (
                  <span className="font-mono text-[11px] text-[#f3df88]">
                    Note: {req.adminNote}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
