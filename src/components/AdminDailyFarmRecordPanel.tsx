import React, { useMemo, useState } from 'react';
import {
  UserAccount,
  DailyFarmRecord,
  DailyFarmRecordInput,
  DailyFarmRecordType,
  FarmShed,
} from '../types/farm';
import {
  FARM_SHED_IDS,
  FarmShedId,
  calculateDailyFarmRecordFinancials,
  validateDailyFarmEntryTarget,
} from '../utils/mudarabahRules';
import { apiSaveDailyFarmRecord, getFriendlyErrorMessage } from '../services/api';
import { useActionLock } from '../utils/actionLock';
import {
  ClipboardList,
  Feather,
  Egg,
  TrendingUp,
  TrendingDown,
  Scale,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Calendar,
  HeartPulse,
  ShieldCheck,
  Warehouse,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  History,
} from 'lucide-react';

interface AdminDailyFarmRecordPanelProps {
  adminUser: UserAccount;
  lang: 'en' | 'ur';
  records: DailyFarmRecord[];
  sheds?: FarmShed[];
  suggestedAliveHens?: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onRecordSaved: (record: DailyFarmRecord) => void;
}

function shiftIsoDate(isoDate: string, deltaDays: number, maxIsoDate: string): string {
  const parsed = new Date(`${isoDate.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return maxIsoDate;
  parsed.setUTCDate(parsed.getUTCDate() + deltaDays);
  const next = parsed.toISOString().slice(0, 10);
  return next > maxIsoDate ? maxIsoDate : next;
}

export const AdminDailyFarmRecordPanel: React.FC<AdminDailyFarmRecordPanelProps> = ({
  adminUser,
  lang,
  records,
  sheds = [],
  suggestedAliveHens = 0,
  isRefreshing,
  onRefresh,
  onRecordSaved,
}) => {
  const isUr = lang === 'ur';
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [recordDate, setRecordDate] = useState(todayStr);
  const [selectedShedId, setSelectedShedId] = useState<FarmShedId>('Shed-101');
  const [periodType, setPeriodType] = useState<DailyFarmRecordType>('daily');
  const [periodLabel, setPeriodLabel] = useState('');
  const [historyShedFilter, setHistoryShedFilter] = useState<string>('ALL');

  const selectedShedSuggestedHens = useMemo(() => {
    const found = sheds.find((s) => s.id === selectedShedId);
    return found ? Math.max(0, Number(found.totalHens) || 0) : 0;
  }, [selectedShedId, sheds]);

  const [aliveHensCount, setAliveHensCount] = useState(
    selectedShedSuggestedHens > 0
      ? String(selectedShedSuggestedHens)
      : suggestedAliveHens > 0
      ? String(suggestedAliveHens)
      : ''
  );
  const [naturalMortalityCount, setNaturalMortalityCount] = useState('0');
  const [eggsProduced, setEggsProduced] = useState('');
  const [eggsSold, setEggsSold] = useState('');
  const [eggMarketPricePkr, setEggMarketPricePkr] = useState('28');
  const [otherFarmIncomePkr, setOtherFarmIncomePkr] = useState('0');
  const [feedCostPkr, setFeedCostPkr] = useState('');
  const [medicineVaccineCostPkr, setMedicineVaccineCostPkr] = useState('0');
  const [staffSalariesPkr, setStaffSalariesPkr] = useState('0');
  const [otherFarmExpensesPkr, setOtherFarmExpensesPkr] = useState('0');
  const [naturalMortalityLossAdjustmentPkr, setNaturalMortalityLossAdjustmentPkr] = useState('0');
  const [mudaribNegligenceRecorded, setMudaribNegligenceRecorded] = useState(false);
  const [negligenceNote, setNegligenceNote] = useState('');
  const [notes, setNotes] = useState('');

  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { isSubmitting, runLocked } = useActionLock();

  const handleSelectShed = (shedId: FarmShedId) => {
    setSelectedShedId(shedId);
    setErrorMsg(null);
    const match = sheds.find((s) => s.id === shedId);
    if (match && Number(match.totalHens) > 0) {
      setAliveHensCount(String(match.totalHens));
    }
  };

  const handleShiftDate = (deltaDays: number) => {
    setErrorMsg(null);
    setRecordDate((prev) => shiftIsoDate(prev || todayStr, deltaDays, todayStr));
  };

  const isBackdatedEntry = recordDate < todayStr;
  const alreadyRecordedForTarget = useMemo(
    () =>
      periodType === 'daily' &&
      records.some(
        (r) =>
          r.recordDate === recordDate &&
          r.shedId === selectedShedId &&
          (r.periodType || 'daily') === 'daily'
      ),
    [records, recordDate, selectedShedId, periodType]
  );

  const filteredHistoryRecords = useMemo(() => {
    const safeRecords = Array.isArray(records) ? records : [];
    const base =
      historyShedFilter === 'ALL'
        ? safeRecords
        : safeRecords.filter((r) => (r?.shedId || '') === historyShedFilter);
    return [...base].sort((a, b) => {
      const dateDiff = String(b?.recordDate || '').localeCompare(String(a?.recordDate || ''));
      if (dateDiff !== 0) return dateDiff;
      return new Date(b?.recordedAt || 0).getTime() - new Date(a?.recordedAt || 0).getTime();
    });
  }, [records, historyShedFilter]);

  const liveInput: DailyFarmRecordInput = useMemo(
    () => ({
      recordDate,
      shedId: selectedShedId,
      periodType,
      periodLabel: periodLabel.trim() || undefined,
      aliveHensCount: Math.max(0, Math.floor(Number(aliveHensCount) || 0)),
      naturalMortalityCount: Math.max(0, Math.floor(Number(naturalMortalityCount) || 0)),
      eggsProduced: Math.max(0, Math.floor(Number(eggsProduced) || 0)),
      eggsSold: Math.max(0, Math.floor(Number(eggsSold) || 0)),
      eggMarketPricePkr: Math.max(0, Number(eggMarketPricePkr) || 0),
      otherFarmIncomePkr: Math.max(0, Number(otherFarmIncomePkr) || 0),
      feedCostPkr: Math.max(0, Number(feedCostPkr) || 0),
      medicineVaccineCostPkr: Math.max(0, Number(medicineVaccineCostPkr) || 0),
      staffSalariesPkr: Math.max(0, Number(staffSalariesPkr) || 0),
      otherFarmExpensesPkr: Math.max(0, Number(otherFarmExpensesPkr) || 0),
      naturalMortalityLossAdjustmentPkr: Math.max(0, Number(naturalMortalityLossAdjustmentPkr) || 0),
      mudaribNegligenceRecorded,
      negligenceNote: mudaribNegligenceRecorded ? negligenceNote.trim() || undefined : undefined,
      notes: notes.trim() || undefined,
    }),
    [
      recordDate,
      selectedShedId,
      periodType,
      periodLabel,
      aliveHensCount,
      naturalMortalityCount,
      eggsProduced,
      eggsSold,
      eggMarketPricePkr,
      otherFarmIncomePkr,
      feedCostPkr,
      medicineVaccineCostPkr,
      staffSalariesPkr,
      otherFarmExpensesPkr,
      naturalMortalityLossAdjustmentPkr,
      mudaribNegligenceRecorded,
      negligenceNote,
      notes,
    ]
  );

  const calc = useMemo(() => calculateDailyFarmRecordFinancials(liveInput), [liveInput]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setErrorMsg(null);

    const targetValidation = validateDailyFarmEntryTarget(
      selectedShedId,
      liveInput.recordDate,
      todayStr
    );
    if (!targetValidation.valid) {
      setErrorMsg(
        isUr
          ? targetValidation.errorUr || 'براہ کرم درست شیڈ اور تاریخ منتخب کریں۔'
          : targetValidation.errorEn || 'Please select a valid Shed (Shed 101 to Shed 105) and date.'
      );
      return;
    }

    if (liveInput.aliveHensCount <= 0) {
      setErrorMsg(
        isUr ? 'زندہ مرغیوں کی تعداد 0 سے زیادہ ہونی چاہیے۔' : 'Alive Hens count must be greater than 0.'
      );
      return;
    }
    if (liveInput.eggsSold > liveInput.eggsProduced && liveInput.eggsProduced > 0) {
      setErrorMsg(
        isUr
          ? 'فروخت شدہ انڈے پیدا شدہ انڈوں سے زیادہ نہیں ہو سکتے۔'
          : 'Eggs Sold cannot exceed Eggs Produced.'
      );
      return;
    }

    await runLocked(async () => {
      try {
        const saved = await apiSaveDailyFarmRecord(adminUser, liveInput);
        onRecordSaved(saved);
        const creditedUsers = saved.autoCreditedInvestorsCount ?? 0;
        const creditedTotal = saved.totalAutoCreditedPkr ?? 0;
        const deductedWallet = saved.totalWalletDeductedPkr ?? 0;
        const deductedCapital = saved.totalCapitalDeductedPkr ?? 0;
        const hensReduced = saved.totalHensReduced ?? 0;
        if (saved.outcome === 'loss' || deductedWallet > 0 || deductedCapital > 0 || hensReduced > 0) {
          setSuccessMsg(
            isUr
              ? `${saved.shedId} نقصان ریکارڈ (${saved.recordDate}) محفوظ ہو گیا! ${creditedUsers} سرمایہ کاروں پر لاگو: والٹ کٹوتی Rs. ${deductedWallet.toLocaleString()}، سرمایہ ایڈجسٹمنٹ Rs. ${deductedCapital.toLocaleString()}، کم شدہ مرغیاں ${hensReduced}۔`
              : `${saved.shedId} Loss Entry (${saved.recordDate}) saved for ${creditedUsers} investor(s): Wallet Deducted -Rs. ${deductedWallet.toLocaleString()}, Capital Adjusted -Rs. ${deductedCapital.toLocaleString()}, Hens Reduced -${hensReduced}.`
          );
        } else {
          setSuccessMsg(
            isUr
              ? `${saved.shedId} فارم ریکارڈ (${saved.recordDate}) محفوظ ہو گیا! اس تاریخ پر ${saved.shedId} کے ${creditedUsers} اہل سرمایہ کاروں کے والٹ میں Rs. ${creditedTotal.toLocaleString()} خودکار کریڈٹ کر دیے گئے۔`
              : `${saved.shedId} Entry (${saved.recordDate}) saved! Auto-credited Rs. ${creditedTotal.toLocaleString()} directly to ${creditedUsers} eligible ${saved.shedId} investor wallet(s) for ${saved.recordDate}.`
          );
        }
        setNaturalMortalityCount('0');
        setEggsProduced('');
        setEggsSold('');
        setOtherFarmIncomePkr('0');
        setFeedCostPkr('');
        setMedicineVaccineCostPkr('0');
        setStaffSalariesPkr('0');
        setOtherFarmExpensesPkr('0');
        setNaturalMortalityLossAdjustmentPkr('0');
        setMudaribNegligenceRecorded(false);
        setNegligenceNote('');
        setNotes('');
        setPeriodLabel('');
      } catch (err: any) {
        setErrorMsg(getFriendlyErrorMessage(err, lang));
      }
    });
  };

  const latestRecord = useMemo(() => {
    const safeRecords = Array.isArray(records) ? records : [];
    if (safeRecords.length === 0) return null;
    const sorted = [...safeRecords].sort((a, b) => {
      const dateDiff = String(b?.recordDate || '').localeCompare(String(a?.recordDate || ''));
      if (dateDiff !== 0) return dateDiff;
      return new Date(b?.recordedAt || 0).getTime() - new Date(a?.recordedAt || 0).getTime();
    });
    return sorted[0] || null;
  }, [records]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 shadow-xl">
        <div>
          <div className="flex items-center gap-2.5">
            <ClipboardList className="h-6 w-6 text-[#d4af37]" />
            <h3 className="text-lg font-extrabold text-[#f4efe6]">
              {isUr
                ? 'شیڈ اور تاریخ وار یومیہ فارم انٹری (خودکار والٹ کریڈٹ)'
                : 'Shed-Wise & Date-Wise Daily Farm Entry (Auto-Credit)'}
            </h3>
          </div>
          <p className="text-xs text-[#f3df88]/80 mt-1">
            {isUr
              ? 'لازمی شیڈ (Shed 101 تا Shed 105) اور موجودہ یا گزشتہ تاریخ (Backdated) منتخب کریں — صرف اسی شیڈ اور تاریخ کے اہل سرمایہ کاروں کا 50/50 مضاربہ حصہ والٹ میں فوری کریڈٹ ہوگا۔ غیر درج شدہ دنوں پر کوئی خودکار منافع نہیں بنتا۔'
              : 'Select the mandatory Shed (Shed 101 to Shed 105) alongside any current or past catch-up date. Distributes 50/50 Mudarabah shares strictly to investors active in that shed on that date. No automatic payout is generated for unsubmitted days.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="admin-btn text-xs font-bold self-start sm:self-center whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isUr ? 'ریکارڈز ریفریش کریں' : 'Refresh Records'}</span>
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

      {/* Active Published Record Status Strip */}
      {latestRecord && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/35 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <span className="font-bold text-emerald-200 block">
                {isUr
                  ? `تازہ ترین فارم ریکارڈ: ${latestRecord.recordDate} • ${latestRecord.shedId}`
                  : `Latest Recorded Farm Entry: ${latestRecord.recordDate} • ${latestRecord.shedId}`}
              </span>
              <span className="text-[11px] text-[#f4efe6]/70 font-mono">
                {isUr
                  ? `زندہ مرغیاں: ${latestRecord.aliveHensCount.toLocaleString()} • اموات: ${latestRecord.naturalMortalityCount} • انڈے فروخت: ${latestRecord.eggsSold.toLocaleString()} (مارکیٹ ریٹ Rs. ${latestRecord.eggMarketPricePkr})`
                  : `Alive: ${latestRecord.aliveHensCount.toLocaleString()} • Mortality: ${latestRecord.naturalMortalityCount} • Eggs Sold: ${latestRecord.eggsSold.toLocaleString()} (Market Rs. ${latestRecord.eggMarketPricePkr})`}
              </span>
            </div>
          </div>
          <div className="font-mono text-right">
            <span
              className={`font-black text-sm ${
                latestRecord.netProfitOrLossPkr > 0
                  ? 'text-emerald-300'
                  : latestRecord.netProfitOrLossPkr < 0
                  ? 'text-rose-300'
                  : 'text-slate-200'
              }`}
            >
              {isUr ? 'خالص نتیجہ:' : 'Net:'}{' '}
              {latestRecord.netProfitOrLossPkr >= 0 ? '+' : '-'}Rs.{' '}
              {Math.abs(latestRecord.netProfitOrLossPkr).toLocaleString()}
            </span>
            <span className="block text-[10px] text-[#f3df88]/80">
              {isUr
                ? `سرمایہ کار پول (50%): Rs. ${latestRecord.investorPoolSharePkr.toLocaleString()}`
                : `Investor Pool (50%): Rs. ${latestRecord.investorPoolSharePkr.toLocaleString()}`}
            </span>
          </div>
        </div>
      )}

      {/* Main Entry Form */}
      <form
        onSubmit={handleSave}
        className="rounded-3xl border border-[#d4af37]/35 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl space-y-5"
      >
        {/* PRIMARY ROW: Date Selector (Current or Backdated) ALONGSIDE Mandatory Shed Selector (Shed 101 - Shed 105) */}
        <div className="rounded-2xl border border-[#d4af37]/35 bg-[#051a10]/85 p-4 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Left: Date Selector + Quick Catch-Up Day Stepper */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="daily-entry-record-date"
                  className="text-[11px] font-bold text-[#f3df88] inline-flex items-center gap-1.5"
                >
                  <Calendar className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>
                    {isUr
                      ? 'ریکارڈ تاریخ (آج یا گزشتہ / Backdated) *'
                      : 'Record Date (Current or Past Catch-Up) *'}
                  </span>
                </label>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleShiftDate(-1)}
                    title={isUr ? 'پچھلا دن' : 'Previous Day'}
                    className="rounded-lg border border-[#d4af37]/35 bg-[#0a2618] px-2 py-0.5 text-[10px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer inline-flex items-center gap-0.5"
                  >
                    <ChevronLeft className="h-3 w-3" />
                    <span>{isUr ? 'پچھلا' : '-1d'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordDate(todayStr)}
                    className="rounded-lg border border-[#d4af37]/35 bg-[#0a2618] px-2 py-0.5 text-[10px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer"
                  >
                    {isUr ? 'آج' : 'Today'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShiftDate(1)}
                    disabled={recordDate >= todayStr}
                    title={isUr ? 'اگلا دن' : 'Next Day'}
                    className="rounded-lg border border-[#d4af37]/35 bg-[#0a2618] px-2 py-0.5 text-[10px] font-bold text-[#f3df88] hover:border-[#d4af37] cursor-pointer inline-flex items-center gap-0.5 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <span>{isUr ? 'اگلا' : '+1d'}</span>
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <input
                id="daily-entry-record-date"
                type="date"
                value={recordDate}
                max={todayStr}
                onChange={(e) => {
                  setErrorMsg(null);
                  setRecordDate(e.target.value);
                }}
                className="w-full rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3 py-2.5 text-xs text-[#f4efe6] font-mono focus:border-[#d4af37] focus:outline-none"
                required
              />
            </div>

            {/* Right: Mandatory Shed Selector (Shed 101 to Shed 105) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="daily-entry-shed-select"
                  className="text-[11px] font-bold text-[#f3df88] inline-flex items-center gap-1.5"
                >
                  <Warehouse className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>
                    {isUr
                      ? 'لازمی شیڈ منتخب کریں (Shed 101 تا Shed 105) *'
                      : 'Select Shed (Shed 101 to Shed 105) *'}
                  </span>
                </label>
                <span className="text-[11px] font-mono text-emerald-300">
                  {selectedShedId}: {selectedShedSuggestedHens.toLocaleString()}{' '}
                  {isUr ? 'مرغیاں' : 'Hens'}
                </span>
              </div>
              <select
                id="daily-entry-shed-select"
                value={selectedShedId}
                onChange={(e) => handleSelectShed(e.target.value as FarmShedId)}
                required
                className="w-full rounded-xl border border-[#d4af37]/40 bg-[#0a2618] px-3 py-2.5 text-xs text-[#f4efe6] font-bold focus:border-[#d4af37] focus:outline-none cursor-pointer"
              >
                {FARM_SHED_IDS.map((sid) => {
                  const shedObj = sheds.find((s) => s.id === sid);
                  const henCount = Number(shedObj?.totalHens) || 0;
                  const displayName = sid.replace('-', ' ');
                  return (
                    <option key={sid} value={sid}>
                      {displayName} ({henCount.toLocaleString()} {isUr ? 'فعال مرغیاں' : 'Active Hens'})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Quick Shed 101 - Shed 105 Selector Chips */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {FARM_SHED_IDS.map((sid) => {
              const isSelected = selectedShedId === sid;
              const shedObj = sheds.find((s) => s.id === sid);
              const henCount = Number(shedObj?.totalHens) || 0;
              const hasEntryOnDate = records.some(
                (r) =>
                  r.recordDate === recordDate &&
                  r.shedId === sid &&
                  (r.periodType || 'daily') === 'daily'
              );
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => handleSelectShed(sid)}
                  className={`rounded-xl px-2.5 py-2 text-xs font-bold border transition-all cursor-pointer text-center relative ${
                    isSelected
                      ? 'bg-[#d4af37] text-[#051a10] border-[#fff2b2] shadow-md shadow-[#d4af37]/25'
                      : 'bg-[#0a2618] text-[#f4efe6]/85 border-[#d4af37]/30 hover:border-[#d4af37]/60'
                  }`}
                >
                  <span className="block font-mono">{sid.replace('-', ' ')}</span>
                  <span
                    className={`block text-[10px] font-mono ${
                      isSelected ? 'text-[#051a10]/80' : 'text-[#f3df88]/70'
                    }`}
                  >
                    {henCount.toLocaleString()}h{hasEntryOnDate ? ' • ✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Target Date + Shed Status Bar */}
          <div
            className={`rounded-xl px-3.5 py-2.5 text-[11px] flex flex-wrap items-center justify-between gap-2 border ${
              alreadyRecordedForTarget
                ? 'border-amber-500/45 bg-amber-950/45 text-amber-200'
                : isBackdatedEntry
                ? 'border-sky-500/40 bg-sky-950/35 text-sky-200'
                : 'border-emerald-500/35 bg-emerald-950/35 text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {alreadyRecordedForTarget ? (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    {isUr
                      ? `${selectedShedId} کا ${recordDate} کا یومیہ ریکارڈ پہلے ہی محفوظ اور کریڈٹ ہو چکا ہے — ڈبل کریڈٹ بلاک ہے۔`
                      : `Daily entry for ${selectedShedId} on ${recordDate} is already published & credited. Duplicate credits are blocked.`}
                  </span>
                </>
              ) : isBackdatedEntry ? (
                <>
                  <History className="h-4 w-4 shrink-0 text-sky-300" />
                  <span>
                    {isUr
                      ? `گزشتہ تاریخ (Backdated Catch-Up) انٹری: ${selectedShedId} • ${recordDate} — صرف اس تاریخ پر فعال سرمایہ کاروں کو کریڈٹ ملے گا۔`
                      : `Backdated Catch-Up Entry: ${selectedShedId} • ${recordDate} — credits strictly investors active in ${selectedShedId} on ${recordDate}.`}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    {isUr
                      ? `تیار: ${selectedShedId} • ${recordDate} — محفوظ کرتے ہی اہل والٹس میں خودکار کریڈٹ ہوگا۔`
                      : `Ready: ${selectedShedId} • ${recordDate} — eligible wallets will be auto-credited immediately on save.`}
                  </span>
                </>
              )}
            </div>
            <span className="text-[10px] opacity-80">
              {isUr
                ? 'بغیر اندراج شدہ دنوں پر کوئی خودکار منافع نہیں'
                : 'No auto-payout for unsubmitted dates'}
            </span>
          </div>
        </div>

        {/* Row 1: Entry Type & Optional Label */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
              {isUr ? 'ریکارڈ کی قسم' : 'Entry Type'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPeriodType('daily')}
                className={`rounded-xl py-2.5 text-xs font-bold border transition-all cursor-pointer ${
                  periodType === 'daily'
                    ? 'bg-[#d4af37] text-[#051a10] border-[#fff2b2]'
                    : 'bg-[#051a10] text-[#f4efe6]/75 border-[#d4af37]/30 hover:border-[#d4af37]/60'
                }`}
              >
                {isUr ? 'روزانہ (Daily)' : 'Daily'}
              </button>
              <button
                type="button"
                onClick={() => setPeriodType('periodic')}
                className={`rounded-xl py-2.5 text-xs font-bold border transition-all cursor-pointer ${
                  periodType === 'periodic'
                    ? 'bg-[#d4af37] text-[#051a10] border-[#fff2b2]'
                    : 'bg-[#051a10] text-[#f4efe6]/75 border-[#d4af37]/30 hover:border-[#d4af37]/60'
                }`}
              >
                {isUr ? 'دورانیہ (Periodic)' : 'Periodic'}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#f3df88] mb-1">
              {isUr ? 'عنوان / لیبل (اختیاری)' : 'Period / Day Label (Optional)'}
            </label>
            <input
              type="text"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder={
                isUr
                  ? `مثلاً ${recordDate} ${selectedShedId} فارم رپورٹ`
                  : `e.g. ${recordDate} ${selectedShedId} Daily Report`
              }
              className="w-full rounded-xl border border-[#d4af37]/30 bg-[#051a10] px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
            />
          </div>
        </div>

        {/* Row 2: Flock & Egg Production + Farm Expenses */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left Card: Flock & Actual Egg Production / Sales */}
          <div className="rounded-2xl border border-emerald-500/30 bg-[#051a10]/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs uppercase tracking-wider">
                <Egg className="h-4 w-4" />
                <span>{isUr ? 'فلاک، انڈوں کی پیداوار اور آمدن' : 'Flock, Egg Production & Revenue'}</span>
              </div>
              {selectedShedSuggestedHens > 0 && (
                <button
                  type="button"
                  onClick={() => setAliveHensCount(String(selectedShedSuggestedHens))}
                  className="text-[10px] font-mono text-[#f3df88] underline hover:text-[#d4af37] cursor-pointer"
                >
                  {isUr
                    ? `${selectedShedId} فعال فلاک بھریں (${selectedShedSuggestedHens.toLocaleString()})`
                    : `Use ${selectedShedId} Flock (${selectedShedSuggestedHens.toLocaleString()})`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Feather className="h-3 w-3 text-[#d4af37]" />
                    {isUr ? 'زندہ مرغیوں کی تعداد *' : 'Alive Hens Count *'}
                  </span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={aliveHensCount}
                  onChange={(e) => setAliveHensCount(e.target.value)}
                  placeholder="e.g. 1000"
                  className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <HeartPulse className="h-3 w-3 text-rose-400" />
                    {isUr ? 'قدرتی اموات (مری مرغیاں)' : 'Natural Mortality (Dead Hens)'}
                  </span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={naturalMortalityCount}
                  onChange={(e) => setNaturalMortalityCount(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'پیدا شدہ انڈے (Eggs Produced) *' : 'Eggs Produced *'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={eggsProduced}
                  onChange={(e) => setEggsProduced(e.target.value)}
                  placeholder="e.g. 920"
                  className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'فروخت شدہ انڈے (Eggs Sold) *' : 'Eggs Sold *'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={eggsSold}
                  onChange={(e) => setEggsSold(e.target.value)}
                  placeholder="e.g. 900"
                  className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'انڈے کا مارکیٹ ریٹ (PKR) *' : 'Egg Market Price (PKR) *'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={eggMarketPricePkr}
                  onChange={(e) => setEggMarketPricePkr(e.target.value)}
                  placeholder="e.g. 28"
                  className="w-full rounded-xl border border-emerald-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-emerald-400 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'دیگر فارم آمدنی (اختیاری - PKR)' : 'Other Farm Income (Optional - PKR)'}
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
            </div>

            <div className="pt-2 border-t border-emerald-500/20 flex items-center justify-between text-xs font-bold">
              <span className="text-[#f4efe6]/80">
                {isUr ? 'مجموعی آمدن (Gross Revenue):' : 'Gross Revenue:'}
              </span>
              <span className="text-emerald-300 font-mono text-sm">
                Rs. {calc.grossRevenuePkr.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Right Card: Actual Farm Expenses */}
          <div className="rounded-2xl border border-rose-500/30 bg-[#051a10]/80 p-4 space-y-3">
            <div className="flex items-center gap-2 text-rose-300 font-bold text-xs uppercase tracking-wider">
              <TrendingDown className="h-4 w-4" />
              <span>{isUr ? 'حقیقی فارم اخراجات (Farm Expenses)' : 'Actual Farm Expenses'}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'فیڈ / خوراک لاگت (Feed Cost - PKR)' : 'Feed Cost (PKR)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={feedCostPkr}
                  onChange={(e) => setFeedCostPkr(e.target.value)}
                  placeholder="e.g. 10000"
                  className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'ادویات / ویکسین لاگت (PKR)' : 'Medicine / Vaccine Cost (PKR)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={medicineVaccineCostPkr}
                  onChange={(e) => setMedicineVaccineCostPkr(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'عملے کی تنخواہیں (Staff Salaries - PKR)' : 'Staff Salaries (PKR)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={staffSalariesPkr}
                  onChange={(e) => setStaffSalariesPkr(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr ? 'دیگر فارم اخراجات (Other Expenses - PKR)' : 'Other Farm Expenses (PKR)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={otherFarmExpensesPkr}
                  onChange={(e) => setOtherFarmExpensesPkr(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-rose-500/30 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] font-mono focus:border-rose-400 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                  {isUr
                    ? 'قدرتی اموات نقصان ایڈجسٹمنٹ (Mortality Adjustment - PKR)'
                    : 'Natural Mortality Loss Adjustment (Optional - PKR)'}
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
            </div>

            <div>
              <label className="block text-[11px] text-[#f4efe6]/80 mb-1">
                {isUr ? 'فارم آڈٹ نوٹس (اختیاری)' : 'Farm Notes / Remarks (Optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isUr
                    ? 'مثلاً منڈی ریٹ، موسم یا ویکسین کی تفصیل'
                    : 'e.g. Mandi egg rate update, weather or vaccine notes'
                }
                className="w-full rounded-xl border border-[#d4af37]/25 bg-[#0a2618] px-3 py-2 text-xs text-[#f4efe6] focus:border-[#d4af37] focus:outline-none"
              />
            </div>

            <div className="pt-2 border-t border-rose-500/20 flex items-center justify-between text-xs font-bold">
              <span className="text-[#f4efe6]/80">
                {isUr ? 'کل اخراجات (Total Expenses):' : 'Total Expenses:'}
              </span>
              <span className="text-rose-300 font-mono text-sm">
                Rs. {calc.totalExpensesPkr.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Automatic Live Calculation Summary */}
        <div className="rounded-2xl border-2 border-[#d4af37]/40 bg-gradient-to-br from-[#051a10] via-[#0a2618] to-[#051a10] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-[#d4af37]" />
              <span className="text-sm font-black text-[#f3df88]">
                {isUr
                  ? `خودکار 50/50 مضاربہ حساب (${selectedShedId} • ${recordDate})`
                  : `Automatic 50/50 Mudarabah Preview (${selectedShedId} • ${recordDate})`}
              </span>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-black uppercase ${
                calc.outcome === 'profit'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : calc.outcome === 'loss'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-slate-500/20 text-slate-200 border border-slate-500/40'
              }`}
            >
              {calc.outcome === 'profit'
                ? isUr
                  ? `خالص منافع: +Rs. ${calc.netProfitOrLossPkr.toLocaleString()}`
                  : `Net Profit: +Rs. ${calc.netProfitOrLossPkr.toLocaleString()}`
                : calc.outcome === 'loss'
                ? isUr
                  ? `خالص نقصان: -Rs. ${Math.abs(calc.netProfitOrLossPkr).toLocaleString()}`
                  : `Net Loss: -Rs. ${Math.abs(calc.netProfitOrLossPkr).toLocaleString()}`
                : isUr
                ? 'برابر (Rs. 0)'
                : 'Break-Even (Rs. 0)'}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
            <div className="rounded-xl bg-[#0a2618] border border-emerald-500/25 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'مجموعی آمدن' : 'Gross Revenue'}
              </span>
              <span className="font-mono font-black text-emerald-300 text-sm">
                Rs. {calc.grossRevenuePkr.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#0a2618] border border-rose-500/25 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'کل اخراجات' : 'Total Expenses'}
              </span>
              <span className="font-mono font-black text-rose-300 text-sm">
                Rs. {calc.totalExpensesPkr.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/30 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? 'خالص نفع / نقصان' : 'Net Profit / Loss'}
              </span>
              <span
                className={`font-mono font-black text-sm ${
                  calc.netProfitOrLossPkr > 0
                    ? 'text-emerald-300'
                    : calc.netProfitOrLossPkr < 0
                    ? 'text-rose-300'
                    : 'text-[#f4efe6]'
                }`}
              >
                {calc.netProfitOrLossPkr >= 0 ? '+' : '-'}Rs.{' '}
                {Math.abs(calc.netProfitOrLossPkr).toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#0a2618] border border-[#d4af37]/30 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? '50% پاک ہین فارم (مضارب)' : '50% Pak Hen Farm (Mudarib)'}
              </span>
              <span className="font-mono font-black text-[#f3df88] text-sm">
                Rs. {calc.mudaribSharePkr.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#0a2618] border border-emerald-500/35 p-3">
              <span className="text-[10px] text-[#f4efe6]/60 block">
                {isUr ? '50% سرمایہ کار پول' : '50% Investor Pool'}
              </span>
              <span className="font-mono font-black text-emerald-300 text-sm">
                Rs. {calc.investorPoolSharePkr.toLocaleString()}
              </span>
              {calc.aliveHensCount > 0 && calc.outcome === 'profit' && (
                <span className="block text-[10px] font-mono text-[#f3df88]/85 mt-0.5">
                  Rs. {calc.investorProfitPerAliveHenPkr}/hen
                  {calc.investorProfitPerEggPkr > 0 ? ` • Rs. ${calc.investorProfitPerEggPkr}/egg` : ''}
                </span>
              )}
              {calc.aliveHensCount > 0 && calc.outcome === 'loss' && (
                <span className="block text-[10px] font-mono text-rose-300/85 mt-0.5">
                  {calc.netProfitOrLossPerAliveHenPkr}/hen
                  {calc.netProfitOrLossPerEggPkr !== 0 ? ` • ${calc.netProfitOrLossPerEggPkr}/egg` : ''}
                </span>
              )}
            </div>
          </div>

          {calc.outcome === 'loss' && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-rose-200 font-semibold">
                  {isUr
                    ? 'خالص نقصان مضاربہ اصول: مضارب کا حصہ Rs. 0۔ پہلے ریزرو پھر ہر متاثرہ سرمایہ کار کے والٹ سے کٹوتی (منفی بیلنس -Rs. تک جا سکتا ہے)؛ بڑی اموات (≥5% یا ≥10 مرغیاں) یا بڑے نقصان پر فعال سرمایہ اور مرغیوں کی تعداد بھی متناسب کم ہوگی۔'
                    : 'Net Loss Rule: Rs. 0 Mudarib share. Absorbed by Reserve first, then deducted from each investor’s Wallet balance (may go negative -Rs. ...); heavy mortality (≥5% or ≥10 dead hens) or major uncovered loss also proportionally reduces Active Capital & Active Hens.'}
                </span>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mudaribNegligenceRecorded}
                  onChange={(e) => setMudaribNegligenceRecorded(e.target.checked)}
                  className="rounded border-amber-400/50 bg-[#051a10]"
                />
                <span>
                  {isUr
                    ? 'ثابت شدہ مضارب غفلت / معاہدے کی خلاف ورزی (نقصان 100% پاک ہین فارم برداشت کرے گا)'
                    : 'Proven Mudarib negligence / breach (100% of loss borne by Pak Hen Farm, Rs. 0 deducted from reserve or investors)'}
                </span>
              </label>
              {mudaribNegligenceRecorded && (
                <input
                  type="text"
                  value={negligenceNote}
                  onChange={(e) => setNegligenceNote(e.target.value)}
                  placeholder={
                    isUr
                      ? 'غفلت / ذمہ داری کی تفصیل درج کریں'
                      : 'Audit note for proven negligence / breach liability'
                  }
                  className="w-full rounded-xl border border-amber-500/40 bg-[#051a10] px-3 py-1.5 text-xs text-[#f4efe6] focus:border-amber-400 focus:outline-none"
                />
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || alreadyRecordedForTarget}
            className="w-full rounded-2xl bg-gradient-to-r from-[#d4af37] via-[#f3df88] to-[#b38f20] py-3.5 px-5 text-sm font-black text-[#051a10] shadow-lg shadow-[#d4af37]/25 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>
                  {isUr
                    ? 'شائع اور خودکار والٹ کریڈٹ ہو رہا ہے...'
                    : 'Publishing & Auto-Crediting Wallets...'}
                </span>
              </>
            ) : alreadyRecordedForTarget ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {isUr
                    ? `${selectedShedId} (${recordDate}) پہلے ہی محفوظ ہے — اگلی تاریخ منتخب کریں`
                    : `${selectedShedId} (${recordDate}) Already Published — Select Another Date`}
                </span>
              </>
            ) : (
              <>
                <TrendingUp className="h-4 w-4" />
                <span>
                  {isUr
                    ? `${selectedShedId} انٹری (${recordDate}) شائع کریں اور والٹس میں خودکار کریڈٹ کریں`
                    : `Publish ${selectedShedId} Entry (${recordDate}) & Auto-Credit Wallets`}
                </span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Historical Daily Farm Records Table with Shed Filter */}
      <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-[#f4efe6]">
              {isUr ? 'محفوظ شدہ تاریخ وار و شیڈ وار فارم ریکارڈز' : 'Recorded Date-Wise & Shed-Wise Farm History'}
            </h4>
            <p className="text-[11px] text-[#f4efe6]/55">
              {isUr
                ? 'ریکارڈ تاریخ کے مطابق ترتیب شدہ (تازہ تاریخ سب سے اوپر)'
                : 'Ordered by canonical record date (newest date first)'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...FARM_SHED_IDS] as const).map((sid) => {
              const active = historyShedFilter === sid;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => setHistoryShedFilter(sid)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#d4af37] text-[#051a10] border-[#fff2b2]'
                      : 'bg-[#051a10] text-[#f3df88]/80 border-[#d4af37]/25 hover:border-[#d4af37]/60'
                  }`}
                >
                  {sid === 'ALL' ? (isUr ? 'تمام' : 'All') : sid.replace('-', ' ')}
                </button>
              );
            })}
          </div>
        </div>

        {filteredHistoryRecords.length === 0 ? (
          <div className="rounded-2xl border border-[#d4af37]/15 bg-[#051a10]/60 p-6 text-center text-xs text-[#f4efe6]/55">
            {isUr
              ? 'اس شیڈ کے لیے ابھی تک کوئی روزانہ فارم ریکارڈ محفوظ نہیں کیا گیا۔'
              : 'No daily farm records posted yet for this filter. Publish an entry above to auto-credit eligible investors.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/80">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-[#0a2618] text-[#f3df88]/85 uppercase font-bold">
                <tr>
                  <th className="px-3 py-2.5">{isUr ? 'تاریخ / شیڈ' : 'Date / Shed'}</th>
                  <th className="px-3 py-2.5">{isUr ? 'زندہ / اموات' : 'Alive / Dead'}</th>
                  <th className="px-3 py-2.5">{isUr ? 'پیدا / فروخت' : 'Prod / Sold'}</th>
                  <th className="px-3 py-2.5">{isUr ? 'ریٹ' : 'Price'}</th>
                  <th className="px-3 py-2.5">{isUr ? 'آمدن / اخراجات' : 'Rev / Exp'}</th>
                  <th className="px-3 py-2.5">{isUr ? 'خالص P&L' : 'Net P&L'}</th>
                  <th className="px-3 py-2.5 text-right">{isUr ? '50/50 و آٹو کریڈٹ' : '50/50 & Auto-Credit'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d4af37]/15 text-[#f4efe6]/85 font-mono">
                {filteredHistoryRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5 font-sans font-bold text-[#f4efe6]">
                      {r.recordDate}
                      <span className="block text-[10px] font-mono font-bold text-[#d4af37]">
                        {r.shedId || 'Shed-101'} •{' '}
                        <span className="font-sans font-normal text-[#f4efe6]/55 capitalize">
                          {r.periodType}
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="text-emerald-300">{r.aliveHensCount.toLocaleString()}</span>
                      <span className="text-[#f4efe6]/40"> / </span>
                      <span className={r.naturalMortalityCount > 0 ? 'text-rose-300' : 'text-[#f4efe6]/60'}>
                        {r.naturalMortalityCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {r.eggsProduced.toLocaleString()} / {r.eggsSold.toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5">Rs. {r.eggMarketPricePkr}</td>
                    <td className="px-3 py-2.5">
                      <span className="text-emerald-300">Rs. {r.grossRevenuePkr.toLocaleString()}</span>
                      <span className="block text-[10px] text-rose-300/80">
                        Exp: Rs. {r.totalExpensesPkr.toLocaleString()}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-2.5 font-bold ${
                        r.netProfitOrLossPkr > 0
                          ? 'text-emerald-300'
                          : r.netProfitOrLossPkr < 0
                          ? 'text-rose-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {r.netProfitOrLossPkr >= 0 ? '+' : '-'}Rs.{' '}
                      {Math.abs(r.netProfitOrLossPkr).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="text-[#f3df88] block">
                        M: Rs. {r.mudaribSharePkr.toLocaleString()}
                      </span>
                      <span className="text-emerald-300 block">
                        I: Rs. {r.investorPoolSharePkr.toLocaleString()}
                      </span>
                      {typeof r.autoCreditedInvestorsCount === 'number' && (
                        <span className="text-[10px] text-emerald-200/80 block">
                          Auto: {r.autoCreditedInvestorsCount}u • Rs. {(r.totalAutoCreditedPkr || 0).toLocaleString()}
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
