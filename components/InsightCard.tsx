'use client';

import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { Sparkles, AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface BudgetItem {
  categoryId: string;
  amount: number;
  spent: number;
  percentage: number;
  category: { name: string } | null;
}

interface InsightCardProps {
  totalIncome: number;
  totalExpense: number;
  budgets: BudgetItem[];
  effectiveIncome: number;
  foodSpent: number;
  foodBudgetTotal: number;
  month: number;
  year: number;
  pendingInstallmentsCount: number;
}

export function InsightCard({
  totalIncome, totalExpense, budgets, effectiveIncome, pendingInstallmentsCount
}: InsightCardProps) {
  const { formatMasked } = useBalanceVisibility();
  const insights: { type: 'info' | 'warning' | 'success'; text: string }[] = [];

  for (const budget of budgets) {
    if (budget.amount > 0 && budget.percentage === 100) {
      insights.push({
        type: 'success',
        text: `Pengeluaran ${budget.category?.name || 'kategori'} tepat sesuai alokasi — pas dengan rencana.`,
      });
    } else if (budget.amount > 0 && budget.percentage > 100) {
      insights.push({
        type: 'warning',
        text: `Pengeluaran ${budget.category?.name || 'kategori'} melebihi alokasi (${budget.percentage}%) — perlu diperhatikan bulan depan.`,
      });
    } else if (budget.amount > 0 && budget.percentage >= 80 && budget.percentage < 100) {
      insights.push({
        type: 'warning',
        text: `Pengeluaran ${budget.category?.name || 'kategori'} mendekati batas (${budget.percentage}%) — sisakan ruang untuk sisa siklus.`,
      });
    } else if (budget.amount > 0 && budget.percentage < 50 && budget.spent > 0) {
      insights.push({
        type: 'success',
        text: `Pengeluaran ${budget.category?.name || 'kategori'} sangat terkendali (${budget.percentage}%) — bagus.`,
      });
    }
  }

  const estimatedSavings = effectiveIncome > 0 ? effectiveIncome - totalExpense : totalIncome - totalExpense;
  if (effectiveIncome > 0 || totalIncome > 0) {
    if (estimatedSavings >= 0) {
      insights.push({
        type: 'info',
        text: `Estimasi surplus siklus ini: ${formatMasked(estimatedSavings)} — bisa dialokasikan ke tabungan.`,
      });
    } else {
      insights.push({
        type: 'warning',
        text: `Pengeluaran siklus ini melebihi pemasukan sebesar ${formatMasked(Math.abs(estimatedSavings))} — kurangi pos non-esensial.`,
      });
    }
  }

  if (pendingInstallmentsCount > 0) {
    insights.push({
      type: 'warning',
      text: `Ada ${pendingInstallmentsCount} cicilan aktif yang belum lunas — cek jadwal jatuh tempo di halaman Cicilan.`,
    });
  }

  if (insights.length === 0) {
    insights.push({
      type: 'info',
      text: 'Catat transaksi secara rutin untuk mendapatkan evaluasi keuangan otomatis.',
    });
  }

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.04)] p-4 sm:p-5 space-y-3 transition-colors">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-4 h-4" strokeWidth={2} />
        </div>
        <h3 className="font-semibold text-[13.5px] text-zinc-900 dark:text-white">
          Catatan &amp; Evaluasi
        </h3>
      </div>

      <div className="space-y-2">
        {insights.slice(0, 4).map((insight, i) => {
          const isWarn = insight.type === 'warning';
          const isSuccess = insight.type === 'success';

          return (
            <div
              key={i}
              className={`flex gap-2.5 items-start p-3 rounded-xl border text-[12px] leading-relaxed ${
                isWarn
                  ? 'bg-amber-50/80 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-100'
                  : isSuccess
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-100'
                  : 'bg-zinc-50 dark:bg-zinc-800/70 border-zinc-200/80 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <div className="flex-shrink-0 mt-0.5">
                {isWarn
                  ? <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" strokeWidth={2.2} />
                  : isSuccess
                  ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={2.2} />
                  : <Info className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={2.2} />}
              </div>
              <p>{insight.text}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
