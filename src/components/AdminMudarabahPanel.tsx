import React, { useMemo, useState } from 'react';
import {
  UserAccount,
  MudarabahPeriodInput,
  MudarabahPeriodRecord,
  MudarabahReserveState,
  CapitalExitRequest,
} from '../types/farm';
import {
  calculateMudarabahDistribution,
  calculateCapitalExitNoticeSchedule,
  calculateCapitalExitSettlement,
} from '../utils/mudarabahRules';
import {
  apiSettleMudarabahPeriod,
  apiAdjustMudarabahReserve,
  apiSettleCapitalExit,
  apiCancelCapitalExit,
  getFriendlyErrorMessage,
} from '../services/api';
import { useActionLock, useKeyedActionLock } from '../utils/actionLock';
import {
  Scale,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  ShieldAlert,
  CalendarClock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wallet,
  Loader2,
  Landmark,
  Coins,
  RefreshCw,
} from 'lucide-react';

interface AdminMudarabahPanelProps {
  adminUser: UserAccount;
  lang: 'en' | 'ur';
  usersList: UserAccount[];
  reserve: MudarabahReserveState;
  periods: MudarabahPeriodRecord[];
  capitalExits: CapitalExitRequest[];
  onDataChanged: (updated?: {
    reserve?: MudarabahReserveState;
    newPeriod?: MudarabahPeriodRecord;
    updatedExit?: CapitalExitRequest;
    cancelledExitId?: string;
  }) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
}

function getDefaultPeriodDates(): { start: string; end: string; label: string } {
  const now = new Date();
  const endStr = now.toISOString().slice(0, 10);
  const startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const startStr = startDate.toISOString().slice(0, 10);
  const monthLabel = now.toLocaleString('en-US', { month: 'short', year: 'numeric' });
  return {
    start: startStr,
    end: endStr,
    label: `${monthLabel} Mudarabah Settlement`,
  };
}

