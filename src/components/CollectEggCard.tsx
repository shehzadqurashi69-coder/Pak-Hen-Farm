import React from 'react';
import {
  UserAccount,
  EggCollectionRecord,
  FarmShed,
  DailyFarmRecord,
} from '../types/farm';
import {
  calculateActiveHens,
  isUserLocked,
  getUserActiveHensByShed,
} from '../utils/farmRules';
import {
  calculateUserDailyCollectionFromFarmRecord,
  resolveCollectionRecordDate,
} from '../utils/mudarabahRules';
import { t } from '../utils/translations';
import {
  Egg,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Scale,
  TrendingUp,
  TrendingDown,
  Wallet,
  Warehouse,
} from 'lucide-react';

interface CollectEggCardProps {
  user: UserAccount;
  sheds?: FarmShed[];
  latestFarmRecord?: DailyFarmRecord | null;
  collections?: EggCollectionRecord[];
  assignedShedIds?: string[];
  onCollected?: (record: EggCollectionRecord, updatedUser: UserAccount) => void;
  onExplorePackages: () => void;
  onViewLedger?: () => void;
  lang: 'en' | 'ur';
  hasUnpaidMedical?: boolean;
  unpaidShedId?: string;
  onPayMedical?: () => void;
}

export const CollectEggCard: React.FC<CollectEggCardProps> = ({
  user,
  latestFarmRecord = null,
  collections = [],
  assignedShedIds = [],
  onExplorePackages,
  onViewLedger,
  lang,
  hasUnpaidMedical = false,
  unpaidShedId,
  onPayMedical,
}) => {
  const strings = t[lang];
  const isUr = lang === 'ur';

  const now = new Date();
  const userLocked = isUserLocked(user);
  const allPackages = user.packages || [];
  const liveActiveHens =
    allPackages.length > 0
      ? calculateActiveHens(allPackages, now)
      : Math.max(0, Number(user.activeHens) || 0);

  const hensByShed = getUserActiveHensByShed({ activeHens: liveActiveHens, packages: allPackages }, now);
  const resolvedSheds =
    assignedShedIds.length > 0
      ? assignedShedIds
      : Object.keys(hensByShed)
          .filter((sid) => hensByShed[sid] > 0)
          .sort();

  const targetShedId = latestFarmRecord?.shedId || 'ALL';
  const hensForRecord =
    targetShedId && targetShedId !== 'ALL'
      ? hensByShed[targetShedId] || 0
      : liveActiveHens;

  // Actual 50/50 Mudarabah farm performance share (shed-scoped, NEVER fixed Rs. 30/egg)
  const actualShare = calculateUserDailyCollectionFromFarmRecord(
    hensForRecord > 0 ? hensForRecord : liveActiveHens,
    latestFarmRecord
  );
  const hasFarmRecord = actualShare.hasFarmRecord && !!latestFarmRecord;

  // Find the most recent shed-scoped auto-credited or daily ledger record by canonical record date DESC
  const shedFilteredCollections = collections
    .filter((c) => {
      const sid = (c.shedId || '').trim();
      if (!sid || sid === 'ALL' || resolvedSheds.length === 0) return true;
      return resolvedSheds.includes(sid);
    })
    .sort((a, b) => {
      const dateDiff = resolveCollectionRecordDate(b).localeCompare(resolveCollectionRecordDate(a));
      if (dateDiff !== 0) return dateDiff;
      return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
    });
  const latestCreditRecord =
    shedFilteredCollections.find((c) => c.autoCredited) || shedFilteredCollections[0] || null;
  const matchesLatestFarmDate =
    !!latestFarmRecord &&
    !!latestCreditRecord &&
    resolveCollectionRecordDate(latestCreditRecord) === latestFarmRecord.recordDate;

  const displayedWalletShare = matchesLatestFarmDate
    ? Number(latestCreditRecord?.cashEarned) || 0
    : actualShare.finalWalletCreditPkr;

  const shedLabelText =
    resolvedSheds.length > 0 ? resolvedSheds.join(', ') : isUr ? 'کوئی شیڈ نہیں' : 'No Shed';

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
                {isUr ? 'خودکار یومیہ 50/50 مضاربہ تقسیم' : 'Automatic Daily Wallet Credit'}
              </h2>
              <p className="text-xs text-[#f3df88]/85 font-medium">
                {isUr
                  ? 'حقیقی فارم کارکردگی • 50/50 مضاربہ نفع و نقصان شراکت داری • ایڈمن کے یومیہ اندراج پر والٹ میں خودکار کریڈٹ (کوئی انتظار یا ٹائمر نہیں)'
                  : 'Actual Farm Performance • 50/50 Mudarabah Profit & Loss Sharing • Auto-Credited Directly to Wallet on Admin Daily Farm Entry'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#d4af37]/30 bg-[#051a10]/80 px-3 py-1.5 text-xs font-bold text-[#f3df88]">
            <Warehouse className="h-4 w-4 text-[#d4af37]" />
            <span>
              {liveActiveHens > 0
                ? isUr
                  ? `${liveActiveHens} فعال مرغیاں • ${shedLabelText}`
                  : `${liveActiveHens} Active Hens • ${shedLabelText}`
                : isUr
                ? '0 فعال مرغیاں • 50/50 مضاربہ'
                : '0 Active Hens • 50/50 Mudarabah'}
            </span>
          </div>
        </div>

        {/* Shed-Specific Actual Farm Performance Summary Strip */}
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
                <div className="flex items-center gap-2 font-bold text-[#f3df88] flex-wrap">
                  {actualShare.farmOutcome === 'loss' ? (
                    <TrendingDown className="h-4 w-4 text-rose-400" />
                  ) : (
                    <TrendingUp className="h-4 w-4 text-emerald-400" />
                  )}
                  <span>
                    {isUr
                      ? `آپ کے شیڈ کی تازہ فارم رپورٹ (${latestFarmRecord.recordDate})`
                      : `Latest Shed Farm Performance (${latestFarmRecord.recordDate})`}
                  </span>
                  <span className="rounded-md border border-[#d4af37]/40 bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-mono font-black text-[#f3df88]">
                    {latestFarmRecord.shedId === 'ALL'
                      ? isUr
                        ? 'تمام شیڈز'
                        : 'All Active Sheds'
                      : latestFarmRecord.shedId}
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
                      ? 'خالص منافع • خودکار 50/50 تقسیم'
                      : 'Net Profit • Auto 50/50 Split'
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
                    {isUr ? 'فروخت شدہ انڈے (مارکیٹ ریٹ)' : 'Eggs Sold (Market Rate)'}
                  </span>
                  <span className="font-mono font-bold text-[#f3df88]">
                    {latestFarmRecord.eggsSold.toLocaleString()} • Rs. {latestFarmRecord.eggMarketPricePkr}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618]/90 border border-[#d4af37]/15 p-2">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'شیڈ خالص نفع/نقصان' : 'Shed Net P&L'}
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
                    {actualShare.farmOutcome === 'loss'
                      ? isUr
                        ? 'آپ کا نقصان حصہ'
                        : 'Your Loss Share'
                      : isUr
                      ? 'آپ کا 50% انویسٹر حصہ'
                      : 'Your 50% Pool Share'}
                  </span>
                  <span
                    className={`font-mono font-black ${
                      actualShare.farmOutcome === 'loss'
                        ? 'text-rose-300'
                        : displayedWalletShare > 0
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {actualShare.farmOutcome === 'loss'
                      ? `-Rs. ${Math.max(
                          matchesLatestFarmDate
                            ? Math.max(
                                Number(latestCreditRecord?.shedLossDeduction) || 0,
                                (Number(latestCreditRecord?.walletDeductionPkr) || 0) +
                                  (Number(latestCreditRecord?.capitalLossDeductionPkr) || 0)
                              )
                            : 0,
                          actualShare.proportionalFarmLossPkr
                        ).toLocaleString()}`
                      : `Rs. ${displayedWalletShare.toLocaleString()}`}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-950/35 px-4 py-3 text-xs text-amber-200/90 flex items-start gap-2.5">
              <Scale className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {isUr
                  ? `آپ کے مختص شیڈ (${shedLabelText}) کے لیے ایڈمن کے یومیہ فارم ریکارڈ کا انتظار ہے۔ جیسے ہی ایڈمن آج کی حقیقی فارم رپورٹ شائع کرے گا، آپ کا 50/50 مضاربہ حصہ خودکار آپ کے والٹ میں جمع ہو جائے گا۔`
                  : `Awaiting Admin's Daily Farm Entry for your assigned shed (${shedLabelText}). The moment Admin publishes actual egg sales, market price & expenses for your shed, your 50/50 Mudarabah share auto-credits directly to your wallet.`}
              </span>
            </div>
          )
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
                ? 'اکاؤنٹ پر پابندی یا معطلی کے باعث یومیہ خودکار منافع کی تقسیم اور رقم نکلوانا معطل ہے۔'
                : 'Due to account suspension or ban, daily Mudarabah distributions and withdrawals are strictly locked.'}
            </p>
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
              type="button"
              onClick={onExplorePackages}
              className="rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b38f20] px-4 py-2 text-xs font-bold text-[#051a10] hover:opacity-90 transition-all cursor-pointer shadow-md shadow-[#d4af37]/20 whitespace-nowrap active:scale-95"
            >
              {strings.explorePackagesBtn}
            </button>
          </div>
        )}

        {/* State 2: Unpaid Medical Fee -> Auto-Distribution Paused */}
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
                ? 'مرغیوں کی نگہداشت اور علاج کی 200 روپے فیس ادا کرنے کے بعد آپ کا یومیہ خودکار منافع فوری بحال ہو جائے گا۔'
                : 'Medical treatment must be cleared to protect physical flock health. Pay Rs. 200 medical charges to resume daily Mudarabah distributions.'}
            </p>
            {onPayMedical && (
              <button
                type="button"
                onClick={onPayMedical}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 via-amber-600 to-[#d4af37] px-6 py-2.5 text-xs font-black text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-lg shadow-rose-950/40"
              >
                <span>{strings.payMedicalFeeBtn}</span>
              </button>
            )}
          </div>
        )}

        {/* State 3: Active & Healthy — Automatic Daily Credit Confirmation Strip (No 24h Timer / No Manual Waiting) */}
        {!userLocked && liveActiveHens > 0 && !hasUnpaidMedical && (
          <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-r from-emerald-950/60 via-[#072617] to-[#051a10] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-lg">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-extrabold text-emerald-300">
                    {latestCreditRecord
                      ? isUr
                        ? `آخری خودکار والٹ کریڈٹ: +Rs. ${(Number(latestCreditRecord.cashEarned) || 0).toLocaleString()} (${latestCreditRecord.dailyFarmRecordDate || latestCreditRecord.date})`
                        : `Latest Auto-Credit: +Rs. ${(Number(latestCreditRecord.cashEarned) || 0).toLocaleString()} (${latestCreditRecord.dailyFarmRecordDate || latestCreditRecord.date})`
                      : isUr
                      ? 'خودکار والٹ کریڈٹ فعال ہے — دستی وصولی کی ضرورت نہیں'
                      : 'Automatic Wallet Credit Active — No Manual Collection Needed'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#d4af37]/20 border border-[#d4af37]/40 px-2 py-0.5 text-[10px] font-bold text-[#f3df88]">
                    <Sparkles className="h-3 w-3" />
                    <span>{isUr ? 'مسلسل مضاربہ' : 'Ongoing Mudarabah'}</span>
                  </span>
                </div>
                <p className="text-[11px] text-[#f4efe6]/75 leading-relaxed">
                  {isUr
                    ? `جیسے ہی ایڈمن آپ کے شیڈ (${shedLabelText}) کا یومیہ فارم ریکارڈ شائع کرتا ہے، آپ کا منصفانہ فی مرغی 50/50 مضاربہ حصہ فوراً والٹ میں شامل ہو جاتا ہے۔`
                    : `Whenever Admin publishes a Daily Farm Entry for ${shedLabelText}, your fair per-hen 50/50 Mudarabah share for that shed is instantly posted to your Wallet Balance and Ledger.`}
                </p>
              </div>
            </div>

            {onViewLedger && (
              <button
                type="button"
                onClick={onViewLedger}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#d4af37] px-4 py-2.5 text-xs font-black text-[#051a10] hover:brightness-105 active:scale-95 transition-all cursor-pointer shadow-md shadow-[#d4af37]/25 whitespace-nowrap shrink-0"
              >
                <Wallet className="h-4 w-4" />
                <span>{isUr ? 'شفافیت لیجر دیکھیں' : 'View Wallet & Ledger'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
