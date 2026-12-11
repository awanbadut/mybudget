'use client';

import { useMemo } from 'react';
import { formatCurrency } from '@/lib/currency';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { Wallet, AlertTriangle, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ForecastCardProps {
  balance: number;
  totalExpense: number;
  effectiveIncome: number;
  elapsedDays: number;
  daysRemaining: number;
  salaryDate: number;
  isStudentMode?: boolean;
}

export function ForecastCard({
  balance,
  totalExpense,
  effectiveIncome,
  elapsedDays,
  daysRemaining,
  salaryDate,
  isStudentMode = false,
}: ForecastCardProps) {
  const { showBalance, formatMasked } = useBalanceVisibility();
  const calculation = useMemo(() => {
    const safeElapsed = Math.max(1, elapsedDays);
    const isHistorical = daysRemaining <= 0;
    const inclusiveRemaining = Math.max(1, daysRemaining);
    // elapsedDays already includes today, so future days left after today = daysRemaining - 1
    const futureDays = isHistorical ? 0 : Math.max(0, daysRemaining - 1);

    const dailyBurnRate = Math.round(totalExpense / safeElapsed);
    const projectedFinalExpense = totalExpense + (dailyBurnRate * futureDays);
    const projectedEndingBalance = balance - (dailyBurnRate * futureDays);
    const safeDailyCeiling = isHistorical ? 0 : Math.max(0, Math.round(balance / inclusiveRemaining));

    let status: 'surplus' | 'warning' | 'deficit' = 'surplus';
    let statusLabel = 'Aman';
    let statusBadgeClass = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';

    const baseline = effectiveIncome > 0 ? effectiveIncome : Math.max(balance + totalExpense, 1);

    if (projectedEndingBalance < 0 || balance <= 0) {
      status = 'deficit';
      statusLabel = 'Berisiko';
      statusBadgeClass = 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    } else if (projectedEndingBalance < 0.1 * baseline) {
      status = 'warning';
      statusLabel = 'Waspada';
      statusBadgeClass = 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
    }

    let advisoryClass = 'bg-zinc-50 dark:bg-zinc-800/70 border-zinc-200/80 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300';
    if (status === 'deficit') advisoryClass = 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/70 text-rose-800 dark:text-rose-200';
    if (status === 'warning') advisoryClass = 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-800/70 text-amber-800 dark:text-amber-200';

    return {
      dailyBurnRate,
      projectedFinalExpense,
      projectedEndingBalance,
      safeDailyCeiling,
      status,
      statusLabel,
      statusBadgeClass,
      advisoryClass,
    };
  }, [balance, totalExpense, effectiveIncome, elapsedDays, daysRemaining]);

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5 transition-colors space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
            <Wallet className="w-4 h-4" strokeWidth={2} />
          </div>
          <div>
            <h3 className="font-semibold text-[13.5px] sm:text-[14.5px] text-zinc-900 dark:text-white leading-none">
              {isStudentMode ? 'Prediksi Saldo Akhir Bulan' : 'Prediksi Saldo Gajian'}
            </h3>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1 leading-snug">
              {isStudentMode ? 'Estimasi sisa uang di akhir bulan ini' : `Estimasi sisa uang di tanggal ${salaryDate}`}
            </p>
          </div>
        </div>
        {/* Solid status badge */}
        <span className={cn('text-[11px] font-bold px-3 py-1 rounded-full flex-shrink-0', calculation.statusBadgeClass)}>
          {calculation.statusLabel}
        </span>
      </div>

      {/* 3-metric row */}
      <div className="grid grid-cols-3 gap-px bg-zinc-100 dark:bg-zinc-800 rounded-xl overflow-hidden border border-zinc-100 dark:border-zinc-800">
        <Metric
          label="Rata-rata/hari"
          value={formatMasked(calculation.dailyBurnRate)}
          sub={`${elapsedDays} hari lalu`}
          valueClass="text-zinc-900 dark:text-white"
        />
        <Metric
          label="Batas aman/hari"
          value={formatMasked(calculation.safeDailyCeiling)}
          sub={`${daysRemaining} hari lagi`}
          valueClass="text-emerald-600 dark:text-emerald-400"
        />
        <Metric
          label={isStudentMode ? 'Est. saldo akhir' : 'Est. saldo gajian'}
          value={formatMasked(calculation.projectedEndingBalance)}
          sub={isStudentMode ? 'Akhir bulan ini' : `Tgl ${salaryDate} mendatang`}
          valueClass={calculation.projectedEndingBalance >= 0 ? 'text-zinc-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}
        />
      </div>

      {/* Advisory */}
      <div className={cn('p-3 rounded-xl text-[11.5px] flex items-start gap-2.5 border leading-relaxed', calculation.advisoryClass)}>
        {calculation.status === 'deficit'
          ? <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" strokeWidth={2.2} />
          : calculation.status === 'warning'
          ? <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" strokeWidth={2.2} />
          : <Zap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" strokeWidth={2.2} />}
        <p>
          {calculation.status === 'deficit'
            ? `Sisa saldo habis sebelum ${isStudentMode ? 'akhir bulan' : 'gajian'} jika pola belanja berlanjut. Batasi maksimal ${formatCurrency(calculation.safeDailyCeiling)}/hari.`
            : calculation.status === 'warning'
            ? `Saldo mulai menipis. Usahakan di bawah ${formatCurrency(calculation.safeDailyCeiling)}/hari agar ada sisa di ${isStudentMode ? 'akhir bulan' : `tanggal ${salaryDate}`}.`
            : `Ritme belanja terkendali. Proyeksi sisa ${formatCurrency(calculation.projectedEndingBalance)} di ${isStudentMode ? 'akhir bulan' : 'tanggal gajian'}.`}
        </p>
      </div>
    </div>
  );
}

function Metric({ label, value, sub, valueClass }: { label: string; value: string; sub: string; valueClass: string }) {
  return (
    <div className="bg-white dark:bg-zinc-900 px-3 py-2.5 space-y-1 min-w-0">
      <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 font-medium block truncate">{label}</span>
      <p className={cn('font-bold text-[13px] sm:text-[14px] tabular-nums truncate leading-none', valueClass)}>{value}</p>
      <span className="text-[10px] text-zinc-400 dark:text-zinc-500 block truncate">{sub}</span>
    </div>
  );
}
