'use client';

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { formatCurrency } from '@/lib/currency';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';

export interface ProjectionPoint {
  month: number;
  label: string;
  principal: number;
  totalBalance: number;
  cumulativeInterest: number;
  cumulativeTax: number;
  cumulativeAdmin: number;
}

interface InterestProjectionChartProps {
  data: ProjectionPoint[];
}

export function InterestProjectionChart({ data }: InterestProjectionChartProps) {
  const { showBalance } = useBalanceVisibility();

  const formatYAxis = (v: number) => {
    if (!showBalance) return '••';
    if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}M`;
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}jt`;
    if (v >= 1_000) return `${Math.round(v / 1_000)}rb`;
    return String(v);
  };

  return (
    <div className="h-[240px] sm:h-[280px] w-full min-w-0 overflow-hidden">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="interestTotalGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="interestPrincipalGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366f1" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#6366f1" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="currentColor"
            className="text-zinc-100 dark:text-zinc-800/70"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: '#71717A' }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={22}
          />
          <YAxis
            tick={{ fontSize: 10, fill: '#71717A' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={formatYAxis}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload || !payload.length) return null;
              const p = payload[0].payload as ProjectionPoint;
              const netGain = p.totalBalance - p.principal;
              return (
                <div className="bg-zinc-900 dark:bg-zinc-800 text-white p-3 text-xs rounded-2xl shadow-xl border border-zinc-800 dark:border-zinc-700 space-y-1.5 min-w-[190px]">
                  <p className="font-bold text-zinc-200 border-b border-zinc-700/80 pb-1">
                    {p.label} {p.month > 0 ? `(Bulan ke-${p.month})` : '(Saat Ini)'}
                  </p>
                  <div className="flex justify-between gap-3 tabular-nums">
                    <span className="text-zinc-400">Total Saldo:</span>
                    <strong className="text-white">
                      {showBalance ? formatCurrency(p.totalBalance) : '••••••'}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-3 tabular-nums">
                    <span className="text-zinc-400">Modal + Setoran:</span>
                    <span className="text-indigo-300 font-semibold">
                      {showBalance ? formatCurrency(p.principal) : '••••••'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 tabular-nums">
                    <span className="text-zinc-400">Net Bunga − Admin:</span>
                    <span
                      className={
                        netGain >= 0
                          ? 'text-emerald-400 font-bold'
                          : 'text-rose-400 font-bold'
                      }
                    >
                      {showBalance
                        ? `${netGain >= 0 ? '+' : '-'}${formatCurrency(Math.abs(netGain))}`
                        : '••••••'}
                    </span>
                  </div>
                  {p.cumulativeTax > 0 && (
                    <div className="flex justify-between gap-3 text-[11px] tabular-nums text-zinc-400 pt-0.5 border-t border-zinc-800">
                      <span>Total Pajak:</span>
                      <span className="text-rose-300">
                        {showBalance ? `-${formatCurrency(p.cumulativeTax)}` : '••••••'}
                      </span>
                    </div>
                  )}
                  {p.cumulativeAdmin > 0 && (
                    <div className="flex justify-between gap-3 text-[11px] tabular-nums text-zinc-400">
                      <span>Total Admin:</span>
                      <span className="text-amber-300">
                        {showBalance ? `-${formatCurrency(p.cumulativeAdmin)}` : '••••••'}
                      </span>
                    </div>
                  )}
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="principal"
            stroke="#6366f1"
            strokeWidth={1.75}
            strokeDasharray="4 4"
            fill="url(#interestPrincipalGrad)"
            name="Modal + Setoran"
          />
          <Area
            type="monotone"
            dataKey="totalBalance"
            stroke="#10b981"
            strokeWidth={2.5}
            fill="url(#interestTotalGrad)"
            name="Total Saldo"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
