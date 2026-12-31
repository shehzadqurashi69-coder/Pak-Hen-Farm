import React, { useMemo, useState } from 'react';
import {
  UserAccount,
  DailyFarmRecord,
  MudarabahPeriodRecord,
  MudarabahReserveState,
  WithdrawalRequest,
  HenOrder,
  CapitalExitRequest,
} from '../types/farm';
import { buildAdminTransparencySummary } from '../utils/mudarabahRules';
import { normalizePackagesList, safeArray, safeFixed, safeLower, safeMoney } from '../utils/safeFormat';
import { PurchasedPackage } from '../types/farm';
import {
  Scale,
  Users,
  Wallet,
  TrendingUp,
  TrendingDown,
  Search,
  CheckCircle2,
  Clock,
  Landmark,
  Egg,
  CalendarClock,
  RefreshCw,
  FileCheck2,
  ArrowUpRight,
} from 'lucide-react';

interface AdminTransparencyLedgerProps {
  lang: 'en' | 'ur';
  usersList: UserAccount[];
  dailyFarmRecords: DailyFarmRecord[];
  mudarabahPeriods: MudarabahPeriodRecord[];
  withdrawals: WithdrawalRequest[];
  orders: HenOrder[];
  capitalExits: CapitalExitRequest[];
  reserve: MudarabahReserveState;
  isRefreshing: boolean;
  onRefresh: () => void;
  onJumpToTab?: (tab: 'orders' | 'withdrawals' | 'capital_exits' | 'daily_farm_entry' | 'users') => void;
}

