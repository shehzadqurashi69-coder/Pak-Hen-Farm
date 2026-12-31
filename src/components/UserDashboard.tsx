import React, { useState, useEffect } from 'react';
import { UserAccount, EggCollectionRecord, GlobalFarmStats, UserAlert, FarmShed, FarmBanner, DailyFarmRecord } from '../types/farm';
import {
  isUserLocked,
  INITIAL_SHEDS,
  calculateMedicalFee,
  isPackageActive,
  calculateActiveHens,
  getPackageExpiryDetails,
  syncUserPackagesExpiry,
  DEFAULT_BANNERS,
  getUserActiveHensByShed,
  calculateMultiShedCollectionYield,
  getShedCrackedEggsCount,
  aggregateGlobalStatsFromSheds,
  mergeAllSheds,
  SHED_CAPACITY,
} from '../utils/farmRules';
import {
  hasAcceptedCurrentMudarabahAgreement,
  getUserAssignedShedIds,
  filterShedsForUser,
  filterDailyFarmRecordsForUserSheds,
  resolveUserLatestFarmShare,
} from '../utils/mudarabahRules';
import { apiGetSheds, apiGetDailyFarmRecords, getFriendlyErrorMessage } from '../services/api';
import { WalletSyncStatus, formatWalletBalanceDisplay } from '../utils/liveBalance';
import {
  evaluateAgencyStatus,
  formatRemainingCycleDuration,
} from '../utils/agencyRules';
import { t } from '../utils/translations';
import { TrustBadge } from './TrustBadge';
import { BannerSlider } from './BannerSlider';
import { CollectEggCard } from './CollectEggCard';
import { YieldChart } from './YieldChart';
import { MedicalPaymentModal } from './MedicalPaymentModal';
import { MudarabahAgreementModal } from './MudarabahAgreementModal';
import {
  Wallet,
  Feather,
  Crown,
  TrendingUp,
  ArrowDownRight,
  PlusCircle,
  User,
  Gift,
  HelpCircle,
  FileText,
  Activity,
  ShieldCheck,
  Warehouse,
  HeartPulse,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Lock,
  ShieldAlert,
  Inbox,
  ArrowRight,
  RefreshCw,
  Clock,
  Scale,
  FileCheck2,
} from 'lucide-react';

