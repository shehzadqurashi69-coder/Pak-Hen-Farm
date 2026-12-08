import React, { useEffect, useMemo, useState } from 'react';
import {
  UserAccount,
  EggCollectionRecord,
  WithdrawalRequest,
  HenOrder,
  MudarabahPeriodRecord,
  CapitalExitRequest,
  DailyFarmRecord,
} from '../types/farm';
import { getPackageExpiryDetails, isPackageActive } from '../utils/farmRules';
import {
  buildUserTransparencySummary,
  calculateUserDailyCollectionFromFarmRecord,
} from '../utils/mudarabahRules';
import {
  apiGetUserWithdrawals,
  apiGetUserOrders,
  apiGetMudarabahPeriods,
  apiGetUserCapitalExits,
  apiGetLatestDailyFarmRecord,
  getFriendlyErrorMessage,
} from '../services/api';
import { MudarabahAgreementModal } from './MudarabahAgreementModal';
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
}

export const ProfitView: React.FC<ProfitViewProps> = ({
  user,
  collections,
  lang,
  onNavigate,
  onUserUpdated,
}) => {
  const isUr = lang === 'ur';
  const now = new Date();

  const [ledgerTab, setLedgerTab] = useState<'pnl' | 'withdrawals' | 'transactions'>('pnl');
  const [showAgreementModal, setShowAgreementModal] = useState(false);

  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [orders, setOrders] = useState<HenOrder[]>([]);
  const [mudarabahPeriods, setMudarabahPeriods] = useState<MudarabahPeriodRecord[]>([]);
  const [capitalExits, setCapitalExits] = useState<CapitalExitRequest[]>([]);
  const [latestFarmRecord, setLatestFarmRecord] = useState<DailyFarmRecord | null>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  const loadTransparencyData = async (forceRefresh: boolean = false) => {
    if (!user?.id) return;
    setLoadingLedger(true);
    setLedgerError(null);
    try {
      const [wdRes, ordRes, periodRes, exitRes, latestRecRes] = await Promise.allSettled([
        apiGetUserWithdrawals(user.id, forceRefresh),
        apiGetUserOrders(user.id, forceRefresh),
        apiGetMudarabahPeriods(30, forceRefresh),
        apiGetUserCapitalExits(user.id, forceRefresh),
        apiGetLatestDailyFarmRecord(forceRefresh),
      ]);

      if (wdRes.status === 'fulfilled') setWithdrawals(wdRes.value || []);
      if (ordRes.status === 'fulfilled') setOrders(ordRes.value || []);
      if (periodRes.status === 'fulfilled') setMudarabahPeriods(periodRes.value || []);
      if (exitRes.status === 'fulfilled') setCapitalExits(exitRes.value || []);
      if (latestRecRes.status === 'fulfilled') setLatestFarmRecord(latestRecRes.value || null);
    } catch (err: any) {
      setLedgerError(getFriendlyErrorMessage(err, lang));
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    loadTransparencyData(false);
  }, [user?.id]);

  const allUserPackages = user.packages || [];
  const activePackages = allUserPackages.filter((p) => isPackageActive(p, now));
  const expiredPackages = allUserPackages.filter((p) => !isPackageActive(p, now));

  const summary = useMemo(
    () =>
      buildUserTransparencySummary(
        user,
        {
          collections,
          withdrawals,
          orders,
          mudarabahPeriods,
          capitalExits,
          latestFarmRecord,
        },
        now
      ),
    [user, collections, withdrawals, orders, mudarabahPeriods, capitalExits, latestFarmRecord]
  );

  const actualDailyShare = useMemo(
    () => calculateUserDailyCollectionFromFarmRecord(summary.activeHens, latestFarmRecord),
    [summary.activeHens, latestFarmRecord]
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
            onClick={() => loadTransparencyData(true)}
            disabled={loadingLedger}
            className="flex items-center gap-1.5 rounded-2xl border border-[#d4af37]/40 bg-[#051a10] px-3 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLedger ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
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
            </div>
            <div className="text-3xl sm:text-5xl font-black font-mono tracking-tight text-[#051a10]">
              Rs. {summary.activeCapitalPkr.toLocaleString()}{' '}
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
                {summary.activeHens.toLocaleString()} {isUr ? 'مرغیاں' : 'Hens'} •{' '}
                {summary.estimatedPoolSharePercent.toFixed(2)}%
              </span>
            </div>
            <div className="bg-[#051a10]/15 p-2.5 rounded-2xl border border-[#143d24]/20 text-center sm:text-right">
              <span className="text-[10px] font-bold uppercase text-[#143d24] block">
                {isUr ? 'تازہ فارم حصہ:' : 'Latest Farm Share:'}
              </span>
              <span className="text-base sm:text-lg font-black text-[#051a10] font-mono">
                {actualDailyShare.hasFarmRecord
                  ? `Rs. ${actualDailyShare.finalWalletCreditPkr.toLocaleString()} (${actualDailyShare.eggsShare} ${isUr ? 'انڈے' : 'Eggs'})`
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
            {summary.estimatedPoolSharePercent.toFixed(2)}%
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {summary.activeDurationDays} {isUr ? 'فعال دن' : 'Active Days'} •{' '}
            {isUr ? 'خالص سرمایہ:' : 'Net:'} Rs. {summary.netEffectiveCapitalPkr.toLocaleString()}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-emerald-300">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>{isUr ? 'کل حاصل منافع' : 'Cumulative Profits'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-emerald-300">
            +Rs. {(summary.totalDailyCollectionsProfitPkr + summary.totalMudarabahPeriodProfitPkr).toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {isUr ? 'والٹ بیلنس:' : 'Wallet:'} Rs. {summary.walletBalancePkr.toLocaleString()}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-300">
            <Wallet className="h-3.5 w-3.5" />
            <span>{isUr ? 'نکلوائی (ادا / زیرِ التواء)' : 'Withdrawals (Paid / Pend.)'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[#f3df88]">
            Rs. {summary.paidWithdrawalsPkr.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {summary.pendingWithdrawalsCount > 0
              ? `${isUr ? 'زیرِ التواء:' : 'Pending:'} Rs. ${summary.pendingWithdrawalsPkr.toLocaleString()}`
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
            Rs. {summary.capitalLossAdjustmentsPkr.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {summary.pendingCapitalExitsCount > 0
              ? `${isUr ? '2 ماہ ایگزٹ:' : '2-Mo Exit:'} Rs. ${summary.pendingCapitalExitsPkr.toLocaleString()}`
              : isUr
              ? 'کوئی سرمایہ ایگزٹ نوٹس نہیں'
              : 'No active exit notice'}
          </div>
        </div>
      </div>

      {ledgerError && (
        <div className="rounded-2xl border border-rose-500/45 bg-rose-950/75 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{ledgerError}</span>
        </div>
      )}

      {/* Existing "My Flock Packages" (90-Day Strict Validity) — Preserved */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-7 shadow-xl backdrop-blur-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
              <Feather className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#f4efe6]">
                {isUr ? 'میرے فلاک پیکجز (90 روزہ مقررہ مدت)' : 'My Flock Packages (90-Day Strict Validity)'}
              </h3>
              <p className="text-xs text-[#f4efe6]/60">
                {isUr
                  ? 'خریداری/ایکٹیویشن کی تاریخ سے 90 دن تک حقیقی فارم 50/50 مضاربہ میں شریک رہتے ہیں۔'
                  : 'Each package participates in actual 50/50 Mudarabah farm performance for strictly 90 days from activation.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold">
            {activePackages.length > 0 && (
              <span className="rounded-full bg-emerald-950/80 border border-emerald-500/50 px-3 py-1 text-emerald-300">
                {activePackages.length} {isUr ? 'فعال پیکج' : 'Active'}
              </span>
            )}
            {expiredPackages.length > 0 && (
              <span className="rounded-full bg-rose-950/80 border border-rose-500/60 px-3 py-1 text-rose-300">
                {expiredPackages.length} {isUr ? 'منقضی شدہ' : 'Expired'}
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
                      ? 'border-rose-500/50 bg-gradient-to-br from-rose-950/40 via-[#18070a] to-[#051a10] shadow-lg'
                      : 'border-[#d4af37]/35 bg-gradient-to-br from-[#051a10] to-[#0a2618] shadow-md'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-black text-[#f3df88]">
                          {pkg.hens} {isUr ? 'مرغیاں' : 'Hens'}
                        </span>
                        <span className="text-xs text-[#f4efe6]/70 font-mono">
                          (Rs. {(Number(pkg.purchasePrice) || pkg.hens * 1000).toLocaleString()})
                        </span>
                        <span className="px-2 py-0.5 rounded-md border border-[#d4af37]/40 bg-[#d4af37]/15 text-[#f3df88] font-mono font-bold text-[10px]">
                          {pkg.shedId || 'Shed-101'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#f4efe6]/50 mt-0.5">
                        {isUr ? 'ایکٹیویشن تاریخ:' : 'Activated:'}{' '}
                        {details.purchaseDate.toLocaleDateString(isUr ? 'ur-PK' : 'en-US')}
                      </div>
                    </div>

                    <div>
                      {details.isExpired ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-950 text-rose-300 border border-rose-500/60 inline-flex items-center gap-1 shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
                          <span>{isUr ? 'پیکج ختم ہو گیا' : 'Package Expired'}</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-950 text-emerald-300 border border-emerald-500/60 inline-flex items-center gap-1 shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                          <span>{isUr ? 'فعال (90 دن)' : 'Active (90 Days)'}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#f4efe6]/60">
                        {details.isExpired ? (isUr ? 'منقضی تاریخ:' : 'Expired on:') : isUr ? 'آخری تاریخ:' : 'Valid until:'}
                      </span>
                      <span className={`font-mono font-bold ${details.isExpired ? 'text-rose-400' : 'text-amber-300'}`}>
                        {details.expiryDate.toLocaleDateString(isUr ? 'ur-PK' : 'en-US')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#f4efe6]/60">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#d4af37]" />
                          <span>{isUr ? '90 روزہ میعاد کی پیشرفت' : '90-Day Validity Progress'}</span>
                        </span>
                        <span className="font-mono font-bold">
                          {details.isExpired
                            ? isUr
                              ? '90/90 دن (100%)'
                              : '90/90 Days (100%)'
                            : `${details.daysElapsed}/90 Days (${details.daysRemaining}d left)`}
                        </span>
                      </div>

                      <div className="w-full h-2 rounded-full bg-black/60 overflow-hidden border border-white/5">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            details.isExpired
                              ? 'bg-rose-500'
                              : details.percentElapsed > 80
                              ? 'bg-amber-400'
                              : 'bg-gradient-to-r from-emerald-400 to-[#d4af37]'
                          }`}
                          style={{ width: `${details.percentElapsed}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-1.5">
                      {details.isExpired ? (
                        <div className="space-y-2">
                          <p className="text-[11px] text-rose-300/90 leading-tight">
                            {isUr
                              ? '⚠️ اس پیکج کی 90 روزہ میعاد مکمل ہو چکی ہے۔ دوبارہ شمولیت کے لیے تجدید کریں۔'
                              : '⚠️ 90-day validity completed. Daily participation for this package has stopped.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => onNavigate('packages')}
                            className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-[#d4af37] to-amber-600 text-[#051a10] font-black text-xs hover:brightness-110 active:scale-95 transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{isUr ? 'پیکج کی تجدید کریں / نیا خریدیں' : 'Renew / Buy New Package'}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-xs text-emerald-300 font-bold bg-emerald-950/40 p-2 rounded-xl border border-emerald-500/20">
                          <span>{isUr ? 'مضاربہ بنیاد:' : 'Mudarabah Basis:'}</span>
                          <span className="font-mono">
                            {pkg.hens} {isUr ? 'مرغیاں • 50/50 حقیقی کارکردگی' : 'Hens • 50/50 Actual P&L'}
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

              {collections.length === 0 ? (
                <p className="text-xs text-[#f4efe6]/50 text-center py-6 rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/50">
                  {isUr ? 'ابھی تک کوئی کلیکشن ریکارڈ نہیں ملا۔' : 'No egg collection records found yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {collections.slice(0, 20).map((col) => (
                    <div
                      key={col.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-bold text-[#f3df88]">
                            +{col.eggsCollected} {isUr ? 'انڈے' : 'Eggs'} (+Rs. {(col.cashEarned || 0).toLocaleString()})
                          </span>
                          {col.mudarabahBasis === 'actual_farm_record' && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 text-emerald-300 border border-emerald-500/35 text-[10px] font-bold">
                              50/50 Mudarabah ({col.dailyFarmRecordDate || col.date})
                            </span>
                          )}
                          {col.shedLossDeduction && col.shedLossDeduction > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                              -Rs. {col.shedLossDeduction.toLocaleString()} {isUr ? 'نقصان حصہ' : 'Loss Share'}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-[#f4efe6]/50">
                          {new Date(col.timestamp).toLocaleString(isUr ? 'ur-PK' : 'en-US')} • {col.hensCount}{' '}
                          {isUr ? 'مرغیاں' : 'Hens'}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold font-mono ${
                          col.farmOutcome === 'loss' ? 'text-amber-300' : 'text-emerald-400'
                        }`}
                      >
                        {col.farmOutcome === 'loss'
                          ? isUr
                            ? 'نقصان دن (Rs. 0 کریڈٹ)'
                            : 'Loss Day (Rs. 0 Credit)'
                          : isUr
                          ? 'والٹ میں شامل ✓'
                          : 'Credited to Wallet ✓'}
                      </span>
                    </div>
                  ))}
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
                        {w.easypaisaTitle} • {w.easypaisaNumber} •{' '}
                        {new Date(w.requestedAt).toLocaleDateString(isUr ? 'ur-PK' : 'en-US')}
                      </div>
                    </div>
                    <span
                      className={`self-start sm:self-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                        w.status === 'paid'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                          : w.status === 'rejected'
                          ? 'bg-rose-950 text-rose-300 border border-rose-500/40'
                          : 'bg-amber-950 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {w.status}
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
                  {capitalExits.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-sky-500/25 bg-[#051a10]/75 p-3.5 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#f4efe6] font-mono">
                          Rs. {(Number(ex.requestedCapitalPkr) || 0).toLocaleString()}{' '}
                          <span className="text-sky-300 text-[11px] font-sans">
                            ({isUr ? 'تکمیل:' : 'Notice Ends:'} {(ex.noticeEndsAt || '').slice(0, 10)})
                          </span>
                        </div>
                        <div className="text-[11px] text-[#f4efe6]/60">
                          {ex.payoutGateway} • {ex.payoutAccountNumber}
                          {ex.finalSettlementPkr !== undefined && (
                            <> • {isUr ? 'حتمی ادائیگی:' : 'Settled:'} Rs. {ex.finalSettlementPkr.toLocaleString()}</>
                          )}
                        </div>
                      </div>
                      <span
                        className={`self-start sm:self-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          ex.status === 'settled'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                            : ex.status === 'cancelled'
                            ? 'bg-rose-950 text-rose-300 border border-rose-500/40'
                            : 'bg-sky-950 text-sky-300 border border-sky-500/40'
                        }`}
                      >
                        {ex.status}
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
            {summary.unifiedTransactions.length === 0 ? (
              <p className="text-xs text-[#f4efe6]/50 text-center py-6 rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/50">
                {isUr ? 'ابھی تک کوئی ٹرانزیکشن ریکارڈ موجود نہیں۔' : 'No transaction history recorded yet.'}
              </p>
            ) : (
              summary.unifiedTransactions.slice(0, 40).map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/75 p-3.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#f4efe6]">
                      {isUr ? tx.titleUr : tx.titleEn}
                    </div>
                    <div className="text-[11px] text-[#f4efe6]/60">
                      {isUr ? tx.subtitleUr : tx.subtitleEn} •{' '}
                      {tx.timestamp
                        ? new Date(tx.timestamp).toLocaleDateString(isUr ? 'ur-PK' : 'en-US')
                        : '—'}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:justify-end">
                    <span
                      className={`font-mono font-black ${
                        tx.amountPkr > 0
                          ? 'text-emerald-300'
                          : tx.amountPkr < 0
                          ? 'text-amber-300'
                          : 'text-[#f4efe6]/70'
                      }`}
                    >
                      {tx.amountPkr > 0 ? '+' : tx.amountPkr < 0 ? '-' : ''}Rs.{' '}
                      {Math.abs(tx.amountPkr).toLocaleString()}
                    </span>
                    <span className="rounded-md border border-[#d4af37]/25 bg-[#0a2618] px-2 py-0.5 text-[10px] font-bold uppercase text-[#f3df88]">
                      {tx.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Mudarabah Agreement Modal */}
      <MudarabahAgreementModal
        isOpen={showAgreementModal}
        onClose={() => setShowAgreementModal(false)}
        user={user}
        lang={lang}
        onAccepted={(updatedUser) => {
          if (onUserUpdated) onUserUpdated(updatedUser);
        }}
      />
    </div>
  );
};
