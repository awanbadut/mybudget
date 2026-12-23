'use client';

import { calculateProgress } from '@/lib/calculations';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { Target } from 'lucide-react';
import Link from 'next/link';

interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string | null;
}

export function SavingsGoalCard({ goal }: { goal: SavingsGoal }) {
  const { formatMasked } = useBalanceVisibility();
  const progress = calculateProgress(goal.currentAmount, goal.targetAmount);
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);

  return (
    <Link href="/savings" className="block group">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-3.5 transition-all hover:border-zinc-300 dark:hover:border-zinc-700 active:scale-[0.99]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
              <Target className="w-4 h-4" strokeWidth={2} />
            </div>
            <h4 className="font-semibold text-[13px] text-zinc-900 dark:text-white leading-tight truncate">
              {goal.name}
            </h4>
          </div>
          <span className="flex-shrink-0 text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {progress}%
          </span>
        </div>

        {/* Progress bar */}
        <div className="space-y-2">
          <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-[5px] rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex justify-between items-baseline">
            <span className="text-[12px] font-bold text-zinc-900 dark:text-white tabular-nums">
              {formatMasked(goal.currentAmount)}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
              Sisa {formatMasked(remaining)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
