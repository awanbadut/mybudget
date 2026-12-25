'use client';

import Link from 'next/link';
import { formatCurrency } from '@/lib/currency';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Eye,
  EyeOff,
  PiggyBank,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { cn, triggerHaptic } from '@/lib/utils';

interface DashboardSummaryProps {
  balance: number;
  totalIncome: number;
  totalExpense: number;
  totalSavings: number;
  savingRate: number;
  effectiveIncome: number;
  cycleLabel?: string;
  isHistorical?: boolean;
  budgetRemainingTotal?: number;
  safeDailySpend?: number;
  daysRemaining?: number;
  heldFundsTotal?: number;
  physicalOperationalBalance?: number;
}

export function DashboardSummary({
  balance,
  totalIncome,
  totalExpense,
  cycleLabel,
  isHistorical = false,
  budgetRemainingTotal = 0,
  safeDailySpend,
  daysRemaining,
  heldFundsTotal = 0,
  physicalOperationalBalance,
}: DashboardSummaryProps) {
  const { showBalance: showAmount, toggleBalance } = useBalanceVisibility();

  const mask = '••••••';
  const display = (val: number) => {
    if (!showAmount) return mask;
    return formatCurrency(Math.abs(val));
  };

  const cycleNetCash = totalIncome - totalExpense;
  const heroValue = isHistorical ? cycleNetCash : balance;
  const isPositive = heroValue >= 0;

  return (
    <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.12)] dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.55)] w-full min-w-0 transition-colors">
      {/* ═══════════ Signature Obsidian Balance Header ═══════════ */}
      <div className="hero-obsidian relative px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white overflow-hidden">
        {/* Top Row: Label + Eye Toggle & Status Pills */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11.5px] sm:text-xs font-semibold text-zinc-300/90 tracking-tight select-none truncate">
              {isHistorical ? `Sisa Siklus (${cycleLabel})` : 'Total Saldo Aktif'}
            </span>
            <button
              type="button"
              onClick={toggleBalance}
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-300 hover:text-white bg-white/10 hover:bg-white/15 border border-white/10 transition-all active:scale-95 flex-shrink-0"
              aria-label={showAmount ? 'Sembunyikan saldo' : 'Tampilkan saldo'}
            >
              {showAmount ? (
                <EyeOff className="w-3.5 h-3.5" strokeWidth={2.2} />
              ) : (
                <Eye className="w-3.5 h-3.5" strokeWidth={2.2} />
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {!isHistorical && daysRemaining !== undefined && (
              <span className="text-[10.5px] sm:text-[11px] font-semibold text-zinc-300 bg-white/10 border border-white/10 px-2.5 py-0.5 rounded-full tabular-nums">
                {daysRemaining}h lagi
              </span>
            )}
            <span
              className={cn(
                'inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full border',
                isPositive
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                  : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  isPositive ? 'bg-emerald-400' : 'bg-rose-400'
                )}
              />
              {isHistorical ? (isPositive ? 'Surplus' : 'Defisit') : isPositive ? 'Aman' : 'Defisit'}
            </span>
          </div>
        </div>

        {/* Main Balance Number */}
        <div className="mt-3 sm:mt-3.5">
          <p className="font-extrabold text-[clamp(1.9rem,6.8vw,3.1rem)] text-white tracking-[-0.03em] tabular-nums leading-none break-all">
            {heroValue < 0 && showAmount && <span className="text-rose-400">-</span>}
            {display(heroValue)}
          </p>

          {!isHistorical && safeDailySpend !== undefined && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.08] border border-white/10 text-[11.5px] sm:text-xs backdrop-blur-sm">
                {safeDailySpend > 0 ? (
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" strokeWidth={2.2} />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" strokeWidth={2.2} />
                )}
                <span className="text-zinc-300 font-medium">Aman belanja:</span>
                <span className="font-bold text-white tabular-nums">
                  {display(safeDailySpend)}/hari
                </span>
              </div>

              {heldFundsTotal > 0 && (
                <Link
                  href="/debts?tab=custody"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-[11px] sm:text-xs text-indigo-200 transition-colors"
                  title="Saldo aktif sudah dikurangi uang titipan agar tidak terpakai"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-300 flex-shrink-0" />
                  <span>Menjaga titipan:</span>
                  <strong className="text-white tabular-nums">{display(heldFundsTotal)}</strong>
                  {physicalOperationalBalance !== undefined && (
                    <span className="hidden sm:inline text-indigo-200/80 tabular-nums">
                      · Fisik {display(physicalOperationalBalance)}
                    </span>
                  )}
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ═══════════ Clean Lower Dock: Quick Actions + Cashflow Strip ═══════════ */}
      <div className="p-3.5 sm:p-5 space-y-3.5">
        {/* DANA-Style 4 Primary Quick Actions Dock */}
        {!isHistorical && (
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <Link
              href="/transactions?action=new&type=expense"
              onClick={() => triggerHaptic('light')}
              className="group flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-800/60 active:scale-95 transition-all touch-manipulation"
            >
              <div className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-100/80 dark:border-rose-900/40 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <ArrowUpRight className="w-5 h-5" strokeWidth={2.25} />
              </div>
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">Keluar</span>
            </Link>

            <Link
              href="/transactions?action=new&type=income"
              onClick={() => triggerHaptic('light')}
              className="group flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-800/60 active:scale-95 transition-all touch-manipulation"
            >
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100/80 dark:border-emerald-900/40 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <ArrowDownLeft className="w-5 h-5" strokeWidth={2.25} />
              </div>
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">Masuk</span>
            </Link>

            <Link
              href="/transactions?action=new&type=transfer"
              onClick={() => triggerHaptic('light')}
              className="group flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-800/60 active:scale-95 transition-all touch-manipulation"
            >
              <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-100/80 dark:border-blue-900/40 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <ArrowLeftRight className="w-5 h-5" strokeWidth={2.25} />
              </div>
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">Pindah</span>
            </Link>

            <Link
              href="/savings"
              onClick={() => triggerHaptic('light')}
              className="group flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-800/60 active:scale-95 transition-all touch-manipulation"
            >
              <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100/80 dark:border-amber-900/40 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <PiggyBank className="w-5 h-5" strokeWidth={2.1} />
              </div>
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">Tabungan</span>
            </Link>
          </div>
        )}

        {/* Clean 2x2 / 4-col Cashflow Strip */}
        <div
          className={cn(
            'grid grid-cols-2 lg:grid-cols-4 gap-2',
            !isHistorical && 'pt-3 border-t border-zinc-100 dark:border-zinc-800/80'
          )}
        >
          <MetricCell
            label="Pemasukan"
            value={display(totalIncome)}
            icon={<ArrowDown className="w-3 h-3 text-emerald-600 dark:text-emerald-400" strokeWidth={2.5} />}
            iconBg="bg-emerald-50 dark:bg-emerald-950/50"
          />
          <MetricCell
            label="Pengeluaran"
            value={display(totalExpense)}
            icon={<ArrowUp className="w-3 h-3 text-rose-600 dark:text-rose-400" strokeWidth={2.5} />}
            iconBg="bg-rose-50 dark:bg-rose-950/50"
          />
          <MetricCell
            label="Selisih Siklus"
            value={`${cycleNetCash < 0 && showAmount ? '-' : ''}${display(cycleNetCash)}`}
            icon={<Wallet className="w-3 h-3 text-blue-600 dark:text-blue-400" strokeWidth={2.3} />}
            iconBg="bg-blue-50 dark:bg-blue-950/50"
          />
          <MetricCell
            label="Sisa Budget"
            value={`${budgetRemainingTotal < 0 && showAmount ? '-' : ''}${display(budgetRemainingTotal)}`}
            icon={<TrendingUp className="w-3 h-3 text-amber-600 dark:text-amber-400" strokeWidth={2.3} />}
            iconBg="bg-amber-50 dark:bg-amber-950/50"
          />
        </div>
      </div>
    </div>
  );
}

function MetricCell({
  label,
  value,
  icon,
  iconBg,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  iconBg: string;
}) {
  return (
    <div className="bg-zinc-50/90 dark:bg-zinc-800/50 rounded-2xl px-3 py-2.5 space-y-1 min-w-0 border border-zinc-100 dark:border-zinc-800">
      <div className="flex items-center gap-1.5">
        <div className={`w-5 h-5 rounded-md ${iconBg} flex items-center justify-center flex-shrink-0`}>
          {icon}
        </div>
        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">{label}</span>
      </div>
      <p className="font-bold text-[13.5px] sm:text-sm text-zinc-900 dark:text-white tabular-nums truncate leading-tight">
        {value}
      </p>
    </div>
  );
}
