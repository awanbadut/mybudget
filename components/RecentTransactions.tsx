'use client';

import { formatCurrency } from '@/lib/currency';
import { formatDateShort } from '@/lib/dates';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import {
  Home, UtensilsCrossed, CreditCard, Music, ShoppingBag, Car,
  ShoppingCart, FileText, Heart, MoreHorizontal, TrendingUp, Banknote, Gift, Laptop, ArrowLeftRight,
  PiggyBank, Scale, Plus, ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';

const ICON_MAP: Record<string, React.ElementType> = {
  Home,
  UtensilsCrossed,
  CreditCard,
  Music,
  ShoppingBag,
  Car,
  ShoppingCart,
  FileText,
  Heart,
  MoreHorizontal,
  TrendingUp,
  Banknote,
  Gift,
  Laptop,
};

interface Transaction {
  id: string;
  name: string;
  amount: number;
  type: string;
  transactionDate: string;
  category: {
    name: string;
    color: string | null;
    icon: string | null;
  } | null;
}

interface RecentTransactionsProps {
  transactions: Transaction[];
}

export function RecentTransactions({ transactions }: RecentTransactionsProps) {
  const { showBalance } = useBalanceVisibility();
  if (transactions.length === 0) {
    return (
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 sm:p-10 text-center space-y-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-colors">
        <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-400 flex items-center justify-center mx-auto">
          <MoreHorizontal className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <p className="font-semibold text-[14px] text-zinc-900 dark:text-white">Belum ada transaksi di siklus ini</p>
          <p className="text-[12.5px] text-zinc-400 dark:text-zinc-500">Mulai catat transaksi untuk memantau sisa uang & pos anggaran.</p>
        </div>
        <div className="pt-1">
          <Link
            href="/transactions?action=new"
            className="inline-flex items-center gap-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all duration-200 active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Catat Transaksi Baru</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden transition-colors">
      {transactions.map((tx, index) => {
        const isIncome = tx.type === 'income';
        const isTransfer = tx.type === 'transfer';
        const isAdjustment = tx.name.startsWith('Penyesuaian Saldo') || (tx.name.toLowerCase().includes('penyesuaian saldo'));
        const isCustody =
          !isAdjustment &&
          (tx.name.startsWith('Terima Titipan:') ||
            tx.name.startsWith('Kembalikan Titipan:'));
        const isSavingsTransfer = !isAdjustment && !isCustody && ((isTransfer || tx.type === 'expense') && (
          tx.category?.name === 'Tabungan' ||
          tx.name.startsWith('Setor Tabungan')
        ));
        const iconName = tx.category?.icon || 'MoreHorizontal';
        const CategoryIcon = isTransfer ? ArrowLeftRight : (ICON_MAP[iconName] || MoreHorizontal);
        const isLast = index === transactions.length - 1;

        return (
          <Link
            key={tx.id}
            href="/transactions"
            className={cn(
              'flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 active:bg-zinc-100 dark:active:bg-zinc-800 transition-colors group',
              !isLast && 'border-b border-zinc-100 dark:border-zinc-800'
            )}
          >
            {/* Icon + details */}
            <div className="flex items-center gap-3 min-w-0">
              <div className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0',
                isAdjustment
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                  : isCustody
                  ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                  : isSavingsTransfer
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                  : isTransfer
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  : isIncome
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
              )}>
                {isAdjustment ? (
                  <Scale className="w-4 h-4" strokeWidth={2} />
                ) : isCustody ? (
                  <ShieldCheck className="w-4 h-4" strokeWidth={2} />
                ) : isSavingsTransfer ? (
                  <PiggyBank className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <CategoryIcon className="w-4 h-4" strokeWidth={2} />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-[13.5px] text-zinc-900 dark:text-white truncate leading-tight">
                  {tx.name}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={cn(
                    'text-[11px] truncate',
                    isAdjustment
                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                      : isCustody
                      ? 'text-indigo-600 dark:text-indigo-400 font-medium'
                      : isSavingsTransfer
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-zinc-400 dark:text-zinc-500'
                  )}>
                    {isAdjustment
                      ? 'Penyesuaian Saldo'
                      : isCustody
                      ? 'Uang Titipan'
                      : isSavingsTransfer
                      ? 'Setor Tabungan'
                      : isTransfer
                      ? 'Transfer Antar Dompet'
                      : (tx.category?.name || 'Umum')}
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700 text-[9px] select-none">·</span>
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 flex-shrink-0">
                    {formatDateShort(tx.transactionDate)}
                  </span>
                </div>
              </div>
            </div>

            {/* Amount */}
            <div className="text-right flex-shrink-0">
              <p className={cn(
                'font-bold text-[14px] tabular-nums leading-tight',
                isSavingsTransfer
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isTransfer
                  ? 'text-blue-600 dark:text-blue-400'
                  : isIncome
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-zinc-900 dark:text-white'
              )}>
                {showBalance
                  ? `${isSavingsTransfer ? '→ ' : isTransfer ? '⇄ ' : isIncome ? '+' : '-'}${formatCurrency(tx.amount)}`
                  : '••••••'}
              </p>
              <span className={cn(
                'text-[10px] font-medium block mt-0.5',
                isSavingsTransfer
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isTransfer
                  ? 'text-blue-600 dark:text-blue-400'
                  : isIncome
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-zinc-400 dark:text-zinc-500'
              )}>
                {isSavingsTransfer ? 'Tabungan' : isTransfer ? 'Transfer' : isIncome ? 'Masuk' : 'Keluar'}
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
