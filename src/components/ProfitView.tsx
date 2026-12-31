import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  UserAccount,
  EggCollectionRecord,
  WithdrawalRequest,
  HenOrder,
  MudarabahPeriodRecord,
  CapitalExitRequest,
  DailyFarmRecord,
  PurchasedPackage,
} from '../types/farm';
import { getPackageExpiryDetails, isPackageActive } from '../utils/farmRules';
import {
  buildUserTransparencySummary,
  getUserAssignedShedIds,
  filterDailyFarmRecordsForUserSheds,
  resolveUserLatestFarmShare,
} from '../utils/mudarabahRules';
import {
  apiGetUserWithdrawals,
  apiGetUserOrders,
  apiGetMudarabahPeriods,
  apiGetUserCapitalExits,
  apiGetDailyFarmRecords,
  getFriendlyErrorMessage,
} from '../services/api';
import { MudarabahAgreementModal } from './MudarabahAgreementModal';
import { YieldChart } from './YieldChart';
import { ViewErrorBoundary } from './ViewErrorBoundary';
import { WalletSyncStatus, formatWalletBalanceDisplay } from '../utils/liveBalance';
import { safeArray, safeDateString, safeDateTimeString, safeFixed, safeMoney, safeNumber } from '../utils/safeFormat';
import {
  ArrowLeft,
  Egg,
  Feather,
  Clock,
  RefreshCw,
  PlusCircle,
  Scale,
  Wallet,
  CheckCircle2,
  FileCheck2,
  ArrowDownRight,
  CalendarClock,
  ReceiptText,
  TrendingUp,
  TrendingDown,
  AlertCircle,
} from 'lucide-react';

interface ProfitViewProps {
  user: UserAccount;
  collections: EggCollectionRecord[];
  lang: 'en' | 'ur';
  onNavigate: (screen: string) => void;
  onUserUpdated?: (updatedUser: UserAccount) => void;
  walletSyncStatus?: WalletSyncStatus;
  isRefreshingBalance?: boolean;
  onRefreshBalance?: () => Promise<void>;
}

