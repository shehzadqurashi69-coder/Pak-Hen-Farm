import React, { useState, useEffect } from 'react';
import {
  UserAccount,
  EggCollectionRecord,
  FarmShed,
  DailyFarmRecord,
} from '../types/farm';
import {
  checkCollectionEligibility,
  calculateCycleEligibleHens,
  calculateActiveHens,
  getEarliestActivePackageStartIso,
  isUserLocked,
  INITIAL_SHEDS,
} from '../utils/farmRules';
import { calculateUserDailyCollectionFromFarmRecord } from '../utils/mudarabahRules';
import { apiCollectEggs } from '../services/api';
import { useActionLock } from '../utils/actionLock';
import { t } from '../utils/translations';
import {
  Egg,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Loader2,
  Scale,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';

interface CollectEggCardProps {
  user: UserAccount;
  sheds?: FarmShed[];
  latestFarmRecord?: DailyFarmRecord | null;
  onCollected: (record: EggCollectionRecord, updatedUser: UserAccount) => void;
  onExplorePackages: () => void;
  lang: 'en' | 'ur';
  hasUnpaidMedical?: boolean;
  unpaidShedId?: string;
  onPayMedical?: () => void;
}

export const CollectEggCard: React.FC<CollectEggCardProps> = ({
  user,
  latestFarmRecord = null,
  onCollected,
  onExplorePackages,
  lang,
  hasUnpaidMedical = false,
  unpaidShedId,
  onPayMedical,
}) => {
  const strings = t[lang];
  const isUr = lang === 'ur';

  const [, setTicker] = useState(0);
  const [successInfo, setSuccessInfo] = useState<{
    eggs: number;
    cash: number;
    farmRecordDate?: string;
    farmOutcome?: 'profit' | 'loss' | 'breakeven';
    farmNetProfitOrLossPkr?: number;
    farmEggMarketPricePkr?: number;
    mudarabahInvestorPoolPkr?: number;
    proportionalLossNotePkr?: number;
  } | null>(null);
  const [collectError, setCollectError] = useState<string | null>(null);
  const { isSubmitting: collecting, runLocked: runCollectLocked } = useActionLock();

  // Re-calculate eligibility on tick
  useEffect(() => {
    const timer = setInterval(() => {
      setTicker((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const now = new Date();
  const userLocked = isUserLocked(user);
  const liveActiveHens =
    user.packages && user.packages.length > 0
      ? calculateActiveHens(user.packages, now)
      : Math.max(0, Number(user.activeHens) || 0);
  const earliestPkgStartIso = getEarliestActivePackageStartIso(user.packages || [], now);

  const { eligibleHens, midCycleHens } = calculateCycleEligibleHens(
    user.packages || [],
    liveActiveHens,
    user.lastEggCollectionAt,
    now
  );

  const eligibility = checkCollectionEligibility(
    liveActiveHens,
    user.lastEggCollectionAt,
    now,
    earliestPkgStartIso
  );
  const canCollectNow = eligibility.canCollect && eligibleHens > 0;

  // Actual 50/50 Mudarabah farm performance share (NEVER fixed Rs. 30/egg)
  const actualShare = calculateUserDailyCollectionFromFarmRecord(
    eligibleHens > 0 ? eligibleHens : liveActiveHens,
    latestFarmRecord
  );
  const hasFarmRecord = actualShare.hasFarmRecord && !!latestFarmRecord;
  const effectiveEggs = actualShare.eggsShare;
  const effectiveNetCash = actualShare.finalWalletCreditPkr;

  const handleCollect = async () => {
    if (!canCollectNow || userLocked || !hasFarmRecord) return;

    await runCollectLocked(async () => {
      try {
        setCollectError(null);
        const res = await apiCollectEggs(user);
        setSuccessInfo({
          eggs: res.record.eggsCollected,
          cash: res.record.cashEarned,
          farmRecordDate: res.record.dailyFarmRecordDate,
          farmOutcome: res.record.farmOutcome,
          farmNetProfitOrLossPkr: res.record.farmNetProfitOrLossPkr,
          farmEggMarketPricePkr: res.record.farmEggMarketPricePkr,
          mudarabahInvestorPoolPkr: res.record.mudarabahInvestorPoolPkr,
          proportionalLossNotePkr: res.record.shedLossDeduction,
        });
        onCollected(res.record, res.updatedUser);

        setTimeout(() => {
          setSuccessInfo(null);
        }, 9000);
      } catch (err: any) {
        setCollectError(err.message || 'Error collecting daily farm share');
        setTimeout(() => setCollectError(null), 7000);
      }
    });
  };

  const formatTimer = (h: number, m: number, s: number) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  };

  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#d4af37]/40 bg-gradient-to-br from-[#0a2618] via-[#0d3420] to-[#051a10] p-6 sm:p-7 shadow-2xl backdrop-blur-md">
      {/* Background egg watermark */}
      <div className="absolute -right-8 -bottom-8 opacity-10 pointer-events-none text-[#d4af37]">
        <Egg className="h-56 w-56" />
      </div>

      <div className="relative z-10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/30">
              <Egg className="h-7 w-7" strokeWidth={2.5} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#f4efe6]">
                {strings.collectDailyEggsBtn}
              </h2>
              <p className="text-xs text-[#f3df88]/85 font-medium">
                {isUr
                  ? 'حقیقی فارم کارکردگی کے مطابق 50/50 مضاربہ نفع و نقصان شراکت داری (کوئی مقررہ یا گارنٹی شدہ منافع نہیں) | 24 گھنٹے دستی وصولی'
                  : 'Actual Farm Performance • 50/50 Mudarabah Profit & Loss Sharing (No Guaranteed Fixed Return) | 24-Hour Collection'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#d4af37]/30 bg-[#051a10]/80 px-3 py-1.5 text-xs font-bold text-[#f3df88]">
            <Scale className="h-4 w-4 text-[#d4af37]" />
            <span>
              {midCycleHens > 0
                ? strings.midCycleHensNotice
                    .replace('{eligible}', String(eligibleHens))
                    .replace('{midCycle}', String(midCycleHens))
                : hasFarmRecord && latestFarmRecord
                ? isUr
                  ? `${liveActiveHens} فعال مرغیاں • فارم ریکارڈ: ${latestFarmRecord.recordDate}`
                  : `${liveActiveHens} Active Hens • Farm Log: ${latestFarmRecord.recordDate}`
                : isUr
                ? `${liveActiveHens} فعال مرغیاں • 50/50 مضاربہ`
                : `${liveActiveHens} Active Hens • 50/50 Mudarabah`}
            </span>
          </div>
        </div>

        {/* Transparent Actual Farm Performance Summary Strip */}
        {!userLocked && liveActiveHens > 0 && (
          hasFarmRecord && latestFarmRecord ? (
            <div
              className={`rounded-2xl border p-3.5 text-xs space-y-2.5 ${
                actualShare.farmOutcome === 'loss'
                  ? 'border-rose-500/40 bg-rose-950/35'
                  : 'border-[#d4af37]/30 bg-[#051a10]/75'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4af37]/15 pb-2">
                <div className="flex items-center gap-2 font-bold text-[#f3df88]">
                  {actualShare.farmOutcome === 'loss' ? (
                    <TrendingDown className="h-4 w-4 text-rose-400" />
                  ) : (
                    <TrendingUp className="h-4 w-4 text-emerald-400" />
                  )}
                  <span>
                    {isUr
                      ? `تازہ ترین حقیقی فارم رپورٹ (${latestFarmRecord.recordDate})`
                      : `Latest Recorded Farm Performance (${latestFarmRecord.recordDate})`}
                  </span>
                </div>
                <span
                  className={`rounded-lg px-2 py-0.5 text-[10px] font-black uppercase ${
                    actualShare.farmOutcome === 'profit'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : actualShare.farmOutcome === 'loss'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                  }`}
                >
                  {actualShare.farmOutcome === 'profit'
                    ? isUr
                      ? 'خالص منافع • 50/50 تقسیم'
                      : 'Net Profit • 50/50 Split'
                    : actualShare.farmOutcome === 'loss'
                    ? isUr
                      ? 'خالص نقصان • کوئی مقررہ ادائیگی نہیں'
                      : 'Net Loss Day • Rs. 0 Credit'
                    : isUr
                    ? 'برابر (Break-Even)'
                    : 'Break-Even Day'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-[#0a2618]/90 border border-[#d4af37]/15 p-2">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'زندہ مرغیاں / اموات' : 'Alive / Mortality'}
                  </span>
                  <span className="font-mono font-bold text-[#f4efe6]">
                    {latestFarmRecord.aliveHensCount.toLocaleString()}
                    {latestFarmRecord.naturalMortalityCount > 0 && (
                      <span className="text-rose-300"> / -{latestFarmRecord.naturalMortalityCount}</span>
                    )}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618]/90 border border-[#d4af37]/15 p-2">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'انڈے فروخت @ مارکیٹ ریٹ' : 'Eggs Sold @ Market Price'}
                  </span>
                  <span className="font-mono font-bold text-[#f3df88]">
                    {latestFarmRecord.eggsSold.toLocaleString()} @ Rs. {latestFarmRecord.eggMarketPricePkr}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618]/90 border border-[#d4af37]/15 p-2">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'فارم خالص نفع/نقصان' : 'Farm Net P&L'}
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      latestFarmRecord.netProfitOrLossPkr > 0
                        ? 'text-emerald-300'
                        : latestFarmRecord.netProfitOrLossPkr < 0
                        ? 'text-rose-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {latestFarmRecord.netProfitOrLossPkr >= 0 ? '+' : '-'}Rs.{' '}
                    {Math.abs(latestFarmRecord.netProfitOrLossPkr).toLocaleString()}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618]/90 border border-[#d4af37]/25 p-2">
                  <span className="text-[10px] text-[#f3df88]/80 block">
                    {isUr ? 'آپ کا 50% انویسٹر حصہ' : 'Your 50% Pool Share'}
                  </span>
                  <span
                    className={`font-mono font-black ${
                      effectiveNetCash > 0 ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    Rs. {effectiveNetCash.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-950/35 px-4 py-3 text-xs text-amber-200/90 flex items-start gap-2.5">
              <Scale className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {isUr
                  ? 'ایڈمن کی جانب سے آج کا حقیقی فارم ریکارڈ (انڈوں کی فروخت، مارکیٹ قیمت اور اخراجات) درج ہونے کا انتظار ہے۔ شرعی 50/50 مضاربہ کے تحت کوئی مقررہ یا گارنٹی شدہ یومیہ رقم نہیں دی جاتی۔'
                  : "Awaiting Admin's actual daily farm record (eggs sold, market price & real farm expenses). Under 50/50 Shariah Mudarabah, daily distributions strictly reflect actual farm profit/loss with no fixed guaranteed payout."}
              </span>
            </div>
          )
        )}

        {/* Error Alert (Inline, No window.alert) */}
        {collectError && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-500/50 bg-rose-950/90 p-4 text-xs text-rose-200 shadow-xl animate-in fade-in">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
            <span>{collectError}</span>
          </div>
        )}

        {/* Success Toast */}
        {successInfo && (
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/50 bg-emerald-950/90 p-4 text-emerald-200 animate-in fade-in slide-in-from-top-2 shadow-xl">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-400 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <p className="text-sm font-bold text-emerald-300">
                {successInfo.farmOutcome === 'loss' || successInfo.cash === 0
                  ? isUr
                    ? `آج کا فارم ریکارڈ (${successInfo.farmRecordDate || ''}) محفوظ ہو گیا — ${successInfo.eggs} انڈے (خالص نقصان/برابر دن، Rs. 0 کریڈٹ)`
                    : `Daily farm cycle logged (${successInfo.farmRecordDate || ''}) — ${successInfo.eggs} Eggs Share (Rs. 0 wallet credit on Net Loss / Break-Even day).`
                  : isUr
                  ? `مبارک ہو! حقیقی فارم کارکردگی (${successInfo.farmRecordDate || ''}) کے مطابق ${successInfo.eggs} انڈوں کا 50/50 مضاربہ منافع (+Rs. ${successInfo.cash.toLocaleString()}) آپ کے والٹ میں شامل کر دیا گیا ہے۔`
                  : `Success! Based on actual farm performance (${successInfo.farmRecordDate || ''}), your 50/50 Mudarabah share for ${successInfo.eggs} Eggs (+Rs. ${successInfo.cash.toLocaleString()}) has been credited to your wallet.`}
              </p>
              {typeof successInfo.farmNetProfitOrLossPkr === 'number' && (
                <div className="text-[11px] text-emerald-200/80 font-mono">
                  {isUr ? 'فارم خالص نفع/نقصان:' : 'Farm Net P&L:'}{' '}
                  {successInfo.farmNetProfitOrLossPkr >= 0 ? '+' : '-'}Rs.{' '}
                  {Math.abs(successInfo.farmNetProfitOrLossPkr).toLocaleString()}
                  {typeof successInfo.mudarabahInvestorPoolPkr === 'number' &&
                    successInfo.mudarabahInvestorPoolPkr > 0 && (
                      <>
                        {' '}
                        • {isUr ? '50% انویسٹر پول:' : '50% Investor Pool:'} Rs.{' '}
                        {successInfo.mudarabahInvestorPoolPkr.toLocaleString()}
                      </>
                    )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* State 0: Banned or Suspended User Lock */}
        {userLocked && (
          <div className="rounded-2xl border border-rose-500/50 bg-rose-950/80 p-5 text-center space-y-2 shadow-lg">
            <div className="flex items-center justify-center gap-2 text-rose-300 font-bold text-sm">
              <ShieldAlert className="h-5 w-5 text-rose-400" />
              <span>
                {strings.accountLockedBanner.replace(
                  '{status}',
                  strings[
                    `status${(user.status || 'suspended').charAt(0).toUpperCase() + (user.status || 'suspended').slice(1)}` as keyof typeof strings
                  ] ||
                    user.status ||
                    'Suspended'
                )}
              </span>
            </div>
            <p className="text-xs text-rose-200/70">
              {isUr
                ? 'اکاؤنٹ پر پابندی یا معطلی کے باعث انڈوں کی یومیہ وصولی اور رقم نکلوانا مکمل طور پر بند ہے۔'
                : 'Due to account suspension or ban, daily egg collection and withdrawals are strictly locked.'}
            </p>
            <button
              disabled
              className="mt-2 w-full rounded-xl bg-rose-900/40 border border-rose-500/30 py-3 text-xs font-bold text-rose-300/60 cursor-not-allowed opacity-60"
            >
              {strings.lockedCollectBtn.replace('{status}', user.status || 'suspended')}
            </button>
          </div>
        )}

        {/* State 1: No active hens */}
        {!userLocked && liveActiveHens === 0 && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-950/40 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-amber-200 text-xs sm:text-sm">
              <AlertCircle className="h-5 w-5 shrink-0 text-amber-400" />
              <span>{strings.noHensYetAlert}</span>
            </div>
            <button
              onClick={onExplorePackages}
              className="rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-4 py-2 text-xs font-bold text-[#051a10] hover:opacity-90 transition-all cursor-pointer shadow-md shadow-[#d4af37]/20 whitespace-nowrap active:scale-95"
            >
              {strings.explorePackagesBtn}
            </button>
          </div>
        )}

        {/* State 2: Unpaid Medical Fee -> Collection Paused */}
        {!userLocked && liveActiveHens > 0 && hasUnpaidMedical && (
          <div className="rounded-2xl border border-rose-500/50 bg-rose-950/80 p-5 text-center space-y-3 shadow-lg">
            <div className="flex items-center justify-center gap-2 text-rose-300 font-bold text-sm">
              <AlertCircle className="h-5 w-5 text-rose-400 animate-pulse" />
              <span>
                {strings.profitPausedWarning.replace('{shedId}', unpaidShedId || 'Shed')}
              </span>
            </div>
            <p className="text-xs text-rose-200/80 max-w-md mx-auto">
              {isUr
                ? 'مرغیوں کی نگہداشت اور علاج کی 200 روپے فیس ادا کرنے کے بعد آپ کا یومیہ انڈوں کا منافع فوری بحال ہو جائے گا۔'
                : 'Medical treatment must be cleared to protect physical flock health. Pay Rs. 200 medical charges to resume daily egg collection.'}
            </p>
            {onPayMedical && (
              <button
                onClick={onPayMedical}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 via-amber-600 to-[#d4af37] px-6 py-2.5 text-xs font-black text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-rose-950/40"
              >
                <span>{strings.payMedicalFeeBtn}</span>
              </button>
            )}
          </div>
        )}

        {/* State 3: Has hens, healthy, ready to collect */}
        {!userLocked && liveActiveHens > 0 && !hasUnpaidMedical && canCollectNow && (
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={handleCollect}
              disabled={collecting || !hasFarmRecord}
              className="w-full relative group overflow-hidden rounded-2xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] p-4 sm:p-5 text-[#051a10] shadow-xl shadow-[#d4af37]/30 hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer font-black text-base sm:text-lg flex items-center justify-center gap-3 border-2 border-[#fff2b2] disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              {collecting ? (
                <>
                  <Loader2 className="h-6 w-6 sm:h-7 sm:w-7 text-[#051a10] animate-spin" />
                  <span>
                    {isUr ? 'مضاربہ حصہ وصول کیا جا رہا ہے...' : 'Collecting Daily Mudarabah Share...'}
                  </span>
                </>
              ) : !hasFarmRecord ? (
                <>
                  <Clock className="h-6 w-6 sm:h-7 sm:w-7 text-[#051a10]" />
                  <span>
                    {isUr
                      ? 'روزانہ فارم رپورٹ زیرِ انتظار (50/50 مضاربہ)'
                      : 'Awaiting Daily Farm Report (50/50 Mudarabah)'}
                  </span>
                </>
              ) : actualShare.farmOutcome === 'profit' ? (
                <>
                  <Egg className="h-6 w-6 sm:h-7 sm:w-7 text-[#051a10] group-hover:scale-110 transition-transform" />
                  <span>
                    {isUr
                      ? `آج کا 50/50 حصہ وصول کریں: ${effectiveEggs} انڈے (+Rs. ${effectiveNetCash.toLocaleString()})`
                      : `Collect Daily Share: ${effectiveEggs} Eggs (+Rs. ${effectiveNetCash.toLocaleString()})`}
                  </span>
                  <Sparkles className="h-5 w-5 text-[#051a10] group-hover:rotate-12 transition-transform" />
                </>
              ) : (
                <>
                  <Egg className="h-6 w-6 sm:h-7 sm:w-7 text-[#051a10]" />
                  <span>
                    {isUr
                      ? `آج کا فارم ریکارڈ درج کریں (${effectiveEggs} انڈے • Rs. 0 — خالص نقصان/برابر دن)`
                      : `Log Daily Farm Share (${effectiveEggs} Eggs • Rs. 0 — Net Loss / Break-Even)`}
                  </span>
                </>
              )}
            </button>

            {midCycleHens > 0 && (
              <p className="text-center text-[11px] text-[#f3df88]/80 font-medium">
                {strings.midCycleHensNoteFooter}
              </p>
            )}
          </div>
        )}

        {/* State 4: Has hens, healthy, waiting for 24h cycle from package activation or last collection -> Countdown */}
        {!userLocked && liveActiveHens > 0 && !hasUnpaidMedical && !canCollectNow && (
          <div className="rounded-2xl border border-[#d4af37]/30 bg-[#051a10]/70 p-4 text-center space-y-2">
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#f3df88]">
              <Clock className="h-4 w-4 text-[#d4af37]" />
              <span>{strings.nextCollectionIn}:</span>
            </div>
            <div className="text-2xl sm:text-3xl font-mono font-black tracking-wider text-[#d4af37] drop-shadow-md min-h-[36px] flex items-center justify-center tabular-nums">
              {formatTimer(
                eligibility.remainingHours,
                eligibility.remainingMinutes,
                eligibility.remainingSeconds
              )}
            </div>
            <p className="text-xs text-[#f4efe6]/60">
              {isUr
                ? 'قاعدہ: ہر 24 گھنٹے بعد حقیقی فارم ریکارڈ کے مطابق 50/50 مضاربہ حصہ وصول کرنے کا بٹن خود بخود فعال ہو جائے گا۔'
                : 'Rule: Collection unlocks every 24 hours and distributes strictly from actual recorded farm performance under 50/50 Mudarabah.'}
            </p>
            {midCycleHens > 0 && (
              <p className="text-[11px] text-[#f3df88]/80 font-medium pt-1 border-t border-[#d4af37]/20">
                {strings.midCycleHensNoteFooter}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