interface UserDashboardProps {
  user: UserAccount;
  collections: EggCollectionRecord[];
  globalStats: GlobalFarmStats;
  alerts?: UserAlert[];
  onNavigate: (screen: string) => void;
  onCollectedEggs: (record: EggCollectionRecord, updatedUser: UserAccount) => void;
  onUserUpdated?: (updatedUser: UserAccount) => void;
  onRefreshDashboard?: () => Promise<void>;
  isRefreshingDashboard?: boolean;
  walletSyncStatus?: WalletSyncStatus;
  isRefreshingBalance?: boolean;
  walletSyncError?: string | null;
  onRefreshBalance?: () => Promise<void>;
  lang: 'en' | 'ur';
  unreadAlertsCount?: number;
  banners?: FarmBanner[];
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  user,
  collections,
  globalStats,
  alerts = [],
  onNavigate,
  onCollectedEggs,
  onUserUpdated,
  onRefreshDashboard,
  isRefreshingDashboard = false,
  walletSyncStatus = 'synced',
  isRefreshingBalance = false,
  walletSyncError = null,
  onRefreshBalance,
  lang,
  unreadAlertsCount = 0,
  banners = DEFAULT_BANNERS,
}) => {
  const strings = t[lang];
  const isUr = lang === 'ur';
  const balanceDisplay = formatWalletBalanceDisplay({
    balance: Number(user?.walletBalance) || 0,
    syncStatus: walletSyncStatus,
    lang,
  });

  // Ongoing Mudarabah active packages (no 90-day expiry cap):
  const now = new Date();
  const allUserPackages = Array.isArray(user?.packages) ? user.packages.filter(Boolean) : [];

  // Live active hens from ongoing active packages (preserves legacy activeHens when packages array is empty):
  const liveActiveHens = allUserPackages.length > 0
    ? calculateActiveHens(allUserPackages, now)
    : Math.max(0, Number(user?.activeHens) || 0);

  const userLocked = isUserLocked(user);

  // Cached one-time shed & daily farm records fetch (zero continuous onSnapshot listeners)
  const [sheds, setSheds] = useState<FarmShed[]>(INITIAL_SHEDS);
  const [dailyFarmRecords, setDailyFarmRecords] = useState<DailyFarmRecord[]>([]);
  const [activeMedicalAlert, setActiveMedicalAlert] = useState<UserAlert | null>(null);
  const [showAgreementModal, setShowAgreementModal] = useState(false);
  const [isRefreshingSheds, setIsRefreshingSheds] = useState(false);
  const agreementAccepted = hasAcceptedCurrentMudarabahAgreement(user);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertSuccess, setAlertSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    Promise.all([apiGetSheds(false), apiGetDailyFarmRecords(45, false)])
      .then(([cachedSheds, records]) => {
        if (!cancelled) {
          if (Array.isArray(cachedSheds) && cachedSheds.length > 0) {
            setSheds(cachedSheds);
          }
          setDailyFarmRecords(Array.isArray(records) ? records : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAlertError(getFriendlyErrorMessage(err, lang));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, lang]);

  const isRefreshing = isRefreshingDashboard || isRefreshingSheds;

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setAlertError(null);
    setAlertSuccess(null);
    setIsRefreshingSheds(true);
    try {
      const [freshSheds, freshFarmRecords] = await Promise.all([
        apiGetSheds(true),
        apiGetDailyFarmRecords(45, true),
        onRefreshDashboard ? onRefreshDashboard() : Promise.resolve(),
      ]);
      if (freshSheds && freshSheds.length > 0) {
        setSheds(freshSheds);
      }
      setDailyFarmRecords(freshFarmRecords || []);
    } catch (err: any) {
      setAlertError(getFriendlyErrorMessage(err, lang));
    } finally {
      setIsRefreshingSheds(false);
    }
  };

  // Extract strictly assigned shed numbers for this user (never leak unrelated sheds)
  const userHensByShed = getUserActiveHensByShed({ activeHens: liveActiveHens, packages: allUserPackages }, now);
  const assignedShedIds = getUserAssignedShedIds({ activeHens: liveActiveHens, packages: allUserPackages }, now);
  const primaryShedId = assignedShedIds[0] || null;

  // Filter Daily Farm Records strictly to sheds where this user holds active hens
  const userShedFarmRecords = filterDailyFarmRecordsForUserSheds(dailyFarmRecords, assignedShedIds);
  const latestFarmRecord = userShedFarmRecords[0] || null;

  // Unified Latest Farm Share strictly from most recent submitted entry date for user's shed(s)
  const latestShare = resolveUserLatestFarmShare(
    { activeHens: liveActiveHens, packages: allUserPackages },
    collections,
    dailyFarmRecords,
    now
  );
  const agencyEval = evaluateAgencyStatus(user, now.getTime());

  const userYieldPreview = calculateMultiShedCollectionYield(
    { activeHens: liveActiveHens, packages: allUserPackages },
    sheds,
    now
  );

  // Requirement 4: DIRECT SINGLE STICKY MEDICAL ALERT (Admin Triggered, No Duplicates)
  // Deduplicate: Find exactly ONE active sickness alert for the user
  const safeAlerts = Array.isArray(alerts) ? alerts : [];
  const activeSicknessAlert = safeAlerts.find(
    (a) => a && a.type === 'sickness' && !a.resolved && !a.medicalFeePaid
  );
  const hasUnpaidMedical = !!activeSicknessAlert;

  // Calculate dynamic medical fee with discounts: 1 Hen=200, 2-10=15% off, 11-100+=30% off
  const userHensForFee = Math.max(1, liveActiveHens || 1);
  const feeCalculation = calculateMedicalFee(userHensForFee);

  return (
    <div className="space-y-6 pb-12">
      {/* Prominently displayed Trust Badge + Targeted Dashboard Refresh Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex-1 min-w-0">
          <TrustBadge lang={lang} />
        </div>
        <div className="self-end sm:self-center flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAgreementModal(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold active:scale-95 transition-all cursor-pointer shadow-md ${
              agreementAccepted
                ? 'border-emerald-500/45 bg-emerald-950/70 text-emerald-300 hover:border-emerald-400'
                : 'border-[#d4af37]/50 bg-[#0a2618] text-[#f3df88] hover:border-[#d4af37] hover:bg-[#0f3422]'
            }`}
          >
            <Scale className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>
              {agreementAccepted
                ? isUr
                  ? 'مضاربہ معاہدہ ✓'
                  : 'Mudarabah ✓'
                : isUr
                ? 'مضاربہ معاہدہ'
                : 'Mudarabah Agreement'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            aria-label={isUr ? 'ڈیش بورڈ ریفریش کریں' : 'Refresh Dashboard'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/45 bg-[#0a2618] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] hover:bg-[#0f3422] active:scale-95 transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed shrink-0 shadow-md"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? (isUr ? 'اپڈیٹ ہو رہا ہے...' : 'Refreshing...') : isUr ? 'ریفریش کریں' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Admin Image Banner Slider (Ads System - Auto-Scrolling Carousel) */}
      <BannerSlider banners={banners} lang={lang} />

      {/* SINGLE STICKY MEDICAL ALERT BANNER (Direct on Dashboard, Non-Dismissible, Deduplicated) */}
      {activeSicknessAlert && (
        <div className="sticky top-2 z-30 rounded-3xl border-2 border-rose-500 bg-gradient-to-r from-rose-950 via-[#1e070c] to-[#0a2618] p-4 sm:p-5 shadow-2xl backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-start gap-3 text-rose-200">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-600/25 border border-rose-500/50 text-rose-300 animate-pulse">
              <AlertTriangle className="h-6 w-6 text-rose-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-rose-300 bg-rose-900/80 px-2.5 py-0.5 rounded-full border border-rose-500/40">
                  {isUr ? '⚠️ فوری طبی ایمرجنسی' : '⚠️ URGENT MEDICAL CARE REQUIRED'}
                </span>
                <span className="text-xs font-bold text-[#f3df88]">
                  {activeSicknessAlert.shedId}
                </span>
                {feeCalculation.savingsPercent > 0 && (
                  <span className="text-[11px] font-bold text-emerald-400 bg-emerald-950/70 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                    {feeCalculation.savingsPercent}% {isUr ? 'رعایت لاگو' : 'OFF'}
                  </span>
                )}
              </div>
              <h4 className="font-extrabold text-[#f4efe6] text-sm sm:text-base mt-1">
                {activeSicknessAlert.title || (isUr ? strings.medicalAlertStickyTitle : strings.medicalAlertStickyTitle)}
              </h4>
              <p className="text-xs text-rose-200/90 mt-0.5 max-w-xl">
                {activeSicknessAlert.message ||
                  strings.profitPausedWarning.replace('{shedId}', activeSicknessAlert.shedId)}
              </p>
              <div className="text-[11px] text-[#f3df88]/80 mt-1 font-mono">
                {isUr ? 'فلاک گنجائش:' : 'Flock:'} {liveActiveHens} {isUr ? 'مرغیاں' : 'Hens'} • {feeCalculation.tierLabel}
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2 self-end sm:self-center">
            {activeSicknessAlert.paymentPendingVerification ? (
              <div className="flex items-center gap-2 rounded-2xl border border-amber-500/50 bg-amber-950/80 px-4 py-2.5 text-xs font-bold text-[#f3df88]">
                <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />
                <span>{isUr ? 'TID موصول • تصدیق جاری' : 'TID Submitted • In Review'}</span>
              </div>
            ) : (
              <button
                onClick={() => setActiveMedicalAlert(activeSicknessAlert)}
                className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 via-amber-600 to-rose-700 px-5 py-3 text-xs sm:text-sm font-black text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-xl border border-amber-400/30 whitespace-nowrap"
              >
                <HeartPulse className="h-4 w-4" />
                <span>
                  {isUr
                    ? `میڈیکل فیس ادا کریں (${feeCalculation.totalFee.toLocaleString()} روپے)`
                    : `Pay Medical Fee (Rs. ${feeCalculation.totalFee.toLocaleString()})`}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Assigned Sheds & Live Shariah-Compliant Multi-Shed Tracking */}
      {liveActiveHens > 0 && primaryShedId && (
        <div className="rounded-2xl border border-[#d4af37]/40 bg-gradient-to-r from-[#0d3420] via-[#0a2618] to-[#051a10] p-4 sm:p-5 shadow-xl space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88]">
                <Warehouse className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase text-[#f3df88]/85">
                    {strings.assignedShed}
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-300/80">
                    • {strings.assignedShedBreakdownTitle}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap mt-0.5">
                  <span className="text-xl sm:text-2xl font-black font-mono text-[#d4af37]">
                    {primaryShedId}
                  </span>
                  {assignedShedIds.length > 1 && (
                    <span className="text-xs text-[#f4efe6]/75 font-mono">
                      (+{assignedShedIds.slice(1).join(', ')})
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs">
              <div className="text-right">
                <span className="text-[10px] text-[#f4efe6]/60 block">
                  {isUr ? 'آپ کی فعال مرغیاں' : 'Your Active Flock'}
                </span>
                <span className="font-black text-[#f3df88]">
                  {liveActiveHens.toLocaleString()} {isUr ? 'مرغیاں' : 'Hens'} ✓
                </span>
              </div>
              <div className="text-right border-l border-[#d4af37]/25 pl-3">
                <span className="text-[10px] text-emerald-300/75 block">
                  {isUr ? 'مضاربہ 50/50 حصہ' : '50/50 Mudarabah Share'}
                </span>
                <span className="font-black text-emerald-300 font-mono">
                  {latestShare?.hasEntry
                    ? `Rs. ${(Number(latestShare?.walletCreditPkr) || 0).toLocaleString()}`
                    : isUr
                    ? 'رپورٹ زیرِ انتظار'
                    : 'Pending Report'}
                </span>
              </div>
            </div>
          </div>

          {/* Per-Shed Independent Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {userYieldPreview.perShedBreakdown.map((sb) => {
              const shedObj = sheds.find((s) => s.id === sb.shedId);
              const shedCracked = shedObj ? getShedCrackedEggsCount(shedObj) : sb.shedCrackedEggs;
              const shedMortality = shedObj?.mortalityCount || 0;
              const shedDailyEggs =
                shedObj && typeof shedObj.dailyEggCollection === 'number' && shedObj.dailyEggCollection > 0
                  ? shedObj.dailyEggCollection
                  : sb.shedTotalHens;
              const sharePct = sb.shedTotalHens > 0 ? Math.round((sb.userHensInShed / sb.shedTotalHens) * 10000) / 100 : 0;

              return (
                <div
                  key={sb.shedId}
                  className="rounded-xl border border-[#d4af37]/25 bg-[#051a10]/75 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between border-b border-[#d4af37]/15 pb-1.5">
                    <span className="font-mono font-black text-[#f3df88]">{sb.shedId}</span>
                    <span className="text-[11px] font-bold text-emerald-300">
                      {strings.yourShareLabel}: {sb.userHensInShed.toLocaleString()} / {sb.shedTotalHens.toLocaleString()} ({sharePct}%)
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[10px] text-center">
                    <div className="rounded-lg bg-[#0a2618] p-1.5 border border-[#d4af37]/15">
                      <span className="text-[#f4efe6]/60 block">{isUr ? 'شیڈ انڈے' : 'Shed Eggs'}</span>
                      <span className="font-bold text-[#f3df88] font-mono">{shedDailyEggs.toLocaleString()}</span>
                    </div>
                    <div className="rounded-lg bg-[#0a2618] p-1.5 border border-[#d4af37]/15">
                      <span className="text-amber-300/70 block">{isUr ? 'ٹوٹے انڈے' : 'Cracked'}</span>
                      <span className="font-bold text-amber-300 font-mono">{shedCracked.toLocaleString()}</span>
                    </div>
                    <div className="rounded-lg bg-[#0a2618] p-1.5 border border-[#d4af37]/15">
                      <span className="text-rose-300/70 block">{isUr ? 'اموات' : 'Deaths'}</span>
                      <span className="font-bold text-rose-300 font-mono">{shedMortality.toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <span className="text-emerald-300/80">
                      {isUr
                        ? 'حقیقی فارم نفع و نقصان (50/50 مضاربہ)'
                        : 'Actual Farm P&L (50/50 Mudarabah)'}
                    </span>
                    <span className="font-black text-[#d4af37] font-mono">
                      {sb.userHensInShed.toLocaleString()} {isUr ? 'مرغیاں' : 'Hens'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Account Locked Banner for Banned or Suspended Users */}
      {userLocked && (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-rose-200 shadow-xl">
          <ShieldAlert className="h-6 w-6 text-rose-400 shrink-0" />
          <div className="text-xs sm:text-sm">
            <span className="font-extrabold block text-rose-300">
              {strings.accountLockedBanner.replace(
                '{status}',
                strings[`status${(user.status || 'suspended').charAt(0).toUpperCase() + (user.status || 'suspended').slice(1)}` as keyof typeof strings] || user.status || 'Suspended'
              )}
            </span>
          </div>
        </div>
      )}

      {/* Operation Feedback Banner */}
      {(alertSuccess || alertError) && (
        <div className="space-y-3">
          {alertSuccess && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-950/80 p-4 text-emerald-200 text-xs sm:text-sm font-semibold">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>{alertSuccess}</span>
            </div>
          )}
          {alertError && (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/80 p-4 text-rose-200 text-xs sm:text-sm font-semibold">
              <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
              <span>{alertError}</span>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TOP DASHBOARD: EXACT 6 PROMINENT LUXURY CARDS (ORDER 1 TO 6)
          1. My Wallet (Balance & quick status)
          2. My Profile (Account info & settings)
          3. Withdraw Cash (Instant payout gateway)
          4. Buy Hens Package (Investment & packages)
          5. Daily Egg Yield (Current active egg production)
          6. Est. Daily Income (Estimated earnings calculation)
         ========================================================================= */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
        {/* 1. My Wallet (Live Firestore balance — never shows stale cached numbers) */}
        <div
          className="group relative overflow-hidden rounded-3xl p-3.5 sm:p-5 bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] text-[#051a10] border-2 border-[#fff2b2] shadow-xl shadow-[#d4af37]/35 hover:shadow-2xl hover:shadow-[#d4af37]/50 transition-all flex flex-col justify-between min-h-[135px] sm:min-h-[155px] text-left min-w-0"
        >
          <div className="w-full">
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                aria-label={isUr ? 'میرا والٹ کھولیں' : 'Open My Wallet'}
                className="text-[10px] sm:text-xs font-black uppercase text-[#143d24] tracking-wider truncate cursor-pointer text-left focus:outline-none"
              >
                {strings.walletBalance}
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                {onRefreshBalance && (
                  <button
                    type="button"
                    onClick={() => onRefreshBalance()}
                    disabled={isRefreshingBalance || balanceDisplay.isSyncing}
                    title={isUr ? 'بیلنس ریفریش کریں' : 'Refresh Balance'}
                    aria-label={isUr ? 'بیلنس ریفریش کریں' : 'Refresh Balance'}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#051a10]/85 px-2 py-1 text-[10px] font-black text-[#f3df88] hover:bg-[#051a10] active:scale-95 transition-all cursor-pointer disabled:opacity-60 border border-[#f3df88]/30"
                  >
                    <RefreshCw
                      className={`h-3 w-3 text-[#d4af37] ${
                        isRefreshingBalance || balanceDisplay.isSyncing ? 'animate-spin' : ''
                      }`}
                    />
                    <span className="hidden sm:inline">
                      {isRefreshingBalance || balanceDisplay.isSyncing
                        ? isUr
                          ? 'لوڈ...'
                          : 'Syncing'
                        : isUr
                        ? 'ریفریش'
                        : 'Refresh'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('wallet')}
                  aria-label={isUr ? 'میرا والٹ کھولیں' : 'Open My Wallet'}
                  className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88] shadow-md shadow-[#051a10]/40 hover:scale-105 transition-transform cursor-pointer"
                >
                  <Wallet className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                </button>
              </div>
            </div>

            {balanceDisplay.isSyncing ? (
              <div className="space-y-1.5 py-0.5" aria-live="polite" aria-busy="true">
                <div className="h-7 sm:h-8 w-32 sm:w-40 rounded-xl bg-[#051a10]/20 animate-pulse" />
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#143d24]">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  <span>{balanceDisplay.text}</span>
                </div>
              </div>
            ) : balanceDisplay.isError ? (
              <div className="space-y-1.5 py-0.5" aria-live="polite">
                <div className="text-sm sm:text-base font-black text-rose-950">
                  {balanceDisplay.text}
                </div>
                {walletSyncError && (
                  <p className="text-[10px] font-bold text-rose-900/90 line-clamp-1">
                    {walletSyncError}
                  </p>
                )}
                {onRefreshBalance && (
                  <button
                    type="button"
                    onClick={() => onRefreshBalance()}
                    disabled={isRefreshingBalance}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#051a10] px-2.5 py-1 text-[10px] sm:text-xs font-black text-[#f3df88] hover:bg-[#0d3420] cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${isRefreshingBalance ? 'animate-spin' : ''}`} />
                    <span>{isUr ? 'بیلنس ریفریش کریں' : 'Refresh Balance'}</span>
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className="w-full text-left cursor-pointer focus:outline-none"
              >
                <div
                  className={`text-lg sm:text-2xl lg:text-3xl font-black font-mono tracking-tight break-words ${
                    balanceDisplay.isNegative ? 'text-rose-900' : 'text-[#051a10]'
                  }`}
                >
                  {balanceDisplay.text}
                </div>
              </button>
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] w-full font-bold text-[#143d24]">
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="inline-flex items-center gap-1 truncate cursor-pointer hover:text-[#051a10] transition-colors min-w-0"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  balanceDisplay.isSyncing
                    ? 'bg-amber-900 animate-pulse'
                    : balanceDisplay.isError || balanceDisplay.isNegative
                    ? 'bg-rose-700 animate-pulse'
                    : 'bg-emerald-800'
                }`}
              />
              <span className="truncate">
                {balanceDisplay.isSyncing
                  ? isUr
                    ? 'لائیو سنک جاری...'
                    : 'Syncing Live...'
                  : balanceDisplay.isError
                  ? isUr
                    ? 'دوبارہ چیک کریں'
                    : 'Retry Sync'
                  : balanceDisplay.isNegative
                  ? isUr
                    ? 'منفی بیلنس'
                    : 'Due Balance'
                  : isUr
                  ? 'والٹ دیکھیں'
                  : 'Wallet'}
              </span>
              <span className="text-[#051a10] font-black text-xs shrink-0">→</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('invite')}
              className="inline-flex items-center gap-1 rounded-xl bg-[#051a10] px-2.5 py-1.5 text-[10px] sm:text-[11px] font-black text-[#f3df88] shadow-md shadow-[#051a10]/30 hover:bg-[#0d3420] active:scale-95 transition-all cursor-pointer shrink-0 border border-[#f3df88]/30 whitespace-nowrap"
            >
              <Gift className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-[#f3df88]" />
              <span>{strings.navInvite}</span>
            </button>
          </div>
        </div>

        {/* 2. My Profile (Account info & settings) */}
        <button
          onClick={() => onNavigate('profile')}
          className="group relative overflow-hidden rounded-3xl p-3.5 sm:p-5 bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] text-[#051a10] border-2 border-[#fff2b2] shadow-xl shadow-[#d4af37]/35 hover:shadow-2xl hover:shadow-[#d4af37]/50 hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between min-h-[135px] sm:min-h-[155px] text-left min-w-0"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] sm:text-xs font-black uppercase text-[#143d24] tracking-wider truncate">
                {strings.navProfile}
              </span>
              <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88] shadow-md shadow-[#051a10]/40 group-hover:scale-110 transition-transform">
                <User className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              </div>
            </div>
            <div className="text-base sm:text-xl lg:text-2xl font-black text-[#051a10] truncate font-serif">
              {user.fullName || user.email?.split('@')[0] || (isUr ? 'شراکت دار' : 'Partner')}
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px] w-full font-bold text-[#143d24]">
            <span className="truncate">
              {isUr ? 'اکاؤنٹ اور ترتیبات' : 'Account & Settings'}
            </span>
            <span className="text-[#051a10] font-black text-xs shrink-0 group-hover:translate-x-1 transition-transform">→</span>
          </div>
        </button>

        {/* 3. Withdraw Cash (Instant payout gateway) */}
        {userLocked ? (
          <div
            className="rounded-3xl border-2 border-rose-500/50 bg-gradient-to-r from-[#d4af37]/40 via-[#f3df88]/40 to-[#b38f20]/40 p-3.5 sm:p-5 shadow-xl opacity-70 cursor-not-allowed flex flex-col justify-between min-h-[135px] sm:min-h-[155px] min-w-0 text-[#051a10]"
            title="Withdrawals locked"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] sm:text-xs font-black text-rose-900 uppercase truncate">
                  {strings.navWithdraw} (Locked)
                </span>
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-rose-900/20 text-rose-900">
                  <Lock className="h-4 w-4" />
                </div>
              </div>
              <div className="text-base sm:text-lg font-black text-rose-950">
                {strings.navWithdraw}
              </div>
            </div>
            <span className="text-[11px] text-rose-900 font-bold truncate">
              {isUr ? 'اکاؤنٹ زیر جائزہ ہے' : 'Account Under Review'}
            </span>
          </div>
        ) : (
          <button
            onClick={() => onNavigate('withdraw')}
            className="group relative overflow-hidden rounded-3xl p-3.5 sm:p-5 bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] text-[#051a10] border-2 border-[#fff2b2] shadow-xl shadow-[#d4af37]/35 hover:shadow-2xl hover:shadow-[#d4af37]/50 hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between min-h-[135px] sm:min-h-[155px] text-left min-w-0"
          >
            <div className="w-full">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] sm:text-xs font-black uppercase text-[#143d24] tracking-wider truncate">
                  {isUr ? 'فوری کیش آؤٹ' : 'Payout Gateway'}
                </span>
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88] shadow-md shadow-[#051a10]/40 group-hover:scale-110 transition-transform">
                  <ArrowDownRight className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.5} />
                </div>
              </div>
              <div className="text-base sm:text-xl lg:text-2xl font-black text-[#051a10] font-serif tracking-tight truncate">
                {strings.navWithdraw}
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px] w-full font-bold text-[#143d24]">
              <span className="truncate">
                {isUr ? 'جاز کیش، ایزی پیسہ و بینک' : 'Instant 24/7 Payout'}
              </span>
              <span className="text-[#051a10] font-black text-xs shrink-0 group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </button>
        )}

        {/* 4. Buy Hens Package (Investment & packages) */}
        {userLocked ? (
          <div
            className="rounded-3xl border-2 border-rose-500/50 bg-gradient-to-r from-[#d4af37]/40 via-[#f3df88]/40 to-[#b38f20]/40 p-3.5 sm:p-5 shadow-xl opacity-70 cursor-not-allowed flex flex-col justify-between min-h-[135px] sm:min-h-[155px] min-w-0 text-[#051a10]"
            title="Purchases locked"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] sm:text-xs font-black text-rose-900 uppercase truncate">
                  {strings.navPackages} (Locked)
                </span>
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-rose-900/20 text-rose-900">
                  <Lock className="h-4 w-4" />
                </div>
              </div>
              <div className="text-base sm:text-lg font-black text-rose-950">
                {strings.navPackages}
              </div>
            </div>
            <span className="text-[11px] text-rose-900 font-bold truncate">
              {isUr ? 'خریداری معطل ہے' : 'Purchases Locked'}
            </span>
          </div>
        ) : (
          <button
            onClick={() => onNavigate('packages')}
            className="group relative overflow-hidden rounded-3xl p-3.5 sm:p-5 bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] text-[#051a10] border-2 border-[#fff2b2] shadow-xl shadow-[#d4af37]/35 hover:shadow-2xl hover:shadow-[#d4af37]/50 hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between min-h-[135px] sm:min-h-[155px] text-left min-w-0"
          >
            <div className="w-full">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 min-w-0 truncate">
                  <img
                    src="/golden-hen.svg"
                    alt="Golden Hen"
                    className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 object-contain drop-shadow"
                  />
                  <span className="text-[10px] sm:text-xs font-black text-[#143d24] uppercase truncate tracking-wider">
                    {isUr ? 'شرعی سرمایہ کاری' : 'Investment'}
                  </span>
                </div>
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88] shadow-md shadow-[#051a10]/40 group-hover:scale-110 transition-transform">
                  <PlusCircle className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.5} />
                </div>
              </div>
              <div className="text-base sm:text-xl lg:text-2xl font-black text-[#051a10] font-serif tracking-tight truncate">
                {isUr ? 'مرغیاں خریدیں (پیکجز)' : 'Buy Hens Package'}
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px] w-full font-bold text-[#143d24]">
              <span className="truncate">
                {isUr ? '1 مرغی = 1,000 روپے • مسلسل مضاربہ' : 'Starts at Rs. 1,000 • Ongoing'}
              </span>
              <span className="text-[#051a10] font-black text-xs shrink-0 group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </button>
        )}

        {/* 5. Join Agency / My Agency (Replaces Daily Egg Yield in exact slot) */}
        <button
          type="button"
          data-testid="dashboard-agency-card"
          onClick={() => onNavigate('agency')}
          className="group relative overflow-hidden rounded-3xl p-3.5 sm:p-5 bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] text-[#051a10] border-2 border-[#fff2b2] shadow-xl shadow-[#d4af37]/35 hover:shadow-2xl hover:shadow-[#d4af37]/50 hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between min-h-[135px] sm:min-h-[155px] text-left min-w-0"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-2 gap-1.5">
              <span className="text-[10px] sm:text-xs font-black uppercase text-[#143d24] tracking-wider truncate">
                {agencyEval.isActive
                  ? isUr
                    ? 'فعال ایجنسی • 30% کمیشن'
                    : 'Active Agency • 30% Rate'
                  : agencyEval.isPending
                  ? isUr
                    ? 'منظوری زیرِ انتظار'
                    : 'Pending Approval'
                  : agencyEval.isExpired
                  ? isUr
                    ? 'ایجنسی ختم ہو گئی'
                    : 'Agency Expired'
                  : isUr
                  ? '30% ایجنسی پروگرام'
                  : '30% Agency Program'}
              </span>
              <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88] shadow-md shadow-[#051a10]/40 group-hover:scale-110 transition-transform">
                <Crown className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              </div>
            </div>
            <div className="text-base sm:text-xl lg:text-2xl font-black text-[#051a10] font-serif tracking-tight truncate">
              {agencyEval.isActive
                ? isUr
                  ? 'میری ایجنسی'
                  : 'My Agency'
                : isUr
                ? 'ایجنسی جوائن کریں'
                : 'Join Agency'}
            </div>
            {agencyEval.isActive && (
              <div className="mt-0.5 text-xs sm:text-sm font-black font-mono text-[#143d24] truncate">
                {walletSyncStatus === 'synced'
                  ? `Rs. ${agencyEval.agencyWalletBalance.toLocaleString()}`
                  : isUr
                  ? 'والٹ سنک ہو رہا ہے...'
                  : 'Syncing Agency Wallet...'}
              </div>
            )}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px] font-bold text-[#143d24] w-full">
            <span className="truncate">
              {agencyEval.isActive
                ? agencyEval.weeklyTargetMet
                  ? isUr
                    ? 'ہفتہ وار ہدف مکمل ✓ • علیحدہ والٹ'
                    : 'Weekly Target Met ✓ • Separate Wallet'
                  : isUr
                  ? `${formatRemainingCycleDuration(agencyEval.remainingMs, 'ur')} باقی • 1 خریداری درکار`
                  : `${formatRemainingCycleDuration(agencyEval.remainingMs, 'en')} left • 1 purchase needed`
                : agencyEval.isPending
                ? isUr
                  ? '5,000 روپے درخواست زیرِ جائزہ'
                  : 'Rs. 5,000 Request Under Review'
                : agencyEval.isExpired
                ? isUr
                  ? 'دوبارہ جوائن کریں • فیس 5,000 روپے'
                  : 'Re-Join Agency • Rs. 5,000 Fee'
                : isUr
                ? 'فیس 5,000 روپے • 30% علیحدہ والٹ'
                : 'Rs. 5,000 Fee • 30% Separate Wallet'}
            </span>
            <span className="text-[#051a10] font-black text-xs shrink-0 group-hover:translate-x-1 transition-transform">→</span>
          </div>
        </button>

        {/* 6. Latest Farm Share (Actual 50/50 Mudarabah Farm Performance — Most Recent Submitted Date) */}
        <button
          onClick={() => onNavigate('profit')}
          className="group relative overflow-hidden rounded-3xl p-3.5 sm:p-5 bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] text-[#051a10] border-2 border-[#fff2b2] shadow-xl shadow-[#d4af37]/35 hover:shadow-2xl hover:shadow-[#d4af37]/50 hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between min-h-[135px] sm:min-h-[155px] text-left min-w-0"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] sm:text-xs font-black uppercase text-[#143d24] tracking-wider truncate">
                {strings.approxDailyIncome}
              </span>
              <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#051a10] text-[#f3df88] shadow-md shadow-[#051a10]/40 group-hover:scale-110 transition-transform">
                <TrendingUp className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              </div>
            </div>
            <div className="text-lg sm:text-2xl lg:text-3xl font-black text-[#051a10] font-mono tracking-tight">
              {latestShare?.hasEntry ? (
                latestShare?.outcome === 'loss' && (Number(latestShare?.lossNotePkr) || 0) > 0 ? (
                  <span className="text-rose-950">
                    -Rs. {(Number(latestShare?.lossNotePkr) || 0).toLocaleString()}
                  </span>
                ) : (
                  `Rs. ${(Number(latestShare?.walletCreditPkr) || 0).toLocaleString()}`
                )
              ) : (
                <span className="text-sm sm:text-lg font-black text-[#051a10]">
                  {isUr ? 'رپورٹ زیرِ انتظار' : 'Pending Report'}
                </span>
              )}
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-1 text-[11px] font-bold text-[#143d24] w-full">
            <span className="truncate">
              {!latestShare.hasEntry ? (
                isUr ? '50/50 مضاربہ • خودکار والٹ کریڈٹ' : '50/50 Mudarabah • Auto-Credited'
              ) : latestShare.outcome === 'loss' ? (
                <span className="text-rose-950 font-black">
                  {isUr
                    ? `نقصان دن (${latestShare.date || ''}) • والٹ/سرمایہ ایڈجسٹمنٹ`
                    : `Loss Day (${latestShare.date || ''}) • Wallet/Capital Adj.`}
                </span>
              ) : (
                isUr
                  ? `${latestShare.date || ''} • 50/50 خودکار والٹ کریڈٹ`
                  : `${latestShare.date || ''} • 50/50 Auto-Credited`
              )}
            </span>
            <span className="text-[#051a10] font-black text-xs shrink-0 group-hover:translate-x-1 transition-transform">→</span>
          </div>
        </button>
      </div>

      {/* Automatic Daily Mudarabah Wallet Credit Card (No 24h Timer) */}
      <CollectEggCard
        user={{ ...user, activeHens: liveActiveHens }}
        sheds={sheds}
        latestFarmRecord={latestFarmRecord}
        collections={collections}
        assignedShedIds={assignedShedIds}
        onCollected={onCollectedEggs}
        onExplorePackages={() => onNavigate('packages')}
        onViewLedger={() => onNavigate('profit')}
        lang={lang}
        hasUnpaidMedical={hasUnpaidMedical}
        unpaidShedId={activeSicknessAlert?.shedId}
        onPayMedical={activeSicknessAlert ? () => setActiveMedicalAlert(activeSicknessAlert) : undefined}
      />

      {/* Date-Wise Daily Profit & Performance Graph (Strictly Shed-Filtered) */}
      <YieldChart collections={collections} assignedShedIds={assignedShedIds} lang={lang} />

      {/* Shed-Specific Live Daily Production (Strictly Filtered to User's Assigned Shed(s) Only) */}
      {(() => {
        const allMergedSheds = mergeAllSheds(sheds);
        const userSheds = filterShedsForUser(
          allMergedSheds,
          { activeHens: liveActiveHens, packages: allUserPackages },
          now
        );

        if (userSheds.length === 0) {
          return (
            <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Activity className="h-5 w-5 text-[#d4af37] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-[#f4efe6]">
                    {isUr ? 'آپ کے شیڈ کی لائیو پیداوار' : 'Your Assigned Shed Live Production'}
                  </h3>
                  <p className="text-xs text-[#f4efe6]/65 mt-0.5">
                    {isUr
                      ? 'ابھی آپ کو کوئی شیڈ مختص نہیں ہے۔ مرغیوں کا پیکج خریدیں تاکہ صرف آپ کے شیڈ کی لائیو پیداوار یہاں نظر آئے۔'
                      : 'No active shed assigned yet. Purchase a flock package to view live egg production and hen counts strictly for your assigned shed.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('packages')}
                className="rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-4 py-2 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                {strings.explorePackagesBtn}
              </button>
            </div>
          );
        }

        const shedAgg = aggregateGlobalStatsFromSheds(userSheds);
        const displayCollected = shedAgg.totalCollected;
        const displayCracked = shedAgg.cracked;
        const displayNetFresh = Math.max(0, displayCollected - displayCracked);
        const displayTotalHens = shedAgg.totalActiveHens ?? 0;
        const displayTotalCapacity = userSheds.reduce(
          (sum, s) => sum + (Number(s.capacity) || SHED_CAPACITY),
          0
        );
        const userShedLabel = userSheds.map((s) => s.id).join(', ');

        return (
          <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl backdrop-blur-md space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Activity className="h-5 w-5 text-[#d4af37]" />
                <div>
                  <h3 className="text-base font-bold text-[#f4efe6]">
                    {isUr
                      ? `آپ کے شیڈ کی لائیو پیداوار (${userShedLabel})`
                      : `Your Shed Live Production (${userShedLabel})`}
                  </h3>
                  <p className="text-xs text-[#f4efe6]/60">
                    {isUr
                      ? `صرف آپ کے فعال شیڈ(ز) کا حقیقی ڈیٹا • گنجائش ${displayTotalCapacity.toLocaleString()} مرغیاں`
                      : `Filtered strictly to your active shed(s): ${userShedLabel} • ${displayTotalCapacity.toLocaleString()} Capacity`}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold text-[#f3df88] bg-[#051a10] border border-[#d4af37]/30 px-2.5 py-1 rounded-xl">
                {displayTotalHens.toLocaleString()} / {displayTotalCapacity.toLocaleString()} {isUr ? 'مرغیاں' : 'Hens'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                <span className="text-[10px] sm:text-xs text-[#f3df88]/75 font-semibold block mb-1">
                  {isUr ? 'شیڈ کی فعال مرغیاں' : 'Shed Active Hens'}
                </span>
                <span className="text-lg sm:text-2xl font-black text-[#f3df88] font-mono">
                  {displayTotalHens.toLocaleString()}
                </span>
                <span className="text-[10px] text-[#f4efe6]/50 block font-mono">
                  / {displayTotalCapacity.toLocaleString()}
                </span>
              </div>

              <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                <span className="text-[10px] sm:text-xs text-[#f4efe6]/60 font-semibold block mb-1">
                  {strings.statTotalCollected}
                </span>
                <span className="text-lg sm:text-2xl font-black text-[#d4af37] font-mono">
                  {displayCollected.toLocaleString()}
                </span>
              </div>

              <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                <span className="text-[10px] sm:text-xs text-rose-300/80 font-semibold block mb-1">
                  {strings.statCracked}
                </span>
                <span className="text-lg sm:text-2xl font-black text-rose-400 font-mono">
                  {displayCracked.toLocaleString()}
                </span>
              </div>

              <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/70 p-3.5">
                <span className="text-[10px] sm:text-xs text-emerald-300/80 font-semibold block mb-1">
                  {strings.statNetFresh}
                </span>
                <span className="text-lg sm:text-2xl font-black text-emerald-300 font-mono">
                  {displayNetFresh.toLocaleString()}
                </span>
              </div>
            </div>

            {/* User's Assigned Shed(s) Only */}
            <div className="pt-1">
              <div className="text-[11px] font-bold text-[#f3df88]/80 mb-2">
                {isUr ? 'آپ کے مختص شیڈ(ز) کی تفصیل' : 'Your Assigned Shed Breakdown'}
              </div>
              <div className={`grid grid-cols-1 ${userSheds.length > 1 ? 'sm:grid-cols-2 lg:grid-cols-3' : ''} gap-2.5`}>
                {userSheds.map((s) => {
                  const sCracked = getShedCrackedEggsCount(s);
                  const sEggs = Number(s.dailyEggCollection) || Number(s.totalHens) || 0;
                  const sFresh = Math.max(0, sEggs - sCracked);
                  const myHens = userHensByShed[s.id] || 0;
                  return (
                    <div
                      key={s.id}
                      className="rounded-xl border border-[#d4af37]/25 bg-[#051a10]/80 p-3 text-xs space-y-1.5 font-mono"
                    >
                      <div className="flex items-center justify-between border-b border-white/5 pb-1">
                        <span className="font-black text-[#f3df88]">{s.id}</span>
                        <span className="text-emerald-300 font-bold">
                          {isUr ? `آپ کی: ${myHens}` : `Yours: ${myHens}`} / {(s.totalHens || 0).toLocaleString()}h
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
                        <div className="flex items-center justify-between text-[#f4efe6]/80">
                          <span>{isUr ? 'انڈے' : 'Eggs'}:</span>
                          <span className="text-[#d4af37] font-bold">{sEggs.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center justify-between text-amber-300/80">
                          <span>{isUr ? 'ٹوٹے' : 'Crack'}:</span>
                          <span>{sCracked.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center justify-between text-emerald-300 font-bold">
                          <span>{isUr ? 'تازہ' : 'Net'}:</span>
                          <span>{sFresh.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Persistent Floating Quick-Access Navigation Bar (Farm Inbox & Help / SOS) */}
      <div className="sticky bottom-3 z-40 w-full max-w-2xl mx-auto pt-2 px-1">
        <div className="grid grid-cols-2 gap-2 sm:gap-3 p-2 rounded-2xl border-2 border-[#d4af37]/60 bg-[#051a10]/95 backdrop-blur-xl shadow-2xl shadow-black/90">
          {/* Dedicated Farm Inbox Card with Live Unread Badge */}
          <button
            onClick={() => onNavigate('notifications')}
            className="relative flex items-center justify-center sm:justify-start gap-2 rounded-xl border border-[#d4af37]/40 bg-gradient-to-r from-[#0a2618] to-[#072013] p-2.5 sm:p-3 text-left hover:border-[#d4af37] hover:bg-[#0f3422] transition-all cursor-pointer active:scale-95 group shadow-md min-w-0"
          >
            <div className="relative flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-[#d4af37]/20 border border-[#d4af37]/40 text-[#f3df88] group-hover:scale-105 transition-transform">
              <Inbox className="h-4 w-4" />
              {unreadAlertsCount > 0 && (
                <span className="sm:hidden absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] px-1 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[9px] font-black text-[#051a10] shadow animate-pulse">
                  {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                </span>
              )}
            </div>
            <div className="min-w-0 hidden sm:block">
              <span className="text-xs sm:text-sm font-bold text-[#f4efe6] block truncate">
                {strings.navInbox}
              </span>
              <span className="text-[10px] text-[#f4efe6]/60 block truncate">
                {isUr ? 'سرکاری الرٹس' : 'Notices & Logs'}
              </span>
            </div>
            {unreadAlertsCount > 0 && (
              <span className="hidden sm:flex ml-auto h-5 min-w-[20px] px-1.5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[10px] font-black text-[#051a10] shadow-md animate-pulse">
                {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
              </span>
            )}
            <span className="sm:hidden text-[11px] font-bold text-[#f4efe6] truncate">
              {strings.navInbox}
            </span>
          </button>

          {/* Emergency Help / SOS Helpline */}
          <button
            onClick={() => onNavigate('help')}
            className="flex items-center justify-center sm:justify-start gap-2 rounded-xl border border-amber-500/50 bg-gradient-to-r from-[#140b02] to-[#0a2618] p-2.5 sm:p-3 text-left hover:border-amber-400 hover:bg-[#1a0e05] transition-all cursor-pointer active:scale-95 group shadow-md min-w-0"
          >
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/25 border border-amber-400/50 text-amber-300 group-hover:scale-105 transition-transform">
              <HelpCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0 hidden sm:block">
              <span className="text-xs sm:text-sm font-bold text-[#f4efe6] block truncate">
                {strings.navHelp}
              </span>
              <span className="text-[10px] text-amber-300/70 block truncate">
                {isUr ? 'ہیلپ لائن' : 'SOS Support'}
              </span>
            </div>
            <span className="sm:hidden text-[11px] font-bold text-amber-300 truncate">
              {strings.navHelp}
            </span>
          </button>
        </div>
      </div>

      {/* Terms, Mudarabah Agreement & Transparency Ledger quick bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/80 p-3.5 text-xs">
        <div className="flex items-center gap-2 text-[#f4efe6]/70">
          <ShieldCheck className="h-4 w-4 text-[#d4af37]" />
          <span>{isUr ? '100% مصدقہ حقیقی فزیکل پولٹری فارمنگ' : '100% Verified Physical Poultry Farming'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('profit')}
            className="flex items-center gap-1.5 text-emerald-300 font-bold hover:underline cursor-pointer"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{isUr ? 'شفافیت لیجر' : 'Transparency Ledger'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAgreementModal(true)}
            className="flex items-center gap-1.5 text-[#f3df88] font-bold hover:underline cursor-pointer"
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            <span>{isUr ? 'مضاربہ معاہدہ' : 'Mudarabah Agreement'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('terms')}
            className="flex items-center gap-1.5 text-[#f3df88] font-bold hover:underline cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{strings.navTerms}</span>
          </button>
        </div>
      </div>

      {/* Part 3: Accessible Bilingual Mudarabah Agreement Modal */}
      <MudarabahAgreementModal
        isOpen={showAgreementModal}
        onClose={() => setShowAgreementModal(false)}
        user={user}
        lang={lang}
        onAccepted={(updatedUser) => {
          if (onUserUpdated) onUserUpdated(updatedUser);
        }}
      />

      {/* Medical Payment Modal (Phase 3: Tiered Bulk Discounts + Low-Wallet JazzCash/USDT TID) */}
      {activeMedicalAlert && (
        <MedicalPaymentModal
          isOpen={!!activeMedicalAlert}
          onClose={() => setActiveMedicalAlert(null)}
          user={user}
          alert={activeMedicalAlert}
          language={lang}
          onSuccess={(updatedUser) => {
            setActiveMedicalAlert(null);
            setAlertSuccess(strings.feePaidSuccess);
            if (updatedUser && collections.length > 0) {
              onCollectedEggs(collections[0], updatedUser);
            }
          }}
        />
      )}
    </div>
  );
};
