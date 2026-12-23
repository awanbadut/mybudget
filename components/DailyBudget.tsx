'use client';

import { formatCurrency } from '@/lib/currency';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { UtensilsCrossed, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getCycleByOffset } from '@/lib/dates';
import { cn } from '@/lib/utils';

interface DailyBudgetProps {
  foodBudgetTotal: number;
  foodSpent: number;
  salaryDate?: number;
  isStudentMode?: boolean;
  cycleOffset?: number;
}

export function DailyBudget({
  foodBudgetTotal,
  foodSpent,
  salaryDate = 25,
  isStudentMode = false,
  cycleOffset = 0,
}: DailyBudgetProps) {
  const { showBalance, formatMasked } = useBalanceVisibility();
  const cycle = getCycleByOffset(salaryDate, isStudentMode, cycleOffset);
  const { totalDays, elapsedDays, daysRemaining, label, isHistorical } = cycle;

  const budgetRemaining = foodBudgetTotal - foodSpent;
  const dailyTarget = foodBudgetTotal > 0 ? Math.round(foodBudgetTotal / totalDays) : 0;
  const dailyAllowance = daysRemaining > 0 ? Math.max(0, Math.round(budgetRemaining / daysRemaining)) : 0;
  const percentageSpent = foodBudgetTotal > 0 ? Math.min(100, Math.round((foodSpent / foodBudgetTotal) * 100)) : 0;
  const dailyActual = elapsedDays > 0 ? Math.round(foodSpent / elapsedDays) : 0;
  const isOverBudget = (dailyActual > dailyTarget && dailyTarget > 0) || budgetRemaining < 0;

  if (foodBudgetTotal === 0) return null;

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5 space-y-4 w-full min-w-0 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Soft-tinted amber icon */}
          <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <UtensilsCrossed className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-[13.5px] sm:text-[14.5px] text-zinc-900 dark:text-white leading-none">
              {isHistorical ? 'Evaluasi Jatah Makan' : 'Jatah Makan Harian'}
            </h3>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1 truncate">{label}</p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 flex-shrink-0">
          <Clock className="w-3 h-3" strokeWidth={2} />
          <span>{isHistorical ? `${totalDays} hari (Selesai)` : `${daysRemaining}h lagi`}</span>
        </div>
      </div>

      {/* Main allowance block */}
      <div className="bg-zinc-50 dark:bg-zinc-800 rounded-xl p-4 border border-zinc-100 dark:border-zinc-700 flex items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 block mb-1">
            {isHistorical
              ? budgetRemaining >= 0
                ? 'Sisa Uang Makan di Akhir Siklus'
                : 'Melebihi Jatah Makan Siklus'
              : 'Jatah hari ini'}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-bold text-[1.9rem] sm:text-[2.2rem] text-zinc-900 dark:text-white tabular-nums leading-none">
              {showBalance
                ? isHistorical
                  ? `${budgetRemaining < 0 ? '-' : ''}${formatCurrency(Math.abs(budgetRemaining))}`
                  : formatCurrency(dailyAllowance)
                : '••••••'}
            </span>
            {!isHistorical && (
              <span className="text-[12px] text-zinc-400 dark:text-zinc-500 font-medium">/hari</span>
            )}
          </div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1.5">
            Target ideal: <strong className="text-zinc-700 dark:text-zinc-300 font-semibold">{formatMasked(dailyTarget)}/hari</strong>
          </p>
        </div>
        {/* Status badge */}
        <span className={cn(
          'inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1 rounded-full flex-shrink-0',
          isOverBudget
            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
        )}>
          {isOverBudget
            ? <><AlertTriangle className="w-3 h-3" strokeWidth={2.5} /><span>{isHistorical ? 'Lewat' : 'Hemat'}</span></>
            : <><CheckCircle2 className="w-3 h-3" strokeWidth={2.5} /><span>Aman</span></>}
        </span>
      </div>

      {/* Progress strip */}
      <div className="space-y-2 min-w-0">
        <div className="flex justify-between text-[11.5px] font-medium gap-2">
          <span className="text-zinc-400 dark:text-zinc-500 truncate">
            Terpakai <strong className="text-zinc-700 dark:text-zinc-300 tabular-nums">{formatMasked(foodSpent)}</strong> ({percentageSpent}%)
          </span>
          <span className="text-zinc-400 dark:text-zinc-500 flex-shrink-0">
            Sisa{' '}
            <strong className={cn('tabular-nums', budgetRemaining >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {formatMasked(budgetRemaining)}
            </strong>
          </span>
        </div>

        <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-[5px] rounded-full overflow-hidden">
          <div
            className={cn('h-full rounded-full transition-all duration-500', isOverBudget ? 'bg-rose-500' : 'bg-emerald-500')}
            style={{ width: `${percentageSpent}%` }}
          />
        </div>

        <div className="flex justify-between items-center text-[11px] text-zinc-400 dark:text-zinc-500 gap-2">
          <span className="truncate">Total: {formatMasked(foodBudgetTotal)}</span>
          <span className="flex-shrink-0">Rata-rata: {formatMasked(dailyActual)}/hari</span>
        </div>
      </div>
    </div>
  );
}
