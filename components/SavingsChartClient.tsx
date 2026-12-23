'use client';

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { formatCurrency } from '@/lib/currency';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';

interface SavingsChartClientProps {
  data: { label: string; amount: number; monthly: number }[];
}

export function SavingsChartClient({ data = [] }: SavingsChartClientProps) {
  const { showBalance } = useBalanceVisibility();
  const safeData = Array.isArray(data) ? data : [];
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-4 w-full min-w-0 overflow-hidden transition-colors">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-xs sm:text-sm text-zinc-900 dark:text-white truncate">
          Perkembangan Tabungan
        </h3>
        <span className="text-[11px] sm:text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-full flex-shrink-0">
          6 Bulan Terakhir
        </span>
      </div>

      <div className="h-[200px] sm:h-[210px] w-full min-w-0 overflow-hidden">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={safeData} margin={{ top: 10, right: 5, left: -25, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-zinc-100 dark:text-zinc-800/60" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#71717A' }} axisLine={false} tickLine={false} />
            <YAxis
              tick={{ fontSize: 10, fill: '#71717A' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => (showBalance ? `${(v / 1000000).toFixed(0)}jt` : '••')}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0];
                  const monthly = Number(item.payload.monthly || 0);
                  return (
                    <div className="bg-zinc-900 dark:bg-zinc-800 text-white p-2.5 text-xs rounded-xl shadow-lg border border-zinc-800 dark:border-zinc-700 space-y-1">
                      <p className="font-semibold text-zinc-300">{item.payload.label}</p>
                      <p className="font-bold text-white tabular-nums">
                        Total: {showBalance ? formatCurrency(Number(item.value)) : '••••••'}
                      </p>
                      <p
                        className={`text-[11px] font-semibold tabular-nums ${
                          monthly >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        Bulan ini:{' '}
                        {showBalance
                          ? `${monthly >= 0 ? '+' : '-'}${formatCurrency(Math.abs(monthly))}`
                          : '••••••'}
                      </p>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Bar dataKey="amount" fill="#10B981" radius={[6, 6, 0, 0]} name="Kumulatif" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default SavingsChartClient;