export const AdminTransparencyLedger: React.FC<AdminTransparencyLedgerProps> = ({
  lang,
  usersList,
  dailyFarmRecords,
  mudarabahPeriods,
  withdrawals,
  orders,
  capitalExits,
  reserve,
  isRefreshing,
  onRefresh,
  onJumpToTab,
}) => {
  const isUr = lang === 'ur';
  const [searchQuery, setSearchQuery] = useState('');
  const [investorFilter, setInvestorFilter] = useState<
    'all' | 'active_capital' | 'accepted' | 'pending_agreement'
  >('all');

  const summary = useMemo(
    () =>
      buildAdminTransparencySummary({
        users: safeArray<UserAccount>(usersList).map((u) => ({
          ...u,
          packages: normalizePackagesList<PurchasedPackage>(u?.packages),
        })),
        dailyFarmRecords: safeArray<DailyFarmRecord>(dailyFarmRecords),
        mudarabahPeriods: safeArray<MudarabahPeriodRecord>(mudarabahPeriods),
        withdrawals: safeArray<WithdrawalRequest>(withdrawals),
        orders: safeArray<HenOrder>(orders),
        capitalExits: safeArray<CapitalExitRequest>(capitalExits),
        reserve,
      }),
    [usersList, dailyFarmRecords, mudarabahPeriods, withdrawals, orders, capitalExits, reserve]
  );

  const filteredInvestors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const ledger = Array.isArray(summary?.investorLedger) ? summary.investorLedger : [];
    return ledger.filter((row) => {
      if (investorFilter === 'active_capital' && row.activeCapitalPkr <= 0 && row.activeHens <= 0) {
        return false;
      }
      if (investorFilter === 'accepted' && !row.agreementAccepted) {
        return false;
      }
      if (investorFilter === 'pending_agreement' && row.agreementAccepted) {
        return false;
      }
      if (!q) return true;
      return (
        safeLower(row.fullName).includes(q) ||
        safeLower(row.email).includes(q) ||
        safeLower(row.phone).includes(q) ||
        safeLower(row.lockedPayoutAccount).includes(q)
      );
    });
  }, [summary.investorLedger, searchQuery, investorFilter]);

  const farm = summary.farmProductionSummary;
  const payouts = summary.payoutAndSettlementSummary;

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header Banner */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f3df88] to-[#d4af37] text-[#051a10] shadow-lg shadow-[#d4af37]/25">
            <Scale className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-xl font-black text-[#f4efe6]">
              {isUr
                ? 'ایڈمن مکمل مضاربہ شفافیت لیجر (Admin Transparency Ledger)'
                : 'Admin Mudarabah Transparency Ledger'}
            </h3>
            <p className="text-xs text-[#f4efe6]/70">
              {isUr
                ? 'کل انویسٹر پول، ہر سرمایہ کار کا ریکارڈ، حقیقی فارم پیداوار/اخراجات، پے آؤٹ منظوری اور حتمی سیٹلمنٹس — تمام سابقہ ڈیٹا مکمل محفوظ ہے۔'
                : 'Live consolidated view of total investor pool, per-investor records, farm production & expenses, payout approvals, and final settlements (all legacy records preserved).'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4af37]/45 bg-[#051a10] px-3.5 py-2 text-xs font-bold text-[#f3df88] hover:border-[#d4af37] transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? (isUr ? 'اپڈیٹ ہو رہا ہے...' : 'Refreshing...') : isUr ? 'لیجر ریفریش کریں' : 'Refresh Ledger'}</span>
        </button>
      </div>

      {/* Section 1: Total Pool & Reserve Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f3df88] uppercase">
            <Landmark className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>{isUr ? 'کل انویسٹر پول' : 'Total Investor Pool'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono whitespace-nowrap text-[#f4efe6]">
            Rs. {summary.totalInvestorPoolCapitalPkr.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {summary.totalActiveHens.toLocaleString()} {isUr ? 'فعال مرغیاں' : 'Active Hens'} •{' '}
            {summary.activeInvestorsCount} {isUr ? 'فعال سرمایہ کار' : 'Active Investors'}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 uppercase">
            <Scale className="h-3.5 w-3.5" />
            <span>{isUr ? 'پرافٹ ریزرو بیلنس' : 'Profit Reserve'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono whitespace-nowrap text-emerald-300">
            Rs. {summary.profitReserveBalancePkr.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {isUr ? 'نقصان کی صورت میں پہلا تحفظ' : 'First-loss absorption buffer'}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300 uppercase">
            <Wallet className="h-3.5 w-3.5" />
            <span>{isUr ? 'کل والٹ بیلنسز' : 'Total Wallet Balances'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono whitespace-nowrap text-[#f3df88]">
            Rs. {summary.totalWalletLiabilitiesPkr.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {isUr ? 'تمام صارفین کے محفوظ بیلنس' : 'All preserved user balances'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f3df88] uppercase">
            <FileCheck2 className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>{isUr ? 'معاہدہ منظوری' : 'Agreement Signed'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono whitespace-nowrap text-[#f4efe6]">
            {summary.agreementAcceptedCount} / {summary.totalUsersCount}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {isUr ? 'شرعی 50/50 مضاربہ قبول شدہ' : 'Accepted 50/50 Agreement'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4 space-y-1 col-span-2 lg:col-span-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f3df88] uppercase">
            <CalendarClock className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>{isUr ? 'مکمل سیٹلمنٹس' : 'Final Settlements'}</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono whitespace-nowrap text-[#f4efe6]">
            {payouts.settledMudarabahPeriodsCount + payouts.settledCapitalExitsCount}
          </div>
          <div className="text-[11px] text-[#f4efe6]/60">
            {payouts.settledMudarabahPeriodsCount} {isUr ? 'ادوار' : 'Periods'} •{' '}
            {payouts.settledCapitalExitsCount} {isUr ? 'ایگزٹ' : 'Exits'}
          </div>
        </div>
      </div>

      {/* Section 2: Farm Production & Real Expense Summary + Payout Approvals Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Farm Production & Expenses Card */}
        <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
            <div className="flex items-center gap-2">
              <Egg className="h-5 w-5 text-[#d4af37]" />
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-[#f4efe6]">
                  {isUr ? 'فارم پیداوار اور حقیقی اخراجات کا خلاصہ' : 'Farm Production & Real Expense Summary'}
                </h4>
                <p className="text-[11px] text-[#f4efe6]/60">
                  {farm.recordsCount > 0
                    ? `${farm.recordsCount} ${isUr ? 'ریکارڈز' : 'Recorded Entries'} • ${isUr ? 'تازہ ترین:' : 'Latest:'} ${farm.latestRecordDate}`
                    : isUr
                    ? 'ابھی کوئی یومیہ فارم ریکارڈ درج نہیں ہوا'
                    : 'No daily farm records logged yet'}
                </p>
              </div>
            </div>
            {onJumpToTab && (
              <button
                type="button"
                onClick={() => onJumpToTab('daily_farm_entry')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/40 bg-[#051a10] px-2.5 py-1 text-[11px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
              >
                <span>{isUr ? 'نیا اندراج' : 'Add Entry'}</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#051a10]/80 border border-[#d4af37]/15 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'تازہ زندہ مرغیاں / اموات' : 'Alive Hens / Mortality'}
              </span>
              <span className="font-mono font-bold text-[#f4efe6]">
                {farm.latestAliveHens.toLocaleString()} /{' '}
                <span className="text-rose-300">{farm.totalNaturalMortality.toLocaleString()}</span>
              </span>
            </div>
            <div className="rounded-xl bg-[#051a10]/80 border border-[#d4af37]/15 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'انڈے پیداوار / فروخت' : 'Eggs Produced / Sold'}
              </span>
              <span className="font-mono font-bold text-[#f3df88]">
                {farm.totalEggsProduced.toLocaleString()} / {farm.totalEggsSold.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#051a10]/80 border border-[#d4af37]/15 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'کل آمدن (Gross Revenue)' : 'Gross Revenue'}
              </span>
              <span className="font-mono font-bold text-emerald-300">
                Rs. {farm.totalGrossRevenuePkr.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Itemized Expenses */}
          <div className="rounded-2xl bg-[#051a10]/70 border border-rose-500/20 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-rose-300">
              <span>{isUr ? 'کل حقیقی اخراجات (Expenses Breakdown)' : 'Real Operational Expenses Breakdown'}</span>
              <span className="font-mono">Rs. {farm.totalExpensesPkr.toLocaleString()}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-[#f4efe6]/80">
              <div>
                <span className="text-[#f4efe6]/50 block">{isUr ? 'فیڈ' : 'Feed'}</span>
                <span>Rs. {farm.totalFeedCostPkr.toLocaleString()}</span>
              </div>
              <div>
                <span className="text-[#f4efe6]/50 block">{isUr ? 'میڈیسن/ویکسین' : 'Med/Vaccine'}</span>
                <span>Rs. {farm.totalMedicineCostPkr.toLocaleString()}</span>
              </div>
              <div>
                <span className="text-[#f4efe6]/50 block">{isUr ? 'تنخواہیں' : 'Salaries'}</span>
                <span>Rs. {farm.totalSalariesPkr.toLocaleString()}</span>
              </div>
              <div>
                <span className="text-[#f4efe6]/50 block">{isUr ? 'دیگر' : 'Other'}</span>
                <span>Rs. {farm.totalOtherExpensesPkr.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Cumulative Net P&L & 50/50 Shares */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-[#051a10] border border-[#d4af37]/25 p-2.5">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'مجموعی خالص نفع/نقصان' : 'Cumulative Net P&L'}
              </span>
              <span
                className={`font-mono font-black ${
                  farm.cumulativeNetProfitOrLossPkr >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {farm.cumulativeNetProfitOrLossPkr >= 0 ? '+' : '-'}Rs.{' '}
                {Math.abs(farm.cumulativeNetProfitOrLossPkr).toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#051a10] border border-[#d4af37]/25 p-2.5">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? '50% مضارب حصہ' : '50% Mudarib'}
              </span>
              <span className="font-mono font-black text-[#f3df88]">
                Rs. {farm.totalMudaribSharePkr.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#051a10] border border-[#d4af37]/25 p-2.5">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? '50% انویسٹر پول' : '50% Investor Pool'}
              </span>
              <span className="font-mono font-black text-emerald-300">
                Rs. {farm.totalInvestorPoolSharePkr.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Payout Approvals & Final Settlements Card */}
        <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-[#d4af37]" />
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-[#f4efe6]">
                  {isUr ? 'پے آؤٹ منظوری اور حتمی سیٹلمنٹس' : 'Payout Approvals & Final Settlements'}
                </h4>
                <p className="text-[11px] text-[#f4efe6]/60">
                  {isUr
                    ? 'ڈپازٹس، منافع نکلوائی اور 2 ماہ سرمایہ واپسی کی صورتحال'
                    : 'Deposits, profit withdrawals & 2-month capital exit settlements'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {onJumpToTab && (
                <button
                  type="button"
                  onClick={() => onJumpToTab('withdrawals')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/40 bg-[#051a10] px-2.5 py-1 text-[11px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
                >
                  <span>{isUr ? 'پے آؤٹس' : 'Payouts'}</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              )}
              {onJumpToTab && (
                <button
                  type="button"
                  onClick={() => onJumpToTab('capital_exits')}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-950/60 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:border-sky-400 cursor-pointer"
                >
                  <span>{isUr ? 'کیپٹل ایگزٹ' : 'Capital Exits'}</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl bg-[#051a10]/80 border border-emerald-500/25 p-3.5 space-y-1">
              <span className="text-[10px] font-bold text-emerald-300 uppercase block">
                {isUr ? 'منظور شدہ ڈپازٹس' : 'Approved Deposits'}
              </span>
              <div className="text-lg font-black font-mono text-emerald-300">
                Rs. {payouts.approvedDepositsPkr.toLocaleString()}
              </div>
              <span className="text-[11px] text-[#f4efe6]/60">
                {payouts.approvedDepositsCount} {isUr ? 'آرڈرز' : 'orders'} •{' '}
                {payouts.pendingOrdersCount} {isUr ? 'زیرِ التواء' : 'pending'}
              </span>
            </div>

            <div className="rounded-2xl bg-[#051a10]/80 border border-[#d4af37]/25 p-3.5 space-y-1">
              <span className="text-[10px] font-bold text-[#f3df88] uppercase block">
                {isUr ? 'ادا شدہ منافع پے آؤٹس' : 'Paid Profit Withdrawals'}
              </span>
              <div className="text-lg font-black font-mono text-[#f3df88]">
                Rs. {payouts.paidWithdrawalsPkr.toLocaleString()}
              </div>
              <span className="text-[11px] text-[#f4efe6]/60">
                {payouts.paidWithdrawalsCount} {isUr ? 'مکمل ادائیگیاں' : 'completed payouts'}
              </span>
            </div>

            <div className="rounded-2xl bg-[#051a10]/80 border border-amber-500/30 p-3.5 space-y-1">
              <span className="text-[10px] font-bold text-amber-300 uppercase block">
                {isUr ? 'زیرِ التواء نکلوائی' : 'Pending Withdrawals'}
              </span>
              <div className="text-lg font-black font-mono text-amber-300">
                Rs. {payouts.pendingWithdrawalsPkr.toLocaleString()}
              </div>
              <span className="text-[11px] text-[#f4efe6]/60">
                {payouts.pendingWithdrawalsCount} {isUr ? 'درخواستیں منظوری کی منتظر' : 'awaiting approval'}
              </span>
            </div>

            <div className="rounded-2xl bg-[#051a10]/80 border border-sky-500/30 p-3.5 space-y-1">
              <span className="text-[10px] font-bold text-sky-300 uppercase block">
                {isUr ? '2 ماہ سرمایہ واپسی' : '2-Month Capital Exits'}
              </span>
              <div className="text-lg font-black font-mono text-sky-300">
                Rs. {payouts.activeCapitalExitsPkr.toLocaleString()}
              </div>
              <span className="text-[11px] text-[#f4efe6]/60">
                {payouts.activeCapitalExitsCount} {isUr ? 'نوٹس فعال' : 'in notice'} •{' '}
                {payouts.settledCapitalExitsCount} {isUr ? 'سیٹل شدہ' : 'settled'} (Rs.{' '}
                {payouts.settledCapitalExitsPkr.toLocaleString()})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Per-Investor Transparency Ledger Table (Preserving All Legacy Records) */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-[#d4af37]" />
            <div>
              <h4 className="text-base font-extrabold text-[#f4efe6]">
                {isUr
                  ? `فی سرمایہ کار شفافیت ریکارڈ (${filteredInvestors.length} / ${summary.investorLedger.length})`
                  : `Per-Investor Transparency Records (${filteredInvestors.length} / ${summary.investorLedger.length})`}
              </h4>
              <p className="text-xs text-[#f4efe6]/60">
                {isUr
                  ? 'سرمایہ، پول شیئر %، والٹ بیلنس، ادا شدہ نکلوائی، نقصان ایڈجسٹمنٹ اور معاہدہ منظوری۔'
                  : 'Active capital, pool weightage %, preserved wallet balance, withdrawals, loss adjustments & Mudarabah agreement status.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#f3df88]/60 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isUr ? 'نام، ای میل یا فون تلاش کریں...' : 'Search name, email or account...'}
                aria-label={isUr ? 'سرمایہ کار تلاش کریں' : 'Search investor ledger'}
                className="rounded-xl border border-[#d4af37]/35 bg-[#051a10] pl-8 pr-3 py-1.5 text-xs text-[#f4efe6] placeholder-[#f4efe6]/40 focus:border-[#d4af37] focus:outline-none w-52 sm:w-60"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-[#d4af37]/25 bg-[#051a10] p-1 text-[11px] font-bold">
              {(
                [
                  { id: 'all', labelEn: 'All', labelUr: 'سب' },
                  { id: 'active_capital', labelEn: 'Active Pool', labelUr: 'فعال پول' },
                  { id: 'accepted', labelEn: 'Signed', labelUr: 'منظور شدہ' },
                  { id: 'pending_agreement', labelEn: 'Unsigned', labelUr: 'غیر منظور' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setInvestorFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 transition-all cursor-pointer ${
                    investorFilter === f.id
                      ? 'bg-[#d4af37] text-[#051a10]'
                      : 'text-[#f4efe6]/70 hover:text-[#f4efe6]'
                  }`}
                >
                  {isUr ? f.labelUr : f.labelEn}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredInvestors.length === 0 ? (
          <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/60 p-8 text-center text-xs text-[#f4efe6]/60">
            {isUr
              ? 'اس فلٹر کے مطابق کوئی سرمایہ کار ریکارڈ نہیں ملا۔'
              : 'No investor records match your current search or filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#d4af37]/25 text-[11px] uppercase text-[#f3df88]/85">
                  <th className="py-2.5 px-3">{isUr ? 'سرمایہ کار' : 'Investor'}</th>
                  <th className="py-2.5 px-3 text-right">{isUr ? 'فعال مرغیاں / سرمایہ' : 'Active Hens / Capital'}</th>
                  <th className="py-2.5 px-3 text-right">{isUr ? 'پول حصہ %' : 'Pool Share'}</th>
                  <th className="py-2.5 px-3 text-right">{isUr ? 'والٹ بیلنس' : 'Wallet Balance'}</th>
                  <th className="py-2.5 px-3 text-right">{isUr ? 'ادائیگیاں / زیرِ التواء' : 'Withdrawn / Pending'}</th>
                  <th className="py-2.5 px-3 text-right">{isUr ? 'نقصان کٹوتی' : 'Loss Adj.'}</th>
                  <th className="py-2.5 px-3 text-center">{isUr ? 'مضاربہ معاہدہ' : 'Agreement'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d4af37]/15">
                {filteredInvestors.slice(0, 80).map((row) => (
                  <tr key={row.userId} className="hover:bg-[#051a10]/55 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-bold text-[#f4efe6]">{row.fullName}</div>
                      <div className="text-[11px] text-[#f4efe6]/55 font-mono">{row.email}</div>
                      {row.lockedPayoutAccount && (
                        <div className="text-[10px] text-[#f3df88]/70 font-mono">
                          {isUr ? 'اکاؤنٹ:' : 'Acct:'} {row.lockedPayoutAccount}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <div className="font-bold text-[#f3df88]">
                        Rs. {safeMoney(row?.activeCapitalPkr)}
                      </div>
                      <div className="text-[11px] text-[#f4efe6]/60">
                        {safeMoney(row?.activeHens)} {isUr ? 'مرغیاں' : 'Hens'} ({row?.packagesCount ?? 0}{' '}
                        {isUr ? 'پیکج' : 'pkgs'})
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-emerald-300">
                      {safeFixed(row?.poolSharePercent, 2)}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#f4efe6]">
                      Rs. {safeMoney(row?.walletBalancePkr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <div className="text-emerald-300">
                        Rs. {row.totalPaidWithdrawalsPkr.toLocaleString()}
                      </div>
                      {row.pendingWithdrawalsPkr > 0 && (
                        <div className="text-[10px] text-amber-300">
                          {isUr ? 'زیرِ التواء:' : 'Pend:'} Rs. {row.pendingWithdrawalsPkr.toLocaleString()}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      {row.capitalLossAdjustmentsPkr > 0 ? (
                        <span className="text-rose-300 font-bold">
                          -Rs. {row.capitalLossAdjustmentsPkr.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-[#f4efe6]/45">Rs. 0</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {row.agreementAccepted ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{isUr ? 'قبول شدہ' : 'Accepted'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-950/50 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                          <Clock className="h-3 w-3" />
                          <span>{isUr ? 'زیرِ انتظار' : 'Pending'}</span>
                        </span>
                      )}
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