export const ProfitView: React.FC<ProfitViewProps> = ({
  user,
  collections,
  lang,
  onNavigate,
  onUserUpdated,
  walletSyncStatus = 'synced',
  isRefreshingBalance = false,
  onRefreshBalance,
}) => {
  const isUr = lang === 'ur';
  const now = useMemo(() => new Date(), []);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const balanceDisplay = formatWalletBalanceDisplay({
    balance: safeNumber(user?.walletBalance, 0),
    syncStatus: walletSyncStatus,
    lang,
  });

  const [ledgerTab, setLedgerTab] = useState<'pnl' | 'withdrawals' | 'transactions'>('pnl');
  const [showAgreementModal, setShowAgreementModal] = useState(false);

  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [orders, setOrders] = useState<HenOrder[]>([]);
  const [mudarabahPeriods, setMudarabahPeriods] = useState<MudarabahPeriodRecord[]>([]);
  const [capitalExits, setCapitalExits] = useState<CapitalExitRequest[]>([]);
  const [allDailyFarmRecords, setAllDailyFarmRecords] = useState<DailyFarmRecord[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  const loadTransparencyData = async (forceRefresh: boolean = false) => {
    if (!user?.id) return;
    setLoadingLedger(true);
    setLedgerError(null);
    try {
      const [wdRes, ordRes, periodRes, exitRes, recordsRes] = await Promise.allSettled([
        apiGetUserWithdrawals(user.id, forceRefresh),
        apiGetUserOrders(user.id, forceRefresh),
        apiGetMudarabahPeriods(30, forceRefresh),
        apiGetUserCapitalExits(user.id, forceRefresh),
        apiGetDailyFarmRecords(45, forceRefresh),
      ]);

      if (!isMountedRef.current) return;
      if (wdRes.status === 'fulfilled') setWithdrawals(safeArray<WithdrawalRequest>(wdRes.value));
      if (ordRes.status === 'fulfilled') setOrders(safeArray<HenOrder>(ordRes.value));
      if (periodRes.status === 'fulfilled') setMudarabahPeriods(safeArray<MudarabahPeriodRecord>(periodRes.value));
      if (exitRes.status === 'fulfilled') setCapitalExits(safeArray<CapitalExitRequest>(exitRes.value));
      if (recordsRes.status === 'fulfilled') setAllDailyFarmRecords(safeArray<DailyFarmRecord>(recordsRes.value));
    } catch (err: any) {
      if (isMountedRef.current) {
        setLedgerError(getFriendlyErrorMessage(err, lang));
      }
    } finally {
      if (isMountedRef.current) {
        setLoadingLedger(false);
      }
    }
  };

  useEffect(() => {
    void loadTransparencyData(false);
  }, [user?.id]);

  const safeCollections = useMemo(() => safeArray<EggCollectionRecord>(collections), [collections]);
  const allUserPackages = safeArray<PurchasedPackage>(user?.packages);
  const activePackages = allUserPackages.filter((p) => isPackageActive(p, now));
  const closedPackages = allUserPackages.filter((p) => !isPackageActive(p, now));
  const assignedShedIds = useMemo(() => safeArray<string>(getUserAssignedShedIds(user, now)), [user, now]);
  const latestFarmRecord = useMemo(() => {
    const filtered = safeArray<DailyFarmRecord>(filterDailyFarmRecordsForUserSheds(allDailyFarmRecords, assignedShedIds));
    return filtered[0] || null;
  }, [allDailyFarmRecords, assignedShedIds]);

  const summary = useMemo(
    () =>
      buildUserTransparencySummary(
        user,
        {
          collections: safeCollections,
          withdrawals,
          orders,
          mudarabahPeriods,
          capitalExits,
          latestFarmRecord,
        },
        now
      ),
    [user, safeCollections, withdrawals, orders, mudarabahPeriods, capitalExits, latestFarmRecord, now]
  );

  const latestShare = useMemo(
    () => resolveUserLatestFarmShare(user, safeCollections, allDailyFarmRecords, now),
    [user, safeCollections, allDailyFarmRecords, now]
  );

  return (
    <div className="space-y-6 animate-in fade-in max-w-5xl mx-auto pb-12">
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2 rounded-2xl border border-[#d4af37]/40 bg-[#051a10] px-4 py-2 text-xs font-bold text-[#f3df88] hover:bg-[#0a2618] hover:border-[#d4af37] transition-all cursor-pointer shadow-md"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isUr ? 'ڈیش بورڈ پر واپس جائیں' : 'Back to Dashboard'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAgreementModal(true)}
            className={`flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
              summary.agreementAccepted
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-950/90'
                : 'border-[#d4af37]/60 bg-[#0a2618] text-[#f3df88] hover:border-[#d4af37]'
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            <span>
              {summary.agreementAccepted
                ? isUr
                  ? 'مضاربہ معاہدہ قبول شدہ ✓'
                  : 'Mudarabah Agreement ✓'
                : isUr
                ? '50/50 مضاربہ معاہدہ دیکھیں'
                : 'View Mudarabah Agreement'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              loadTransparencyData(true);
              if (onRefreshBalance) onRefreshBalance();
            }}
            disabled={loadingLedger || isRefreshingBalance}
            className="flex items-center gap-1.5 rounded-2xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLedger || isRefreshingBalance ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'بیلنس و لیجر ریفریش' : 'Refresh Balance'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('packages')}
            className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-[#d4af37] px-4 py-2 text-xs font-black text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-[#d4af37]/25"
          >
            <PlusCircle className="h-4 w-4" />
            <span>{isUr ? 'نیا پیکج خریدیں' : 'Buy New Package'}</span>
          </button>
        </div>
      </div>

      {/* Hero Overview: Investor Capital, Weightage & Transparency Summary */}
      <div className="rounded-3xl border-2 border-[#fff2b2] bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] p-6 sm:p-8 shadow-2xl text-[#051a10]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-xs font-black uppercase tracking-wider text-[#143d24]">
                {isUr ? 'میرا مضاربہ سرمایہ اور شفافیت لیجر' : 'My Mudarabah Capital & Transparency Ledger'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#051a10] text-[#f3df88] text-[10px] font-mono font-bold">
                50/50 SHARIAH MUDARABAH
              </span>
              {assignedShedIds.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#143d24] text-[#f3df88] text-[10px] font-mono font-bold">
                  {isUr ? 'شیڈ:' : 'Shed Scope:'} {assignedShedIds.join(', ')}
                </span>
              )}
            </div>
            <div className="text-3xl sm:text-5xl font-black font-mono tracking-tight text-[#051a10]">
              Rs. {safeMoney(summary?.activeCapitalPkr)}{' '}
              <span className="text-sm sm:text-lg font-bold text-[#143d24]">
                {isUr ? 'فعال سرمایہ' : 'Active Capital'}
              </span>
            </div>
            <p className="text-xs text-[#143d24] font-bold mt-1">
              {isUr
                ? 'حقیقی فارم کارکردگی اور 50/50 مضاربہ نفع و نقصان شراکت داری (کوئی مقررہ یا گارنٹی شدہ منافع نہیں)'
                : 'Based on Actual Farm Performance • 50/50 Mudarabah Profit & Loss Sharing (No Guaranteed Fixed Return)'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-1 gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#143d24]/20">
            <div className="bg-[#051a10]/15 p-2.5 rounded-2xl border border-[#143d24]/20 text-center sm:text-right">
              <span className="text-[10px] font-bold uppercase text-[#143d24] block">
                {isUr ? 'فعال مرغیاں / پول حصہ:' : 'Active Flock / Pool Share:'}
              </span>
              <span className="text-base sm:text-lg font-black text-[#051a10]">
                {safeMoney(summary?.activeHens)} {isUr ? 'مرغیاں' : 'Hens'} •{' '}
                {safeFixed(summary?.estimatedPoolSharePercent, 2)}%
              </span>
            </div>
            <div className="bg-[#051a10]/15 p-2.5 rounded-2xl border border-[#143d24]/20 text-center sm:text-right">
              <span className="text-[10px] font-bold uppercase text-[#143d24] block">
                {isUr ? 'تازہ فارم حصہ' : 'Latest Farm Share'}
                {latestShare?.hasEntry && latestShare?.date ? ` (${latestShare.date})` : ''}:
              </span>
              <span className="text-base sm:text-lg font-black text-[#051a10] font-mono">
                {latestShare?.hasEntry
                  ? latestShare?.outcome === 'loss' && safeNumber(latestShare?.walletCreditPkr, 0) === 0
                    ? `Rs. 0 (${isUr ? 'نقصان دن' : 'Loss Day'})`
                    : `Rs. ${safeMoney(latestShare?.walletCreditPkr)} (${safeNumber(latestShare?.eggsShare, 0)} ${isUr ? 'انڈے' : 'Eggs'})`
                  : isUr
                  ? 'رپورٹ زیرِ انتظار'
                  : 'Pending Report'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Transparency Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#f3df88]">
            <Scale className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>{isUr ? 'میرا پول حصہ / مدت' : 'Share & Active Duration'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[#f4efe6]">
            {safeFixed(summary?.estimatedPoolSharePercent, 2)}%
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {safeNumber(summary?.activeDurationDays, 0)} {isUr ? 'فعال دن' : 'Active Days'} •{' '}
            {isUr ? 'خالص سرمایہ:' : 'Net:'} Rs. {safeMoney(summary?.netEffectiveCapitalPkr)}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-emerald-300">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>{isUr ? 'کل حاصل منافع' : 'Cumulative Profits'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-emerald-300">
            +Rs. {safeMoney(safeNumber(summary?.totalDailyCollectionsProfitPkr, 0) + safeNumber(summary?.totalMudarabahPeriodProfitPkr, 0))}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {isUr ? 'والٹ بیلنس:' : 'Wallet:'}{' '}
            <span
              className={
                balanceDisplay.isNegative || balanceDisplay.isError
                  ? 'text-rose-300 font-bold font-mono'
                  : balanceDisplay.isSyncing
                  ? 'text-[#f3df88] font-bold'
                  : 'font-mono'
              }
            >
              {balanceDisplay.text}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-300">
            <Wallet className="h-3.5 w-3.5" />
            <span>{isUr ? 'نکلوائی (ادا / زیرِ التواء)' : 'Withdrawals (Paid / Pend.)'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[#f3df88]">
            Rs. {safeMoney(summary?.paidWithdrawalsPkr)}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {safeNumber(summary?.pendingWithdrawalsCount, 0) > 0
              ? `${isUr ? 'زیرِ التواء:' : 'Pending:'} Rs. ${safeMoney(summary?.pendingWithdrawalsPkr)}`
              : isUr
              ? 'کوئی زیرِ التواء نکلوائی نہیں'
              : '0 pending requests'}
          </div>
        </div>

        <div className="rounded-2xl border border-rose-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-rose-300">
            <TrendingDown className="h-3.5 w-3.5" />
            <span>{isUr ? 'سرمایہ نقصان / ایگزٹ' : 'Loss Adj. / Capital Exit'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-rose-300">
            Rs. {safeMoney(summary?.capitalLossAdjustmentsPkr)}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {safeNumber(summary?.pendingCapitalExitsCount, 0) > 0
              ? `${isUr ? '2 ماہ ایگزٹ:' : '2-Mo Exit:'} Rs. ${safeMoney(summary?.pendingCapitalExitsPkr)}`
              : isUr
              ? 'کوئی سرمایہ ایگزٹ نوٹس نہیں'
              : 'No active exit notice'}
          </div>
        </div>
      </div>

      {/* Date-Wise Daily Profit & Performance Graph (Strictly Shed-Filtered) */}
      <ViewErrorBoundary viewName="Performance Chart" lang={lang} compact>
        <YieldChart collections={safeCollections} assignedShedIds={assignedShedIds} lang={lang} />
      </ViewErrorBoundary>

      {ledgerError && (
        <div className="rounded-2xl border border-rose-500/45 bg-rose-950/75 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{ledgerError}</span>
        </div>
      )}

      {/* My Flock Packages (Ongoing Mudarabah — No 90-Day Expiry) */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-7 shadow-xl backdrop-blur-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
              <Feather className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#f4efe6]">
                {isUr ? 'میرے فلاک پیکجز (مسلسل مضاربہ)' : 'My Flock Packages (Ongoing Mudarabah)'}
              </h3>
              <p className="text-xs text-[#f4efe6]/60">
                {isUr
                  ? 'آپ کے فعال پیکجز بغیر کسی مقررہ میعاد کے مسلسل 50/50 شرعی مضاربہ میں شریک رہتے ہیں اور ایڈمن کے یومیہ اندراج پر خودکار والٹ میں کریڈٹ ہوتے ہیں۔'
                  : 'Your active flock packages participate in ongoing 50/50 Shariah Mudarabah with no fixed expiry. Daily shares auto-credit directly to your wallet on Admin farm entry.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            {activePackages.length > 0 && (
              <span className="rounded-full bg-emerald-950/80 border border-emerald-500/50 px-3 py-1 text-emerald-300">
                {activePackages.length} {isUr ? 'فعال پیکج' : 'Active'}
              </span>
            )}
            {closedPackages.length > 0 && (
              <span className="rounded-full bg-stone-900/80 border border-stone-500/50 px-3 py-1 text-stone-300">
                {closedPackages.length} {isUr ? 'بند شدہ' : 'Closed'}
              </span>
            )}
          </div>
        </div>

        {allUserPackages.length === 0 ? (
          <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/60 p-8 text-center text-xs text-[#f4efe6]/60 space-y-3">
            <Feather className="h-8 w-8 text-[#d4af37]/50 mx-auto" />
            <p>{isUr ? 'آپ کے پاس ابھی کوئی فلاک پیکج نہیں ہے۔' : 'You do not have any flock packages yet.'}</p>
            <button
              type="button"
              onClick={() => onNavigate('packages')}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-[#d4af37] px-4 py-2 text-xs font-bold text-[#051a10] hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-md"
            >
              <PlusCircle className="h-4 w-4" />
              <span>{isUr ? 'پہلا پیکج منتخب کریں' : 'Choose Your First Flock Package'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {allUserPackages.map((pkg) => {
              const details = getPackageExpiryDetails(pkg, now);
              return (
                <div
                  key={pkg.id}
                  className={`relative overflow-hidden rounded-2xl p-4 sm:p-5 border transition-all ${
                    details.isExpired
                      ? 'border-stone-600/50 bg-gradient-to-br from-stone-950/60 via-[#0d1812] to-[#051a10] shadow-md'
                      : 'border-[#d4af37]/35 bg-gradient-to-br from-[#051a10] to-[#0a2618] shadow-md'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-black text-[#f3df88]">
                          {safeNumber(pkg?.hens, 0)} {isUr ? 'مرغیاں' : 'Hens'}
                        </span>
                        <span className="text-xs text-[#f4efe6]/70 font-mono">
                          (Rs. {safeMoney(safeNumber(pkg?.purchasePrice, safeNumber(pkg?.hens, 0) * 1000))})
                        </span>
                        <span className="px-2 py-0.5 rounded-md border border-[#d4af37]/40 bg-[#d4af37]/15 text-[#f3df88] font-mono font-bold text-[10px]">
                          {pkg?.shedId || 'Shed-101'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#f4efe6]/50 mt-0.5">
                        {isUr ? 'ایکٹیویشن تاریخ:' : 'Activated:'}{' '}
                        {safeDateString(details?.purchaseDate, isUr ? 'ur-PK' : 'en-US')}
                      </div>
                    </div>

                    <div>
                      {details.isExpired ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-stone-900 text-stone-300 border border-stone-600/60 inline-flex items-center gap-1 shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-stone-400"></span>
                          <span>{isUr ? 'بند شدہ' : 'Closed'}</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-950 text-emerald-300 border border-emerald-500/60 inline-flex items-center gap-1 shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                          <span>{isUr ? 'فعال (مسلسل)' : 'ACTIVE (ONGOING)'}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#f4efe6]/60 flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#d4af37]" />
                        <span>{isUr ? 'فعال دورانیہ:' : 'Active Duration:'}</span>
                      </span>
                      <span className="font-mono font-bold text-[#f3df88]">
                        {details.daysElapsed} {isUr ? 'دن (مسلسل — بغیر مقررہ میعاد)' : 'Days (Ongoing — No Fixed Expiry)'}
                      </span>
                    </div>

                    <div className="pt-1">
                      {details.isExpired ? (
                        <div className="flex items-center justify-between text-xs text-stone-300 bg-stone-900/50 p-2 rounded-xl border border-stone-700/40">
                          <span>{isUr ? 'حیثیت:' : 'Status:'}</span>
                          <span className="font-mono">{isUr ? 'سرمایہ تصفیہ مکمل' : 'Capital Settled / Closed'}</span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-xs text-emerald-300 font-bold bg-emerald-950/40 p-2 rounded-xl border border-emerald-500/20">
                          <span>{isUr ? 'مضاربہ بنیاد:' : 'Mudarabah Basis:'}</span>
                          <span className="font-mono">
                            {pkg.hens} {isUr ? 'مرغیاں • خودکار 50/50 کریڈٹ' : 'Hens • Auto 50/50 Credit'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tabbed User Transparency Ledger: P&L History | Withdrawals & Capital Exits | All Transactions */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-7 shadow-xl backdrop-blur-md space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2">
            <ReceiptText className="h-5 w-5 text-[#d4af37]" />
            <h3 className="text-base font-extrabold text-[#f4efe6]">
              {isUr ? 'شفافیت لیجر: نفع و نقصان، نکلوائی اور ٹرانزیکشنز' : 'Transparency Ledger: P&L, Withdrawals & Transactions'}
            </h3>
          </div>

          <div
            role="tablist"
            aria-label={isUr ? 'لیجر ٹیبز' : 'Transparency Ledger Tabs'}
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#d4af37]/30 bg-[#051a10] p-1 text-[11px] font-bold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'pnl'}
              onClick={() => setLedgerTab('pnl')}
              className={`rounded-lg px-2.5 py-1.5 transition-all cursor-pointer ${
                ledgerTab === 'pnl'
                  ? 'bg-[#d4af37] text-[#051a10]'
                  : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
              }`}
            >
              {isUr ? 'نفع و نقصان' : 'Profit & Loss'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'withdrawals'}
              onClick={() => setLedgerTab('withdrawals')}
              className={`rounded-lg px-2.5 py-1.5 transition-all cursor-pointer ${
                ledgerTab === 'withdrawals'
                  ? 'bg-[#d4af37] text-[#051a10]'
                  : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
              }`}
            >
              {isUr ? 'نکلوائی و ایگزٹ' : 'Withdrawals'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ledgerTab === 'transactions'}
              onClick={() => setLedgerTab('transactions')}
              className={`rounded-lg px-2.5 py-1.5 transition-all cursor-pointer ${
                ledgerTab === 'transactions'
                  ? 'bg-[#d4af37] text-[#051a10]'
                  : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
              }`}
            >
              {isUr ? 'تمام ٹرانزیکشنز' : 'All Transactions'}
            </button>
          </div>
        </div>

        {/* TAB 1: Profit & Loss History (Daily Egg Collections + 50/50 Mudarabah Periods) */}
        {ledgerTab === 'pnl' && (
          <div className="space-y-5">
            {/* Mudarabah Settled Period Allocations */}
            {summary.userPeriodHistory.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#f3df88] flex items-center gap-1.5">
                  <Scale className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>{isUr ? '50/50 مضاربہ دورانیہ سیٹلمنٹس' : '50/50 Mudarabah Period Settlements'}</span>
                </h4>
                <div className="space-y-2">
                  {summary.userPeriodHistory.map((entry) => (
                    <div
                      key={entry.periodId}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 p-3.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-[#f4efe6]">{entry.periodLabel}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                              entry.outcome === 'profit'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                                : entry.outcome === 'loss'
                                ? 'bg-rose-950 text-rose-300 border border-rose-500/40'
                                : 'bg-amber-950 text-amber-300 border border-amber-500/40'
                            }`}
                          >
                            {entry.outcome}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#f4efe6]/60 mt-0.5 font-mono">
                          {isUr ? 'سرمایہ:' : 'Capital:'} Rs. {entry.capitalPkr.toLocaleString()} •{' '}
                          {entry.activeDays}d • {isUr ? 'وزن:' : 'Weightage:'} {entry.sharePercent}%
                        </div>
                      </div>
                      <div className="text-right font-mono font-black">
                        {entry.netWalletChangePkr > 0 ? (
                          <span className="text-emerald-300">
                            +Rs. {entry.netWalletChangePkr.toLocaleString()}
                          </span>
                        ) : entry.netCapitalLossPkr > 0 ? (
                          <span className="text-rose-300">
                            -Rs. {entry.netCapitalLossPkr.toLocaleString()} ({isUr ? 'سرمایہ' : 'Capital'})
                          </span>
                        ) : (
                          <span className="text-amber-300">Rs. 0</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Daily Egg Collections */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#f3df88] flex items-center gap-1.5">
                <Egg className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>{isUr ? 'یومیہ انڈوں کی وصولی کا ریکارڈ' : 'Daily Egg Collection Records'}</span>
              </h4>

              {safeCollections.length === 0 ? (
                <p className="text-xs text-[#f4efe6]/50 text-center py-6 rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/50">
                  {isUr ? 'ابھی تک کوئی کلیکشن ریکارڈ نہیں ملا۔' : 'No egg collection records found yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {safeCollections.slice(0, 20).map((col, idx) => {
                    const walletDed = safeNumber(col?.walletDeductionPkr, 0);
                    const capDed = safeNumber(col?.capitalLossDeductionPkr, 0);
                    const shedLoss = safeNumber(col?.shedLossDeduction, 0);
                    const cashEarned = safeNumber(col?.cashEarned, 0);
                    const hensRed = safeNumber(col?.hensReduced, 0);
                    const isLossDay =
                      col?.farmOutcome === 'loss' ||
                      walletDed > 0 ||
                      capDed > 0;
                    const totalLoss = Math.max(shedLoss, walletDed + capDed);
                    return (
                      <div
                        key={col?.id || `pcol-${idx}`}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs ${
                          isLossDay
                            ? 'border-rose-500/35 bg-rose-950/20'
                            : 'border-[#d4af37]/20 bg-[#051a10]/70'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={`font-bold ${isLossDay ? 'text-rose-300' : 'text-[#f3df88]'}`}>
                              {isLossDay
                                ? `${safeNumber(col?.eggsCollected, 0)} ${isUr ? 'انڈے' : 'Eggs'} (-Rs. ${safeMoney(totalLoss)})`
                                : `+${safeNumber(col?.eggsCollected, 0)} ${isUr ? 'انڈے' : 'Eggs'} (+Rs. ${safeMoney(cashEarned)})`}
                            </span>
                            {col?.autoCredited && !isLossDay && (
                              <span className="px-2 py-0.5 rounded-full bg-[#d4af37]/20 text-[#f3df88] border border-[#d4af37]/40 text-[10px] font-bold">
                                {isUr ? 'خودکار کریڈٹ' : 'Auto-Credited'}
                              </span>
                            )}
                            {col?.shedId && (
                              <span className="px-2 py-0.5 rounded-md bg-[#0a2618] text-[#f3df88] border border-[#d4af37]/30 font-mono text-[10px] font-bold">
                                {col.shedId}
                              </span>
                            )}
                            {col?.mudarabahBasis === 'actual_farm_record' && (
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                                  isLossDay
                                    ? 'bg-rose-950/70 text-rose-200 border-rose-500/40'
                                    : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/35'
                                }`}
                              >
                                50/50 Mudarabah ({col?.dailyFarmRecordDate || col?.date || '—'})
                              </span>
                            )}
                            {walletDed > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-200 border border-rose-500/45 text-[10px] font-bold font-mono">
                                {isUr ? 'والٹ:' : 'Wallet:'} -Rs. {safeMoney(walletDed)}
                              </span>
                            )}
                            {capDed > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-950 text-amber-200 border border-amber-500/45 text-[10px] font-bold font-mono">
                                {isUr ? 'سرمایہ:' : 'Capital:'} -Rs. {safeMoney(capDed)}
                              </span>
                            )}
                            {hensRed > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-200 border border-rose-400/50 text-[10px] font-bold font-mono">
                                -{hensRed} {isUr ? 'مرغیاں' : 'Hens'}
                              </span>
                            )}
                            {!isLossDay && shedLoss > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                                -Rs. {safeMoney(shedLoss)} {isUr ? 'نقصان حصہ' : 'Loss Share'}
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-[#f4efe6]/50">
                            {safeDateTimeString(col?.timestamp, isUr ? 'ur-PK' : 'en-US')} • {safeNumber(col?.hensCount, 0)}{' '}
                            {isUr ? 'مرغیاں' : 'Hens'}
                            {typeof col?.walletBalanceAfterPkr === 'number' && isLossDay && (
                              <span className="ml-2 font-mono text-rose-300/80">
                                • {isUr ? 'والٹ بعد از کٹوتی:' : 'Wallet After:'}{' '}
                                {col.walletBalanceAfterPkr < 0
                                  ? `-Rs. ${safeMoney(Math.abs(col.walletBalanceAfterPkr))}`
                                  : `Rs. ${safeMoney(col.walletBalanceAfterPkr)}`}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold font-mono ${
                            isLossDay ? 'text-rose-300' : 'text-emerald-400'
                          }`}
                        >
                          {isLossDay
                            ? isUr
                              ? `نقصان دن (-Rs. ${totalLoss.toLocaleString()})`
                              : `Loss Day (-Rs. ${totalLoss.toLocaleString()})`
                            : isUr
                            ? 'والٹ میں شامل ✓'
                            : 'Credited to Wallet ✓'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Withdrawal Requests & 2-Month Capital Exits */}
        {ledgerTab === 'withdrawals' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#f3df88] flex items-center gap-1.5">
                <ArrowDownRight className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>{isUr ? 'منافع نکلوائی کی درخواستیں' : 'Profit Withdrawal Requests'}</span>
              </h4>
              <button
                type="button"
                onClick={() => onNavigate('withdraw')}
                className="text-xs font-bold text-[#f3df88] hover:underline cursor-pointer"
              >
                {isUr ? 'نئی درخواست دیں →' : 'New Request →'}
              </button>
            </div>

            {withdrawals.length === 0 ? (
              <p className="text-xs text-[#f4efe6]/50 text-center py-5 rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/50">
                {isUr ? 'کوئی منافع نکلوائی درخواست موجود نہیں۔' : 'No profit withdrawal requests submitted yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {withdrawals.slice(0, 20).map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#f4efe6] font-mono">
                        Rs. {(Number(w.amount) || 0).toLocaleString()}{' '}
                        <span className="text-[#f3df88] font-sans font-semibold">
                          ({isUr ? 'ذاتی پے آؤٹ اکاؤنٹ' : 'Personal Payout Account'})
                        </span>
                      </div>
                      <div className="text-[11px] text-[#f4efe6]/60">
                        {w?.easypaisaTitle || '—'} • {w?.easypaisaNumber || '—'} •{' '}
                        {safeDateString(w?.requestedAt, isUr ? 'ur-PK' : 'en-US')}
                      </div>
                    </div>
                    <span
                      className={`self-start sm:self-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                        w?.status === 'paid'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                          : w?.status === 'rejected'
                          ? 'bg-rose-950 text-rose-300 border border-rose-500/40'
                          : 'bg-amber-950 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {w?.status || 'pending'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* 2-Month Capital Exit Requests */}
            <div className="pt-2 border-t border-[#d4af37]/15 space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5" />
                <span>{isUr ? '2 ماہ سرمایہ واپسی نوٹس (Capital Exits)' : '2-Month Capital Exit Notices'}</span>
              </h4>
              {capitalExits.length === 0 ? (
                <p className="text-xs text-[#f4efe6]/50 text-center py-4 rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/50">
                  {isUr ? 'کوئی سرمایہ واپسی نوٹس فعال نہیں ہے۔' : 'No capital exit notices filed.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {capitalExits.map((ex, idx) => (
                    <div
                      key={ex?.id || `ex-${idx}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-sky-500/25 bg-[#051a10]/75 p-3.5 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#f4efe6] font-mono">
                          Rs. {safeMoney(ex?.requestedCapitalPkr)}{' '}
                          <span className="text-sky-300 text-[11px] font-sans">
                            ({isUr ? 'تکمیل:' : 'Notice Ends:'} {String(ex?.noticeEndsAt || '').slice(0, 10) || '—'})
                          </span>
                        </div>
                        <div className="text-[11px] text-[#f4efe6]/60">
                          {ex?.payoutGateway || '—'} • {ex?.payoutAccountNumber || '—'}
                          {ex?.finalSettlementPkr !== undefined && (
                            <> • {isUr ? 'حتمی ادائیگی:' : 'Settled:'} Rs. {safeMoney(ex?.finalSettlementPkr)}</>
                          )}
                        </div>
                      </div>
                      <span
                        className={`self-start sm:self-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          ex?.status === 'settled'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                            : ex?.status === 'cancelled'
                            ? 'bg-rose-950 text-rose-300 border border-rose-500/40'
                            : 'bg-sky-950 text-sky-300 border border-sky-500/40'
                        }`}
                      >
                        {ex?.status || 'notice_active'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Unified Chronological Transactions Ledger */}
        {ledgerTab === 'transactions' && (
          <div className="space-y-2.5">
            {safeArray(summary?.unifiedTransactions).length === 0 ? (
              <p className="text-xs text-[#f4efe6]/50 text-center py-6 rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/50">
                {isUr ? 'ابھی تک کوئی ٹرانزیکشن ریکارڈ موجود نہیں۔' : 'No transaction history recorded yet.'}
              </p>
            ) : (
              safeArray(summary?.unifiedTransactions).slice(0, 40).map((tx: any, idx: number) => (
                <div
                  key={tx?.id || `tx-${idx}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/75 p-3.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#f4efe6]">
                      {isUr ? tx?.titleUr : tx?.titleEn}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/60">
                      {isUr ? tx?.subtitleUr : tx?.subtitleEn} •{' '}
                      {safeDateString(tx?.timestamp, isUr ? 'ur-PK' : 'en-US')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:justify-end">
                    <span
                      className={`font-mono font-black ${
                        safeNumber(tx?.amountPkr, 0) > 0
                          ? 'text-emerald-300'
                          : safeNumber(tx?.amountPkr, 0) < 0
                          ? 'text-amber-300'
                          : 'text-[#f4efe6]/70'
                      }`}
                    >
                      {safeNumber(tx?.amountPkr, 0) > 0 ? '+' : safeNumber(tx?.amountPkr, 0) < 0 ? '-' : ''}Rs.{' '}
                      {safeMoney(Math.abs(safeNumber(tx?.amountPkr, 0)))}
                    </span>
                    <span className="rounded-md border border-[#d4af37]/25 bg-[#0a2618] px-2 py-0.5 text-[10px] font-bold uppercase text-[#f3df88]">
                      {tx?.status || '—'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Mudarabah Agreement Modal */}
      {showAgreementModal && (
        <ViewErrorBoundary
          viewName="Mudarabah Agreement"
          lang={lang}
          compact
          onBack={() => setShowAgreementModal(false)}
        >
          <MudarabahAgreementModal
            isOpen={showAgreementModal}
            onClose={() => setShowAgreementModal(false)}
            user={user}
            lang={lang}
            onAccepted={(updatedUser) => {
              if (onUserUpdated) onUserUpdated(updatedUser);
            }}
          />
        </ViewErrorBoundary>
      )}
    </div>
  );
};