export const AdminMudarabahPanel: React.FC<AdminMudarabahPanelProps> = ({
  adminUser,
  lang,
  usersList,
  reserve,
  periods,
  capitalExits,
  onDataChanged,
  onRefresh,
  isRefreshing,
}) => {
  const isUr = lang === 'ur';
  const defaults = useMemo(() => getDefaultPeriodDates(), []);

  // Section 1: Real Farm P&L & 50/50 Mudarabah Settlement Form
  const [periodLabel, setPeriodLabel] = useState(defaults.label);
  const [periodStartDate, setPeriodStartDate] = useState(defaults.start);
  const [periodEndDate, setPeriodEndDate] = useState(defaults.end);
  const [eggsSold, setEggsSold] = useState('');
  const [actualMarketPricePkr, setActualMarketPricePkr] = useState('28');
  const [otherFarmIncomePkr, setOtherFarmIncomePkr] = useState('0');
  const [feedCostPkr, setFeedCostPkr] = useState('');
  const [medicineVaccinesCostPkr, setMedicineVaccinesCostPkr] = useState('0');
  const [staffSalariesCostPkr, setStaffSalariesCostPkr] = useState('0');
  const [otherOperationalExpensesPkr, setOtherOperationalExpensesPkr] = useState('0');
  const [naturalMortalityLossAdjustmentPkr, setNaturalMortalityLossAdjustmentPkr] = useState('0');
  const [reserveAllocationPercent, setReserveAllocationPercent] = useState('0');
  const [mudaribNegligenceRecorded, setMudaribNegligenceRecorded] = useState(false);
  const [negligenceNote, setNegligenceNote] = useState('');
  const [periodNotes, setPeriodNotes] = useState('');

  // Section 2: Reserve Adjustment Form
  const [reserveDeltaInput, setReserveDeltaInput] = useState('');
  const [reserveAdjustNote, setReserveAdjustNote] = useState('');

  // Section 3: Capital Exit Settlement Inputs (per request)
  const [exitAdjOverrides, setExitAdjOverrides] = useState<Record<string, string>>({});
  const [exitAdminNotes, setExitAdminNotes] = useState<Record<string, string>>({});
  const [exitEarlyOverrides, setExitEarlyOverrides] = useState<Record<string, boolean>>({});

  // Feedback states
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { isSubmitting: isSettlingPeriod, runLocked: runSettlePeriodLocked } = useActionLock();
  const { isSubmitting: isAdjustingReserve, runLocked: runReserveLocked } = useActionLock();
  const { isKeyLocked: isExitLocked, runKeyLocked: runExitLocked } = useKeyedActionLock();

  const periodInput: MudarabahPeriodInput = useMemo(() => {
    const startIso = periodStartDate
      ? new Date(`${periodStartDate}T00:00:00.000Z`).toISOString()
      : new Date().toISOString();
    const endIso = periodEndDate
      ? new Date(`${periodEndDate}T23:59:59.999Z`).toISOString()
      : new Date().toISOString();

    return {
      periodLabel: periodLabel.trim(),
      periodStart: startIso,
      periodEnd: endIso,
      eggsSold: Math.max(0, Number(eggsSold) || 0),
      actualMarketPricePkr: Math.max(0, Number(actualMarketPricePkr) || 0),
      otherFarmIncomePkr: Math.max(0, Number(otherFarmIncomePkr) || 0),
      feedCostPkr: Math.max(0, Number(feedCostPkr) || 0),
      medicineVaccinesCostPkr: Math.max(0, Number(medicineVaccinesCostPkr) || 0),
      staffSalariesCostPkr: Math.max(0, Number(staffSalariesCostPkr) || 0),
      otherOperationalExpensesPkr: Math.max(0, Number(otherOperationalExpensesPkr) || 0),
      naturalMortalityLossAdjustmentPkr: Math.max(0, Number(naturalMortalityLossAdjustmentPkr) || 0),
      reserveAllocationPercent: Math.min(30, Math.max(0, Number(reserveAllocationPercent) || 0)),
      mudaribNegligenceRecorded,
      negligenceNote: negligenceNote.trim() || undefined,
      notes: periodNotes.trim() || undefined,
    };
  }, [
    periodLabel,
    periodStartDate,
    periodEndDate,
    eggsSold,
    actualMarketPricePkr,
    otherFarmIncomePkr,
    feedCostPkr,
    medicineVaccinesCostPkr,
    staffSalariesCostPkr,
    otherOperationalExpensesPkr,
    naturalMortalityLossAdjustmentPkr,
    reserveAllocationPercent,
    mudaribNegligenceRecorded,
    negligenceNote,
    periodNotes,
  ]);

  // Live deterministic 50/50 Mudarabah Preview
  const preview = useMemo(
    () => calculateMudarabahDistribution(periodInput, usersList, reserve.balancePkr),
    [periodInput, usersList, reserve.balancePkr]
  );

  const handleSettlePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setErrorMsg(null);

    if (!periodInput.periodLabel) {
      setErrorMsg(isUr ? 'براہ کرم دورانیے کا عنوان درج کریں۔' : 'Please enter a period label.');
      return;
    }
    if (new Date(periodInput.periodEnd) <= new Date(periodInput.periodStart)) {
      setErrorMsg(
        isUr ? 'اختتامی تاریخ ابتدائی تاریخ کے بعد ہونی چاہیے۔' : 'Period end date must be after start date.'
      );
      return;
    }
    if (periodInput.mudaribNegligenceRecorded && !periodInput.negligenceNote) {
      setErrorMsg(
        isUr
          ? 'غفلت یا معاہدہ خلاف ورزی کی صورت میں مختصر آڈٹ نوٹ درج کرنا لازمی ہے۔'
          : 'Please enter a brief audit note when recording Mudarib negligence or breach.'
      );
      return;
    }

    await runSettlePeriodLocked(async () => {
      try {
        const res = await apiSettleMudarabahPeriod(adminUser, periodInput);
        onDataChanged({ reserve: res.reserve, newPeriod: res.record });
        setSuccessMsg(
          isUr
            ? `مضاربہ دورانیہ (${res.record.periodLabel}) کامیابی سے سیٹل اور محفوظ کر دیا گیا۔`
            : `Mudarabah period "${res.record.periodLabel}" settled and recorded successfully.`
        );
        setEggsSold('');
        setFeedCostPkr('');
        setMedicineVaccinesCostPkr('0');
        setStaffSalariesCostPkr('0');
        setOtherOperationalExpensesPkr('0');
        setNaturalMortalityLossAdjustmentPkr('0');
        setOtherFarmIncomePkr('0');
        setPeriodNotes('');
        setNegligenceNote('');
        setMudaribNegligenceRecorded(false);
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleAdjustReserve = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setErrorMsg(null);
    const delta = Math.round(Number(reserveDeltaInput));
    if (!Number.isFinite(delta) || delta === 0) {
      setErrorMsg(
        isUr
          ? 'براہ کرم ریزرو ایڈجسٹمنٹ کی درست رقم (مثبت یا منفی) درج کریں۔'
          : 'Please enter a non-zero PKR amount (positive to add, negative to deduct).'
      );
      return;
    }

    await runReserveLocked(async () => {
      try {
        const updated = await apiAdjustMudarabahReserve(adminUser, delta, reserveAdjustNote);
        onDataChanged({ reserve: updated });
        setReserveDeltaInput('');
        setReserveAdjustNote('');
        setSuccessMsg(
          isUr
            ? `غیر تقسیم شدہ منافع ریزرو اپ ڈیٹ ہو گیا: Rs. ${updated.balancePkr.toLocaleString()}`
            : `Undistributed Profit Reserve updated to Rs. ${updated.balancePkr.toLocaleString()}.`
        );
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleSettleExit = async (req: CapitalExitRequest) => {
    setSuccessMsg(null);
    setErrorMsg(null);

    await runExitLocked(req.id, async () => {
      try {
        const rawAdj = exitAdjOverrides[req.id];
        const parsedAdj =
          rawAdj !== undefined && rawAdj.trim() !== '' && Number.isFinite(Number(rawAdj))
            ? Number(rawAdj)
            : undefined;
        const settled = await apiSettleCapitalExit(adminUser, req.id, {
          pnlAdjustmentOverridePkr: parsedAdj,
          adminNote: exitAdminNotes[req.id] || undefined,
          allowEarlySettlement: !!exitEarlyOverrides[req.id],
        });
        onDataChanged({ updatedExit: settled });
        setSuccessMsg(
          isUr
            ? `سرمایہ واپسی نوٹس (${req.id}) کامیابی سے Rs. ${(settled.finalSettlementPkr ?? 0).toLocaleString()} پر سیٹل ہو گیا۔`
            : `Capital Exit Notice (${req.id}) settled at Rs. ${(settled.finalSettlementPkr ?? 0).toLocaleString()}.`
        );
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const handleCancelExit = async (req: CapitalExitRequest) => {
    setSuccessMsg(null);
    setErrorMsg(null);

    await runExitLocked(req.id, async () => {
      try {
        await apiCancelCapitalExit(
          adminUser,
          req.id,
          exitAdminNotes[req.id] || 'Cancelled by Admin'
        );
        onDataChanged({ cancelledExitId: req.id });
        setSuccessMsg(
          isUr
            ? `سرمایہ واپسی نوٹس (${req.id}) منسوخ کر دیا گیا۔`
            : `Capital Exit Notice (${req.id}) marked as cancelled.`
        );
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const activeExitsCount = capitalExits.filter(
    (x) => x.status === 'notice_active' || x.status === 'ready_for_settlement'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 shadow-xl">
        <div>
          <div className="flex items-center gap-2.5">
            <Scale className="h-6 w-6 text-[#d4af37]" />
            <h3 className="text-lg font-extrabold text-[#f4efe6]">
              {isUr
                ? '50/50 شرعی مضاربہ لیجر، ریزرو اور 2 ماہ سرمایہ واپسی'
                : '50/50 Shariah Mudarabah Ledger, Profit Reserve & 2-Month Capital Exits'}
            </h3>
          </div>
          <p className="text-xs text-[#f3df88]/80 mt-1">
            {isUr
              ? 'حقیقی فارم آمدنی منفی حقیقی اخراجات • منافع 50/50 تقسیم • نقصان پہلے ریزرو سے پھر سرمایہ کاروں کے فعال سرمایہ سے (مضارب کی 0 فیس) • موجودہ صارف ڈیٹا 100% محفوظ'
              : 'Real Farm Revenue minus Real Expenses • 50/50 Net Profit Split • Normal Loss offset by Reserve then proportionally from Active Capital (Rs. 0 Mudarib fee) • Existing user balances untouched'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="admin-btn text-xs font-bold self-start sm:self-center whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isUr ? 'ریفریش کریں' : 'Refresh Mudarabah Data'}</span>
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

      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-[#f3df88]/75 block mb-1">
            {isUr ? 'غیر تقسیم شدہ منافع ریزرو' : 'Undistributed Profit Reserve'}
          </span>
          <span className="text-xl font-black text-emerald-300 font-mono">
            Rs. {(Number(reserve.balancePkr) || 0).toLocaleString()}
          </span>
        </div>
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-[#f3df88]/75 block mb-1">
            {isUr ? 'اہل فعال سرمایہ (اس دورانیے میں)' : 'Eligible Active Capital'}
          </span>
          <span className="text-xl font-black text-[#d4af37] font-mono">
            Rs. {preview.totalActiveCapitalPkr.toLocaleString()}
          </span>
        </div>
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-[#f3df88]/75 block mb-1">
            {isUr ? 'سیٹل شدہ مضاربہ دورانیے' : 'Settled Mudarabah Periods'}
          </span>
          <span className="text-xl font-black text-[#f4efe6] font-mono">
            {periods.length}
          </span>
        </div>
        <div className="rounded-2xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-4">
          <span className="text-[10px] font-bold uppercase text-[#f3df88]/75 block mb-1">
            {isUr ? 'فعال 2 ماہ سرمایہ واپسی نوٹس' : 'Active 2-Month Exit Notices'}
          </span>
          <span className="text-xl font-black text-amber-300 font-mono">
            {activeExitsCount}
          </span>
        </div>
      </div>

      {/* SECTION 1: REAL FARM P&L & 50/50 MUDARABAH SETTLEMENT CALCULATOR */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2">
            <Coins className="h-5 w-5 text-[#d4af37]" />
            <h4 className="text-base font-extrabold text-[#f4efe6]">
              {isUr
                ? '1. حقیقی فارم نفع/نقصان اور 50/50 مضاربہ سیٹلمنٹ'
                : '1. Real Farm P&L Accounting & 50/50 Mudarabah Settlement'}
            </h4>
          </div>
          <span className="text-[11px] font-mono text-[#f3df88]/80 bg-[#051a10] border border-[#d4af37]/25 px-2.5 py-1 rounded-xl">
            {preview.allocations.length} {isUr ? 'اہل سرمایہ کار' : 'Eligible Investors'}
          </span>
        </div>

        <form onSubmit={handleSettlePeriod} className="space-y-5">
          {/* Period Window */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
                {isUr ? 'دورانیے کا نام' : 'Period Label'}
              </label>
              <input
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="e.g. Dec 2026 Mudarabah Cycle"
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
                {isUr ? 'شروع تاریخ' : 'Period Start Date'}
              </label>
              <input
                type="date"
                value={periodStartDate}
                onChange={(e) => setPeriodStartDate(e.target.value)}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
                {isUr ? 'اختتامی تاریخ' : 'Period End Date'}
              </label>
              <input
                type="date"
                value={periodEndDate}
                onChange={(e) => setPeriodEndDate(e.target.value)}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none font-mono"
                required
              />
            </div>
          </div>

          {/* Revenue & Expenses Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Actual Farm Revenue */}
            <div className="rounded-2xl border border-emerald-500/30 bg-[#051a10]/80 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs uppercase tracking-wider">
                <TrendingUp className="h-4 w-4" />
                <span>{isUr ? 'حقیقی فارم آمدنی (Revenue)' : 'Actual Farm Revenue'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                    {isUr ? 'فروخت شدہ انڈے (تعداد)' : 'Eggs Sold (Count)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={eggsSold}
                    onChange={(e) => setEggsSold(e.target.value)}
                    placeholder="e.g. 5000"
                    className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                    {isUr ? 'حقیقی مارکیٹ ریٹ فی انڈا (PKR)' : 'Actual Market Price / Egg (PKR)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={actualMarketPricePkr}
                    onChange={(e) => setActualMarketPricePkr(e.target.value)}
                    placeholder="e.g. 28"
                    className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                  {isUr ? 'دیگر فارم آمدنی (کھاد، پرانی مرغیاں وغیرہ - PKR)' : 'Other Farm Income (Manure, Culled Birds, Misc - PKR)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={otherFarmIncomePkr}
                  onChange={(e) => setOtherFarmIncomePkr(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="pt-2 border-t border-emerald-500/20 flex items-center justify-between text-xs font-bold">
                <span className="text-[#f4efe6]/80">{isUr ? 'کل حقیقی آمدنی:' : 'Total Actual Revenue:'}</span>
                <span className="text-emerald-300 font-mono">
                  Rs. {preview.financials.totalRevenuePkr.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Actual Farm Expenses */}
            <div className="rounded-2xl border border-rose-500/30 bg-[#051a10]/80 p-4 space-y-3">
              <div className="flex items-center gap-2 text-rose-300 font-bold text-xs uppercase tracking-wider">
                <TrendingDown className="h-4 w-4" />
                <span>{isUr ? 'حقیقی فارم اخراجات (Expenses & Mortality)' : 'Actual Farm Expenses & Mortality'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                    {isUr ? 'فیڈ / خوراک (PKR)' : 'Feed Cost (PKR)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={feedCostPkr}
                    onChange={(e) => setFeedCostPkr(e.target.value)}
                    placeholder="e.g. 45000"
                    className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                    {isUr ? 'ادویات و ویکسین (PKR)' : 'Medicine & Vaccines (PKR)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={medicineVaccinesCostPkr}
                    onChange={(e) => setMedicineVaccinesCostPkr(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                    {isUr ? 'عملے کی تنخواہیں (PKR)' : 'Staff Salaries (PKR)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={staffSalariesCostPkr}
                    onChange={(e) => setStaffSalariesCostPkr(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                    {isUr ? 'دیگر آپریشنل اخراجات (PKR)' : 'Other Operational Costs (PKR)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={otherOperationalExpensesPkr}
                    onChange={(e) => setOtherOperationalExpensesPkr(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/75 mb-1">
                  {isUr ? 'قدرتی اموات / نقصان ایڈجسٹمنٹ (PKR)' : 'Natural Mortality / Loss Adjustment (PKR)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={naturalMortalityLossAdjustmentPkr}
                  onChange={(e) => setNaturalMortalityLossAdjustmentPkr(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div className="pt-2 border-t border-rose-500/20 flex items-center justify-between text-xs font-bold">
                <span className="text-[#f4efe6]/80">{isUr ? 'کل حقیقی اخراجات:' : 'Total Actual Expenses:'}</span>
                <span className="text-rose-300 font-mono">
                  Rs. {preview.financials.totalExpensesPkr.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Reserve Allocation & Negligence Governance Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/70 p-4 space-y-2">
              <label className="block text-[11px] font-bold text-[#f3df88]">
                {isUr
                  ? 'اختیاری منافع ریزرو فیصد (0% تا 30% - صرف منافع کی صورت میں)'
                  : 'Optional Undistributed Profit Reserve Allocation (0%–30%, Profit Only)'}
              </label>
              <input
                type="number"
                min="0"
                max="30"
                value={reserveAllocationPercent}
                onChange={(e) => setReserveAllocationPercent(e.target.value)}
                className="w-full rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
              />
              <input
                type="text"
                value={periodNotes}
                onChange={(e) => setPeriodNotes(e.target.value)}
                placeholder={isUr ? 'آڈٹ / دورانیہ نوٹ (اختیاری)' : 'Period audit note (optional)'}
                className="w-full rounded-xl border border-[#d4af37]/25 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-[#051a10]/70 p-4 space-y-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-amber-200 font-semibold">
                <input
                  type="checkbox"
                  checked={mudaribNegligenceRecorded}
                  onChange={(e) => setMudaribNegligenceRecorded(e.target.checked)}
                  className="mt-0.5 accent-[#d4af37]"
                />
                <span>
                  {isUr
                    ? 'مضارب (پاک ہین فارم) کی ثابت شدہ غفلت / معاہدہ خلاف ورزی ریکارڈ کریں (نقصان کی ذمہ داری مضارب پر ہوگی، سرمایہ کار محفوظ رہیں گے)'
                    : 'Record Proven Mudarib Negligence / Breach (Mudarib bears full loss; Investor capital & reserve stay protected)'}
                </span>
              </label>
              {mudaribNegligenceRecorded && (
                <input
                  type="text"
                  value={negligenceNote}
                  onChange={(e) => setNegligenceNote(e.target.value)}
                  placeholder={isUr ? 'غفلت / خلاف ورزی کا لازمی آڈٹ نوٹ درج کریں' : 'Mandatory audit note explaining recorded negligence/breach'}
                  className="w-full rounded-xl border border-amber-500/50 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-amber-400 focus:outline-none"
                  required
                />
              )}
            </div>
          </div>

          {/* LIVE 50/50 MUDARABAH CALCULATION PREVIEW */}
          <div className="rounded-2xl border-2 border-[#d4af37]/40 bg-gradient-to-br from-[#051a10] via-[#0a2618] to-[#051a10] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#d4af37]" />
                <span className="text-sm font-black text-[#f3df88]">
                  {isUr ? 'لائیو 50/50 مضاربہ تقسیم کا پیش نظارہ' : 'Live 50/50 Mudarabah Settlement Preview'}
                </span>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-black uppercase ${
                  preview.financials.outcome === 'profit'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : preview.financials.outcome === 'loss'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : 'bg-slate-500/20 text-slate-200 border border-slate-500/40'
                }`}
              >
                {preview.financials.outcome === 'profit'
                  ? isUr
                    ? `خالص منافع: +Rs. ${preview.financials.netProfitOrLossPkr.toLocaleString()}`
                    : `Net Profit: +Rs. ${preview.financials.netProfitOrLossPkr.toLocaleString()}`
                  : preview.financials.outcome === 'loss'
                  ? isUr
                    ? `خالص نقصان: -Rs. ${Math.abs(preview.financials.netProfitOrLossPkr).toLocaleString()}`
                    : `Net Loss: -Rs. ${Math.abs(preview.financials.netProfitOrLossPkr).toLocaleString()}`
                  : isUr
                  ? 'برابر (Rs. 0)'
                  : 'Break-Even (Rs. 0)'}
              </span>
            </div>

            {preview.financials.outcome === 'profit' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-[#0a2618] border border-emerald-500/30 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'ریزرو میں اضافہ' : 'Added to Reserve'}
                  </span>
                  <span className="font-mono font-black text-emerald-300 text-sm">
                    Rs. {preview.reserveContributionPkr.toLocaleString()}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/30 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? '50% پاک ہین فارم (مضارب)' : '50% Pak Hen Farm (Mudarib)'}
                  </span>
                  <span className="font-mono font-black text-[#f3df88] text-sm">
                    Rs. {preview.mudaribSharePkr.toLocaleString()}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618] border border-emerald-500/40 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? '50% سرمایہ کار پول' : '50% Investor Pool'}
                  </span>
                  <span className="font-mono font-black text-emerald-300 text-sm">
                    Rs. {preview.investorPoolSharePkr.toLocaleString()}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/25 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'نیا ریزرو بیلنس' : 'Reserve Balance After'}
                  </span>
                  <span className="font-mono font-black text-[#f4efe6] text-sm">
                    Rs. {preview.reserveAfterPkr.toLocaleString()}
                  </span>
                </div>
              </div>
            )}

            {preview.financials.outcome === 'loss' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-[#0a2618] border border-amber-500/30 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'ریزرو سے نقصان پورا ہوا' : 'Offset From Reserve'}
                  </span>
                  <span className="font-mono font-black text-amber-300 text-sm">
                    Rs. {preview.reserveOffsetUsedPkr.toLocaleString()}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618] border border-rose-500/40 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'سرمایہ کاروں کے سرمایہ سے کٹوتی' : 'Investor Capital Loss Pool'}
                  </span>
                  <span className="font-mono font-black text-rose-300 text-sm">
                    Rs. {preview.investorCapitalLossPoolPkr.toLocaleString()}
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/30 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'مضارب منافع / مینجمنٹ فیس' : 'Mudarib Profit & Mgmt Fee'}
                  </span>
                  <span className="font-mono font-black text-[#f3df88] text-sm">
                    Rs. {preview.mudaribManagementFeePkr.toLocaleString()} (Rs. 0)
                  </span>
                </div>
                <div className="rounded-xl bg-[#0a2618] border border-amber-500/40 p-3">
                  <span className="text-[10px] text-[#f4efe6]/60 block">
                    {isUr ? 'مضارب غفلت ذمہ داری' : 'Mudarib Negligence Liability'}
                  </span>
                  <span className="font-mono font-black text-amber-300 text-sm">
                    Rs. {preview.mudaribLiabilityPkr.toLocaleString()}
                  </span>
                </div>
              </div>
            )}

            {/* Investor Allocation Preview Table */}
            {preview.allocations.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[#d4af37]/20 bg-[#051a10]/90">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#0a2618] text-[#f3df88]/85 uppercase font-bold">
                    <tr>
                      <th className="px-3 py-2">{isUr ? 'سرمایہ کار' : 'Investor'}</th>
                      <th className="px-3 py-2">{isUr ? 'فعال سرمایہ' : 'Active Capital'}</th>
                      <th className="px-3 py-2">{isUr ? 'فعال دن' : 'Active Days'}</th>
                      <th className="px-3 py-2">{isUr ? 'تناسب %' : 'Share %'}</th>
                      <th className="px-3 py-2 text-right">
                        {preview.financials.outcome === 'loss'
                          ? isUr
                            ? 'سرمایہ نقصان'
                            : 'Capital Loss'
                          : isUr
                          ? 'منافع کریڈٹ'
                          : 'Profit Credit'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d4af37]/15 text-[#f4efe6]/85 font-mono">
                    {preview.allocations.slice(0, 12).map((alloc) => (
                      <tr key={alloc.userId}>
                        <td className="px-3 py-2 font-sans font-semibold text-[#f4efe6]">
                          {alloc.userName}
                          <span className="block text-[10px] text-[#f4efe6]/50">{alloc.userEmail}</span>
                        </td>
                        <td className="px-3 py-2">Rs. {alloc.activeCapitalPkr.toLocaleString()}</td>
                        <td className="px-3 py-2">{alloc.activeDaysInPeriod}d</td>
                        <td className="px-3 py-2">{(alloc.shareRatio * 100).toFixed(2)}%</td>
                        <td
                          className={`px-3 py-2 text-right font-bold ${
                            alloc.profitCreditPkr > 0
                              ? 'text-emerald-300'
                              : alloc.capitalLossDeductionPkr > 0
                              ? 'text-rose-300'
                              : 'text-[#f4efe6]/60'
                          }`}
                        >
                          {alloc.profitCreditPkr > 0
                            ? `+Rs. ${alloc.profitCreditPkr.toLocaleString()}`
                            : alloc.capitalLossDeductionPkr > 0
                            ? `-Rs. ${alloc.capitalLossDeductionPkr.toLocaleString()}`
                            : 'Rs. 0'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.allocations.length > 12 && (
                  <p className="px-3 py-2 text-[10px] text-[#f3df88]/70">
                    {isUr
                      ? `مزید ${preview.allocations.length - 12} اہل سرمایہ کار سیٹلمنٹ میں شامل ہوں گے۔`
                      : `+ ${preview.allocations.length - 12} more eligible investors included upon settlement.`}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isSettlingPeriod}
              className="w-full rounded-2xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] py-3.5 px-5 text-sm font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSettlingPeriod ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{isUr ? 'سیٹل اور محفوظ کیا جا رہا ہے...' : 'Settling & Recording Period...'}</span>
                </>
              ) : (
                <>
                  <Scale className="h-4 w-4" />
                  <span>
                    {isUr
                      ? '50/50 مضاربہ دورانیہ سیٹل اور ریکارڈ کریں'
                      : 'Settle & Record 50/50 Mudarabah Period'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* SECTION 2: UNDISTRIBUTED PROFIT RESERVE & SETTLED HISTORY */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Reserve Adjustment */}
        <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-[#d4af37]" />
            <h4 className="text-sm font-extrabold text-[#f4efe6]">
              {isUr ? '2. غیر تقسیم شدہ منافع ریزرو' : '2. Undistributed Profit Reserve'}
            </h4>
          </div>
          <div className="rounded-2xl bg-[#051a10]/80 border border-[#d4af37]/25 p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#f4efe6]/70">{isUr ? 'موجودہ بیلنس:' : 'Current Balance:'}</span>
              <span className="font-mono font-black text-emerald-300">
                Rs. {(Number(reserve.balancePkr) || 0).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#f4efe6]/60">{isUr ? 'کل جمع:' : 'Total Contributed:'}</span>
              <span className="font-mono text-[#f3df88]">
                Rs. {(Number(reserve.totalContributionsPkr) || 0).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#f4efe6]/60">{isUr ? 'نقصان میں استعمال:' : 'Total Loss Offsets:'}</span>
              <span className="font-mono text-amber-300">
                Rs. {(Number(reserve.totalLossOffsetsPkr) || 0).toLocaleString()}
              </span>
            </div>
          </div>
          <form onSubmit={handleAdjustReserve} className="space-y-2.5">
            <input
              type="number"
              value={reserveDeltaInput}
              onChange={(e) => setReserveDeltaInput(e.target.value)}
              placeholder={isUr ? 'رقم (+/- PKR، مثلاً 10000)' : 'Delta (+/- PKR, e.g. 10000)'}
              className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
            />
            <input
              type="text"
              value={reserveAdjustNote}
              onChange={(e) => setReserveAdjustNote(e.target.value)}
              placeholder={isUr ? 'ایڈجسٹمنٹ وجہ (اختیاری)' : 'Reason / audit note (optional)'}
              className="w-full rounded-xl border border-[#d4af37]/25 bg-[#051a10] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAdjustingReserve}
              className="w-full rounded-xl bg-[#051a10] border border-[#d4af37]/50 py-2.5 text-xs font-bold text-[#f3df88] hover:bg-[#d4af37]/15 transition-all cursor-pointer disabled:opacity-50"
            >
              {isAdjustingReserve
                ? isUr
                  ? 'محفوظ ہو رہا ہے...'
                  : 'Updating Reserve...'
                : isUr
                ? 'ریزرو اپ ڈیٹ کریں'
                : 'Adjust Reserve Balance'}
            </button>
          </form>
        </div>

        {/* Settled Period History */}
        <div className="lg:col-span-2 rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 shadow-xl space-y-3">
          <h4 className="text-sm font-extrabold text-[#f4efe6]">
            {isUr ? 'سیٹل شدہ مضاربہ دورانیوں کا ریکارڈ' : 'Settled Mudarabah Periods Ledger'}
          </h4>
          {periods.length === 0 ? (
            <div className="rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/60 p-6 text-center text-xs text-[#f4efe6]/55">
              {isUr
                ? 'ابھی تک کوئی مضاربہ دورانیہ سیٹل نہیں کیا گیا۔'
                : 'No Mudarabah periods have been settled yet.'}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {periods.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/80 p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#f4efe6]">{p.periodLabel}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                        p.outcome === 'profit'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : p.outcome === 'loss'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-500/20 text-slate-300'
                      }`}
                    >
                      {p.outcome === 'profit'
                        ? `+Rs. ${p.netProfitOrLossPkr.toLocaleString()}`
                        : p.outcome === 'loss'
                        ? `-Rs. ${Math.abs(p.netProfitOrLossPkr).toLocaleString()}`
                        : 'Rs. 0'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-[#f4efe6]/70">
                    <span>Rev: Rs. {p.totalRevenuePkr.toLocaleString()}</span>
                    <span>Exp: Rs. {p.totalExpensesPkr.toLocaleString()}</span>
                    {p.outcome === 'profit' ? (
                      <>
                        <span className="text-[#f3df88]">Mudarib 50%: Rs. {p.mudaribSharePkr.toLocaleString()}</span>
                        <span className="text-emerald-300">Investors 50%: Rs. {p.investorPoolSharePkr.toLocaleString()}</span>
                      </>
                    ) : p.outcome === 'loss' ? (
                      <>
                        <span className="text-amber-300">Reserve Used: Rs. {p.reserveOffsetUsedPkr.toLocaleString()}</span>
                        <span className="text-rose-300">Capital Loss: Rs. {p.investorCapitalLossPoolPkr.toLocaleString()}</span>
                        <span>Mudarib Fee: Rs. 0</span>
                      </>
                    ) : null}
                  </div>
                  <div className="text-[10px] text-[#f4efe6]/45 flex justify-between">
                    <span>
                      {p.eligibleInvestorCount} {isUr ? 'سرمایہ کار' : 'investors'} • {p.id}
                    </span>
                    <span>{new Date(p.settledAt).toLocaleDateString(isUr ? 'ur-PK' : 'en-US')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 3: 2-MONTH CAPITAL EXIT NOTICES QUEUE */}
      <div className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4af37]/20 pb-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#d4af37]" />
            <h4 className="text-base font-extrabold text-[#f4efe6]">
              {isUr
                ? '3. 2 ماہ کے اصل سرمایہ واپسی نوٹسز (Capital Exit Queue)'
                : '3. 2-Month Principal Capital Exit Notices Queue'}
            </h4>
          </div>
          <span className="text-[11px] font-mono text-[#f3df88]/80">
            {capitalExits.length} {isUr ? 'کل درخواستیں' : 'Total Requests'}
          </span>
        </div>

        {capitalExits.length === 0 ? (
          <div className="rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/60 p-6 text-center text-xs text-[#f4efe6]/55">
            {isUr
              ? 'ابھی تک کسی صارف نے 2 ماہ کا سرمایہ واپسی نوٹس جمع نہیں کروایا۔'
              : 'No 2-month capital exit notices have been submitted yet.'}
          </div>
        ) : (
          <div className="space-y-3">
            {capitalExits.map((req) => {
              const schedule = calculateCapitalExitNoticeSchedule(req.requestedAt, new Date(), req.noticeMonths || 2);
              const rawOverride = exitAdjOverrides[req.id];
              const effectiveAdj =
                rawOverride !== undefined && rawOverride.trim() !== '' && Number.isFinite(Number(rawOverride))
                  ? Number(rawOverride)
                  : Number(req.cumulativePnLAdjustmentDuringNoticePkr) || 0;
              const previewSettlement = calculateCapitalExitSettlement(req.requestedCapitalPkr, effectiveAdj);
              const isActionLocked = isExitLocked(req.id);
              const isOpen = req.status === 'notice_active' || req.status === 'ready_for_settlement';

              return (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/85 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#f4efe6]">{req.userName}</span>
                        <span className="text-[11px] text-[#f4efe6]/60 font-mono">{req.userEmail}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                            req.status === 'settled'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : req.status === 'cancelled'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : schedule.isMaturedForSettlement
                              ? 'bg-[#d4af37]/25 text-[#f3df88] border border-[#d4af37]/50'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}
                        >
                          {req.status === 'settled'
                            ? isUr
                              ? 'سیٹل ہو گیا'
                              : 'Settled'
                            : req.status === 'cancelled'
                            ? isUr
                              ? 'منسوخ'
                              : 'Cancelled'
                            : schedule.isMaturedForSettlement
                            ? isUr
                              ? 'سیٹلمنٹ کے لیے تیار'
                              : 'Matured — Ready to Settle'
                            : isUr
                            ? `نوٹس جاری (${schedule.daysRemaining} دن باقی)`
                            : `Notice Active (${schedule.daysRemaining}d left)`}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#f3df88]/75 font-mono mt-1">
                        {req.id} • {req.payoutGateway}: {req.payoutAccountTitle} ({req.payoutAccountNumber})
                      </p>
                    </div>

                    <div className="text-right font-mono">
                      <span className="text-[10px] text-[#f4efe6]/60 block">
                        {isUr ? 'درخواست شدہ اصل سرمایہ' : 'Requested Capital'}
                      </span>
                      <span className="text-base font-black text-[#d4af37]">
                        Rs. {req.requestedCapitalPkr.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono bg-[#0a2618]/80 rounded-xl p-3 border border-[#d4af37]/15">
                    <div>
                      <span className="text-[#f4efe6]/55 block">{isUr ? 'نوٹس تاریخ / میچورٹی:' : 'Notice Window:'}</span>
                      <span className="text-[#f4efe6]">
                        {new Date(req.requestedAt).toLocaleDateString()} → {new Date(req.noticeEndsAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#f4efe6]/55 block">{isUr ? 'نوٹس کے دوران P&L ایڈجسٹمنٹ:' : 'Notice P&L Adjustment:'}</span>
                      <span className={effectiveAdj < 0 ? 'text-rose-300 font-bold' : 'text-emerald-300 font-bold'}>
                        {effectiveAdj >= 0 ? '+' : ''}Rs. {effectiveAdj.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#f4efe6]/55 block">{isUr ? 'حتمی سیٹلمنٹ رقم:' : 'Final Settlement Amount:'}</span>
                      <span className="text-[#f3df88] font-black">
                        Rs. {(req.finalSettlementPkr ?? previewSettlement.finalSettlementPkr).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="space-y-2.5 pt-1 border-t border-white/10">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="number"
                          value={exitAdjOverrides[req.id] ?? String(req.cumulativePnLAdjustmentDuringNoticePkr || 0)}
                          onChange={(e) =>
                            setExitAdjOverrides((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder={isUr ? 'P&L ایڈجسٹمنٹ (+/- PKR)' : 'P&L Adjustment during notice (+/- PKR)'}
                          className="rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={exitAdminNotes[req.id] || ''}
                          onChange={(e) =>
                            setExitAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder={isUr ? 'ایڈمن سیٹلمنٹ نوٹ / حوالہ' : 'Admin settlement note / payout ref'}
                          className="rounded-xl border border-[#d4af37]/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
                        />
                      </div>

                      {!schedule.isMaturedForSettlement && (
                        <label className="flex items-center gap-2 text-[11px] text-amber-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!exitEarlyOverrides[req.id]}
                            onChange={(e) =>
                              setExitEarlyOverrides((prev) => ({ ...prev, [req.id]: e.target.checked }))
                            }
                            className="accent-[#d4af37]"
                          />
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {isUr
                              ? 'ایڈمن اوور رائیڈ: 2 ماہ مکمل ہونے سے پہلے جلد سیٹل کرنے کی اجازت دیں'
                              : 'Admin override: allow early settlement before 2-month notice maturity date'}
                          </span>
                        </label>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSettleExit(req)}
                          disabled={isActionLocked || (!schedule.isMaturedForSettlement && !exitEarlyOverrides[req.id])}
                          className="admin-btn-primary text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isActionLocked ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Wallet className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isUr
                              ? `سیٹل کریں (Rs. ${previewSettlement.finalSettlementPkr.toLocaleString()})`
                              : `Settle Exit (Rs. ${previewSettlement.finalSettlementPkr.toLocaleString()})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelExit(req)}
                          disabled={isActionLocked}
                          className="admin-btn-danger text-xs font-bold disabled:opacity-50"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>{isUr ? 'نوٹس منسوخ کریں' : 'Cancel Notice'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
