import React, { useMemo, useState } from 'react';
import { EggCollectionRecord } from '../types/farm';
import { buildUserDateWisePerformance, UserDateWisePoint } from '../utils/mudarabahRules';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Egg,
  Coins,
  Warehouse,
  BarChart3,
  Scale,
} from 'lucide-react';

interface YieldChartProps {
  collections: EggCollectionRecord[];
  assignedShedIds?: string[];
  lang: 'en' | 'ur';
}

function formatCalendarShort(dateStr: string, isUr: boolean): string {
  const safe = String(dateStr || '');
  if (!safe) return '—';
  const parsed = new Date(`${safe.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return safe;
  return parsed.toLocaleDateString(isUr ? 'ur-PK' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatCalendarFull(dateStr: string, isUr: boolean): string {
  const safe = String(dateStr || '');
  if (!safe) return '—';
  const parsed = new Date(`${safe.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return safe;
  return parsed.toLocaleDateString(isUr ? 'ur-PK' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const YieldChart: React.FC<YieldChartProps> = ({
  collections,
  assignedShedIds = [],
  lang,
}) => {
  const isUr = lang === 'ur';
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const safeCollections = Array.isArray(collections) ? collections : [];
  const safeAssigned = Array.isArray(assignedShedIds) ? assignedShedIds : [];

  const perf = useMemo(
    () => buildUserDateWisePerformance(safeCollections, safeAssigned, rangeDays),
    [safeCollections, safeAssigned, rangeDays]
  );

  const safePoints = Array.isArray(perf?.chronologicalPoints) ? perf.chronologicalPoints : [];
  const hasData = safePoints.length > 0;
  const activePoint: UserDateWisePoint | null = useMemo(() => {
    if (!hasData) return null;
    if (selectedDateKey) {
      const match = safePoints.find((p) => p?.date === selectedDateKey);
      if (match) return match;
    }
    return safePoints[safePoints.length - 1] || null;
  }, [hasData, safePoints, selectedDateKey]);

  const maxBarScale = Math.max(Number(perf?.maxAbsAmountPkr) || 0, 1);

  return (
    <div className="rounded-3xl border border-[#d4af37]/30 bg-[#0a2618]/90 p-5 sm:p-6 shadow-xl backdrop-blur-sm space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#d4af37]/20 text-[#f3df88] border border-[#d4af37]/30">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#f4efe6]">
                {isUr
                  ? 'تاریخ وار یومیہ کارکردگی اور منافع گراف'
                  : 'Date-Wise Daily Profit & Performance Graph'}
              </h3>
              {assignedShedIds.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#051a10] border border-[#d4af37]/30 px-2 py-0.5 text-[10px] font-mono font-bold text-[#f3df88]">
                  <Warehouse className="h-3 w-3 text-[#d4af37]" />
                  {assignedShedIds.join(', ')}
                </span>
              )}
            </div>
            <p className="text-xs text-[#f4efe6]/60 mt-0.5">
              {isUr
                ? 'ہر درج شدہ تاریخ پر آپ کے شیڈ کا حقیقی 50/50 مضاربہ نفع / نقصان (بغیر اندراج شدہ دنوں پر کوئی رقم نہیں)'
                : 'Exact per-date 50/50 Mudarabah profit & loss credited for your shed(s) — only submitted dates shown'}
            </p>
          </div>
        </div>

        {/* Date Window Selector (7D / 14D / 30D) */}
        <div className="flex items-center gap-1 rounded-xl bg-[#051a10] p-1 border border-[#d4af37]/25">
          {([7, 14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                rangeDays === days
                  ? 'bg-[#d4af37] text-[#051a10] shadow-sm'
                  : 'text-[#f3df88]/75 hover:text-[#f3df88]'
              }`}
            >
              {days}
              {isUr ? ' دن' : 'D'}
            </button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-2xl border border-dashed border-[#d4af37]/25 bg-[#051a10]/50 p-8 text-center">
          <Egg className="mx-auto h-11 w-11 text-[#d4af37]/40 mb-2" />
          <p className="text-sm font-semibold text-[#f4efe6]/85">
            {isUr
              ? 'ابھی تک آپ کے شیڈ کی کوئی تاریخ وار انٹری درج نہیں ہوئی'
              : 'No date-wise daily farm entries posted for your shed yet'}
          </p>
          <p className="text-xs text-[#f4efe6]/55 mt-1 max-w-md mx-auto">
            {isUr
              ? 'جیسے ہی ایڈمن آپ کے شیڈ کا کسی تاریخ کا یومیہ فارم ریکارڈ شائع کرے گا، آپ کا 50/50 مضاربہ حصہ یہاں تاریخ وار گراف اور فہرست میں ظاہر ہوگا۔ غیر درج شدہ دنوں پر کوئی خودکار ادائیگی نہیں ہوتی۔'
              : 'As soon as Admin publishes a Daily Farm Entry for your shed, each date’s exact 50/50 Mudarabah credit will appear here. No automatic payout is generated for unsubmitted days.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Compact 3-Metric Summary Strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-2xl border border-emerald-500/30 bg-[#051a10]/80 px-3 py-2.5">
              <span className="text-[10px] font-bold uppercase text-emerald-300/80 block">
                {isUr ? 'مجموعی کریڈٹ' : 'Credited Profit'}
              </span>
              <span className="text-sm sm:text-base font-black font-mono text-emerald-300">
                +Rs. {perf.totalWalletCreditedPkr.toLocaleString()}
              </span>
              {perf.totalLossNotesPkr > 0 && (
                <span className="block text-[10px] font-mono font-bold text-rose-300 mt-0.5">
                  {isUr ? 'کل نقصان:' : 'Loss:'} -Rs. {perf.totalLossNotesPkr.toLocaleString()}
                </span>
              )}
            </div>
            <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 px-3 py-2.5">
              <span className="text-[10px] font-bold uppercase text-[#f3df88]/80 block">
                {isUr ? 'درج شدہ دن' : 'Recorded Days'}
              </span>
              <span className="text-xs sm:text-sm font-black font-mono text-[#f4efe6]">
                <span className="text-emerald-300">{perf.profitDaysCount}P</span>
                {perf.lossDaysCount > 0 && (
                  <span className="text-rose-300"> • {perf.lossDaysCount}L</span>
                )}
                {perf.breakevenDaysCount > 0 && (
                  <span className="text-slate-300"> • {perf.breakevenDaysCount}B</span>
                )}
              </span>
            </div>
            <div className="rounded-2xl border border-[#d4af37]/25 bg-[#051a10]/80 px-3 py-2.5">
              <span className="text-[10px] font-bold uppercase text-[#f3df88]/80 block">
                {isUr ? 'انڈوں کا حصہ' : 'Eggs Share'}
              </span>
              <span className="text-sm sm:text-base font-black font-mono text-[#f3df88]">
                {perf.totalEggsShare.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Interactive Date-Wise Bar Graph */}
          <div className="rounded-2xl border border-[#d4af37]/20 bg-[#051a10]/75 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-[10px] text-[#f4efe6]/60">
              <span className="font-semibold text-[#f3df88]/85">
                {isUr
                  ? 'تفصیل دیکھنے کے لیے کسی بھی تاریخ کے بار پر کلک کریں'
                  : 'Click any date bar to inspect exact shed credit & eggs'}
              </span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-[#9e7b1a] to-[#fff2b2]" />
                  {isUr ? 'منافع دن' : 'Profit Day'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-rose-800 to-rose-400" />
                  {isUr ? 'نقصان دن' : 'Loss Day'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div
                className="flex items-end gap-2 sm:gap-3 h-48 pt-6 px-1 min-w-full"
                style={{
                  minWidth:
                    perf.chronologicalPoints.length > 7
                      ? `${perf.chronologicalPoints.length * 64}px`
                      : undefined,
                }}
              >
                {perf.chronologicalPoints.map((point) => {
                  const isSelected = activePoint?.date === point.date;
                  const magnitude =
                    point.outcome === 'profit'
                      ? point.walletCreditPkr
                      : point.outcome === 'loss'
                      ? point.lossNotePkr
                      : 0;
                  const heightPct =
                    point.outcome === 'breakeven'
                      ? 14
                      : Math.max(20, Math.round((magnitude / maxBarScale) * 100));
                  const shortDate = formatCalendarShort(point.date, isUr);

                  return (
                    <button
                      key={point.date}
                      type="button"
                      onClick={() => setSelectedDateKey(point.date)}
                      aria-label={`${point.date} ${
                        point.outcome === 'profit'
                          ? `+Rs. ${point.walletCreditPkr}`
                          : point.outcome === 'loss'
                          ? `Loss Rs. ${point.lossNotePkr}`
                          : 'Rs. 0'
                      }`}
                      className={`flex-1 min-w-[52px] flex flex-col items-center h-full justify-end group cursor-pointer rounded-xl px-1 py-1 transition-all ${
                        isSelected
                          ? 'bg-[#d4af37]/15 ring-1 ring-[#f3df88]/60'
                          : 'hover:bg-[#0a2618]/70'
                      }`}
                    >
                      {/* Bar top value */}
                      <span
                        className={`text-[10px] font-mono font-extrabold mb-1.5 whitespace-nowrap ${
                          point.outcome === 'profit'
                            ? 'text-emerald-300'
                            : point.outcome === 'loss'
                            ? 'text-rose-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {point.outcome === 'profit'
                          ? `+${point.walletCreditPkr.toLocaleString()}`
                          : point.outcome === 'loss'
                          ? `-${point.lossNotePkr.toLocaleString()}`
                          : 'Rs. 0'}
                      </span>

                      {/* Bar track & column */}
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full max-w-[38px] rounded-t-lg transition-all duration-300 ${
                            point.outcome === 'profit'
                              ? 'bg-gradient-to-t from-[#9e7b1a] via-[#d4af37] to-[#fff2b2] shadow-md shadow-[#d4af37]/30'
                              : point.outcome === 'loss'
                              ? 'bg-gradient-to-t from-rose-900 via-rose-500 to-rose-300 shadow-md shadow-rose-500/25'
                              : 'bg-gradient-to-t from-slate-700 to-slate-400'
                          } ${isSelected ? 'brightness-115 scale-x-105' : 'group-hover:brightness-110'}`}
                        />
                      </div>

                      {/* Calendar date label */}
                      <span
                        className={`text-[10px] font-bold mt-2 whitespace-nowrap ${
                          isSelected ? 'text-[#f3df88]' : 'text-[#f4efe6]/70'
                        }`}
                      >
                        {shortDate}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Selected Date Inspector Banner */}
          {activePoint && (
            <div
              className={`rounded-2xl border p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 text-xs ${
                activePoint.outcome === 'profit'
                  ? 'border-emerald-500/35 bg-emerald-950/30'
                  : activePoint.outcome === 'loss'
                  ? 'border-rose-500/40 bg-rose-950/30'
                  : 'border-slate-500/35 bg-slate-900/35'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span className="font-extrabold text-[#f4efe6]">
                    {formatCalendarFull(activePoint.date, isUr)}
                  </span>
                  <span className="font-mono text-[10px] text-[#f3df88]/75">
                    ({activePoint.date})
                  </span>
                  {activePoint.shedIds.map((sid) => (
                    <span
                      key={sid}
                      className="rounded-md bg-[#051a10] border border-[#d4af37]/30 px-1.5 py-0.5 text-[10px] font-mono font-bold text-[#f3df88]"
                    >
                      {sid}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#f4efe6]/75">
                  <span className="inline-flex items-center gap-1">
                    <Egg className="h-3 w-3 text-[#d4af37]" />
                    {activePoint.eggsShare.toLocaleString()} {isUr ? 'انڈے حصہ' : 'Eggs Share'}
                  </span>
                  {activePoint.hensCount > 0 && (
                    <span className="font-mono">
                      {activePoint.hensCount} {isUr ? 'مرغیاں' : 'Hens'}
                    </span>
                  )}
                  <span className="text-[#f3df88]/80 font-semibold">
                    {isUr ? '50/50 حقیقی مضاربہ' : '50/50 Actual Mudarabah'}
                  </span>
                </div>
              </div>

              <div className="text-right">
                {activePoint.outcome === 'profit' ? (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 px-3 py-1.5">
                    <TrendingUp className="h-4 w-4 text-emerald-400" />
                    <span className="font-mono font-black text-sm text-emerald-300">
                      +Rs. {activePoint.walletCreditPkr.toLocaleString()}
                    </span>
                  </div>
                ) : activePoint.outcome === 'loss' ? (
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 rounded-xl bg-rose-950/80 border border-rose-500/45 px-3 py-1.5">
                      <TrendingDown className="h-4 w-4 text-rose-400" />
                      <span className="font-mono font-black text-sm text-rose-300">
                        {activePoint.lossNotePkr > 0
                          ? `-Rs. ${activePoint.lossNotePkr.toLocaleString()}`
                          : isUr
                          ? 'نقصان دن (Rs. 0)'
                          : 'Loss Day (Rs. 0)'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 text-[10px] font-mono">
                      {activePoint.walletDeductionPkr > 0 && (
                        <span className="rounded bg-rose-950/80 border border-rose-500/35 px-1.5 py-0.5 text-rose-200">
                          {isUr ? 'والٹ کٹوتی:' : 'Wallet:'} -Rs.{' '}
                          {activePoint.walletDeductionPkr.toLocaleString()}
                        </span>
                      )}
                      {activePoint.capitalLossDeductionPkr > 0 && (
                        <span className="rounded bg-amber-950/80 border border-amber-500/40 px-1.5 py-0.5 text-amber-200">
                          {isUr ? 'سرمایہ ایڈجسٹمنٹ:' : 'Capital:'} -Rs.{' '}
                          {activePoint.capitalLossDeductionPkr.toLocaleString()}
                        </span>
                      )}
                      {activePoint.hensReduced > 0 && (
                        <span className="rounded bg-rose-950/80 border border-rose-400/40 px-1.5 py-0.5 text-rose-200 font-bold">
                          -{activePoint.hensReduced} {isUr ? 'مرغیاں' : 'Hens'}
                        </span>
                      )}
                      {activePoint.walletDeductionPkr === 0 &&
                        activePoint.capitalLossDeductionPkr === 0 && (
                          <span className="text-rose-300/80">
                            {isUr ? 'نقصان دن • کوئی منافع کریڈٹ نہیں' : 'Loss Day • No Profit Credited'}
                          </span>
                        )}
                    </div>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900/80 border border-slate-500/40 px-3 py-1.5">
                    <Scale className="h-3.5 w-3.5 text-slate-300" />
                    <span className="font-mono font-bold text-xs text-slate-200">
                      {isUr ? 'برابر (Rs. 0)' : 'Break-Even (Rs. 0)'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Date-Wise Breakdown List (Newest First) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#f3df88]/85 px-1">
              <span className="inline-flex items-center gap-1.5">
                <Coins className="h-3.5 w-3.5 text-[#d4af37]" />
                {isUr ? 'تاریخ وار تفصیلی فہرست' : 'Date-Wise Share Breakdown'}
              </span>
              <span className="font-mono text-[10px] text-[#f4efe6]/55">
                {perf.descendingPoints.length} {isUr ? 'تاریخیں' : 'dates'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {perf.descendingPoints.map((point) => {
                const isSelected = activePoint?.date === point.date;
                return (
                  <button
                    key={`row-${point.date}`}
                    type="button"
                    onClick={() => setSelectedDateKey(point.date)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#d4af37]/70 bg-[#0d3320]/90 shadow-md'
                        : 'border-[#d4af37]/20 bg-[#051a10]/70 hover:border-[#d4af37]/45'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Calendar className="h-3.5 w-3.5 text-[#d4af37] shrink-0" />
                        <span className="font-bold text-[#f4efe6]">
                          {formatCalendarShort(point.date, isUr)}
                        </span>
                        <span className="text-[10px] font-mono text-[#f4efe6]/45">
                          {point.date}
                        </span>
                        {point.shedIds.length > 0 && (
                          <span className="rounded bg-[#0a2618] border border-[#d4af37]/25 px-1.5 py-0.5 text-[9px] font-mono font-bold text-[#f3df88]">
                            {point.shedIds.join(', ')}
                          </span>
                        )}
                      </div>
                      <span className="block text-[10px] text-[#f4efe6]/55 mt-0.5">
                        {point.eggsShare.toLocaleString()} {isUr ? 'انڈے' : 'Eggs'}
                        {point.outcome === 'loss'
                          ? point.hensReduced > 0
                            ? isUr
                              ? ` • -${point.hensReduced} مرغیاں (نقصان ایڈجسٹمنٹ)`
                              : ` • -${point.hensReduced} Hens (Capital Adj.)`
                            : point.walletDeductionPkr > 0
                            ? isUr
                              ? ' • والٹ سے کٹوتی'
                              : ' • Wallet Deducted'
                            : isUr
                            ? ' • نقصان دن'
                            : ' • Loss Day'
                          : point.autoCredited
                          ? isUr
                            ? ' • خودکار والٹ کریڈٹ'
                            : ' • Auto-Credited'
                          : ''}
                      </span>
                    </div>

                    <div className="shrink-0 text-right">
                      {point.outcome === 'profit' ? (
                        <span className="inline-block font-mono font-extrabold text-emerald-300 bg-emerald-950/70 px-2.5 py-1 rounded-lg border border-emerald-500/35">
                          +Rs. {point.walletCreditPkr.toLocaleString()}
                        </span>
                      ) : point.outcome === 'loss' ? (
                        <div className="space-y-0.5">
                          <span className="inline-block font-mono font-extrabold text-rose-300 bg-rose-950/80 px-2.5 py-1 rounded-lg border border-rose-500/40">
                            {point.lossNotePkr > 0
                              ? `-Rs. ${point.lossNotePkr.toLocaleString()}`
                              : isUr
                              ? 'نقصان • Rs. 0'
                              : 'Loss • Rs. 0'}
                          </span>
                          {(point.walletDeductionPkr > 0 || point.capitalLossDeductionPkr > 0) && (
                            <span className="block text-[9px] font-mono text-rose-300/85">
                              {point.walletDeductionPkr > 0
                                ? `${isUr ? 'والٹ' : 'W'}: -${point.walletDeductionPkr.toLocaleString()}`
                                : ''}
                              {point.walletDeductionPkr > 0 && point.capitalLossDeductionPkr > 0
                                ? ' • '
                                : ''}
                              {point.capitalLossDeductionPkr > 0
                                ? `${isUr ? 'سرمایہ' : 'Cap'}: -${point.capitalLossDeductionPkr.toLocaleString()}`
                                : ''}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="inline-block font-mono font-bold text-slate-300 bg-slate-900/70 px-2.5 py-1 rounded-lg border border-slate-500/35">
                          Rs. 0
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
