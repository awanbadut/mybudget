'use client';

import { useState, useMemo } from 'react';
import { formatCurrency } from '@/lib/currency';
import { calculateSavingRate } from '@/lib/calculations';
import { formatDate, getJakartaNow, getJakartaTodayString, toDateString } from '@/lib/dates';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { cn } from '@/lib/utils';
import {
  ArrowDownLeft,
  ArrowUpRight,
  PiggyBank,
  Wallet,
  Download,
  Printer,
  TrendingUp,
  TrendingDown,
  Minus,
  Calendar,
  History,
  Copy,
} from 'lucide-react';
import { NetWorthCard } from '@/components/NetWorthCard';
import { CycleSelector, CycleOption } from '@/components/CycleSelector';
import { CycleHistoryRecap } from '@/components/CycleHistoryRecap';
import { FilterBottomSheet } from '@/components/FilterBottomSheet';
import { PaginationBar } from '@/components/PaginationBar';
import { downloadTransactionsCSV, formatCycleSummaryText } from '@/lib/csv-export';
import { useToast } from '@/hooks/use-toast';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';

const FILTERS = [
  { label: '30 Hari', days: 30 },
  { label: '3 Bulan', days: 90 },
  { label: '6 Bulan', days: 180 },
  { label: '1 Tahun', days: 365 },
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

interface Transaction {
  id: string;
  name: string;
  type: string;
  amount: number;
  transactionDate: string;
  note?: string | null;
  categoryId?: string | null;
  category: { id?: string; name: string; color: string | null; icon?: string | null } | null;
  accountId?: string | null;
  account?: { id: string; name: string; type: string } | null;
  toAccountId?: string | null;
  toAccount?: { id: string; name: string; type: string } | null;
}

interface SavingsTransaction {
  id: string;
  amount: number;
  transactionDate: string;
}

interface SavingsGoal {
  id: string;
  name: string;
  currentAmount?: number;
  transactions: SavingsTransaction[];
}

interface DebtItem {
  id: string;
  name: string;
  status: string;
  installments: Array<{
    id: string;
    amount: number;
    status: string;
  }>;
}

interface Props {
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  debts?: DebtItem[];
  custodyFunds?: Array<{
    id: string;
    accountId: string | null;
    totalAmount: number;
    returnedAmount: number;
    status: string;
  }>;
  categories?: Array<{ id: string; name: string; type: string }>;
  accounts?: Array<{ id: string; name: string; type: string; balance: number }>;
  cycles?: CycleOption[];
  budgets?: Array<any>;
  foodBudgetTotal?: number;
  salaryDate?: number;
  isStudentMode?: boolean;
}

export function ReportsClient({
  transactions,
  savingsGoals,
  debts = [],
  custodyFunds = [],
  categories = [],
  accounts = [],
  cycles = [],
  budgets = [],
  foodBudgetTotal = 0,
  salaryDate = 25,
  isStudentMode = false,
}: Props) {
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [viewMode, setViewMode] = useState<'cycle' | 'days'>('cycle');
  const [selectedCycleOffset, setSelectedCycleOffset] = useState<number>(0);
  const [filterDays, setFilterDays] = useState(30);
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterAccount, setFilterAccount] = useState<string>('all');
  const [trendPage, setTrendPage] = useState(1);
  const [trendPageSize, setTrendPageSize] = useState(10);

  const activeCycle = useMemo(
    () => cycles.find(c => c.offset === selectedCycleOffset) || cycles[0],
    [cycles, selectedCycleOffset]
  );

  const prevCycle = useMemo(
    () => cycles.find(c => c.offset === selectedCycleOffset - 1) || null,
    [cycles, selectedCycleOffset]
  );

  const todayStr = useMemo(() => getJakartaTodayString(), []);
  const cutoffDate = useMemo(() => {
    const d = getJakartaNow();
    d.setDate(d.getDate() - filterDays);
    return toDateString(d);
  }, [filterDays]);

  // Base date-filtered transactions (either by selected cycle or rolling days bounded by today)
  const dateFiltered = useMemo(() => {
    if (viewMode === 'cycle' && activeCycle) {
      return transactions.filter(
        t => t.transactionDate >= activeCycle.startDateStr && t.transactionDate <= activeCycle.endDateStr
      );
    }
    return transactions.filter(t => t.transactionDate >= cutoffDate && t.transactionDate <= todayStr);
  }, [transactions, viewMode, activeCycle, cutoffDate, todayStr]);

  // Apply Category & Bank/Tunai filters on top of dateFiltered
  const filtered = useMemo(() => {
    return dateFiltered.filter(t => {
      if (filterCategory !== 'all') {
        if (t.categoryId !== filterCategory && t.category?.name !== filterCategory) return false;
      }
      if (filterAccount !== 'all') {
        if (t.accountId !== filterAccount && t.toAccountId !== filterAccount) return false;
      }
      return true;
    });
  }, [dateFiltered, filterCategory, filterAccount]);

  const totalIncome = filtered.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = filtered.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const savings = totalIncome - totalExpense;
  const savingRate = calculateSavingRate(totalIncome, savings);

  // Previous cycle stats for CycleHistoryRecap
  const prevCycleStats = useMemo(() => {
    if (!prevCycle) return { income: 0, expense: 0 };
    const txs = transactions.filter(
      t => t.transactionDate >= prevCycle.startDateStr && t.transactionDate <= prevCycle.endDateStr
    );
    return {
      income: txs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      expense: txs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
    };
  }, [transactions, prevCycle]);

  // Compute budgets with spending for the selected cycle
  const cycleBudgetsWithSpending = useMemo(() => {
    return budgets.map((b: any) => {
      const spent = dateFiltered
        .filter(t => t.categoryId === b.categoryId && t.type === 'expense')
        .reduce((sum, t) => sum + t.amount, 0);
      return {
        ...b,
        spent,
        remaining: b.amount - spent,
        percentage: b.amount > 0 ? Math.round((spent / b.amount) * 100) : 0,
      };
    });
  }, [budgets, dateFiltered]);

  const cycleFoodSpent = useMemo(() => {
    return dateFiltered
      .filter(t => {
        const cat = t.category?.name?.toLowerCase();
        return t.type === 'expense' && (cat === 'makan' || cat === 'makanan');
      })
      .reduce((sum, t) => sum + t.amount, 0);
  }, [dateFiltered]);

  // Historical Cycle Summary Table (last 6 cycles)
  const cycleHistoryComparison = useMemo(() => {
    const matchingBudgets =
      filterCategory === 'all'
        ? budgets
        : budgets.filter((b: any) => b.categoryId === filterCategory || b.category?.name === filterCategory);
    const hasFoodBudget = matchingBudgets.some(
      (b: any) => b.category?.name?.toLowerCase() === 'makan' || b.category?.name?.toLowerCase() === 'makanan'
    );
    const includeSettingsFood =
      !hasFoodBudget &&
      foodBudgetTotal > 0 &&
      (filterCategory === 'all' || filterCategory.toLowerCase() === 'makan' || filterCategory.toLowerCase() === 'makanan');
    const baseTotalBudget =
      matchingBudgets.reduce((s: number, b: any) => s + (b.amount || 0), 0) +
      (includeSettingsFood ? foodBudgetTotal : 0);

    return cycles.slice(0, 6).map(cyc => {
      const cycTxs = transactions.filter(
        t =>
          t.transactionDate >= cyc.startDateStr &&
          t.transactionDate <= cyc.endDateStr &&
          (filterCategory === 'all' || t.categoryId === filterCategory || t.category?.name === filterCategory) &&
          (filterAccount === 'all' || t.accountId === filterAccount || t.toAccountId === filterAccount)
      );
      const inc = cycTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const exp = cycTxs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      const net = inc - exp;

      // Pos budget spent in this cycle
      const posSpent = matchingBudgets.reduce((sum: number, b: any) => {
        const s = cycTxs
          .filter(t => t.categoryId === b.categoryId && t.type === 'expense')
          .reduce((acc, t) => acc + t.amount, 0);
        return sum + s;
      }, 0);
      const foodS = cycTxs
        .filter(t => {
          const cat = t.category?.name?.toLowerCase();
          return t.type === 'expense' && (cat === 'makan' || cat === 'makanan');
        })
        .reduce((acc, t) => acc + t.amount, 0);
      const totalPosSpent = posSpent + (includeSettingsFood ? foodS : 0);
      const posRemaining = baseTotalBudget - totalPosSpent;

      return {
        ...cyc,
        shortLabel: cyc.label.split(' ').slice(0, 2).join(' ') + ' - ' + cyc.label.split('-')[1]?.trim().split(' ').slice(0, 2).join(' '),
        income: inc,
        expense: exp,
        savings: net,
        posBudgetTotal: baseTotalBudget,
        posRemaining,
        txCount: cycTxs.length,
      };
    });
  }, [cycles, transactions, budgets, foodBudgetTotal, filterCategory, filterAccount]);

  // Separate savings wallets vs operational wallets vs custody funds to prevent double-counting in Net Worth
  const { lifetimeCashBalance, totalSavingsAmount, heldFundsTotal } = useMemo(() => {
    const savingsWallets = accounts.filter(a => a.type === 'savings');
    const operationalWallets = accounts.filter(a => a.type !== 'savings' && a.type !== 'custody');
    const custodyAccountIds = new Set(accounts.filter(a => a.type === 'custody').map(a => a.id));
    const savingsAccountIds = new Set(savingsWallets.map(a => a.id));

    let heldInOperationalTotal = 0;
    let heldInSavingsTotal = 0;
    let totalHeld = 0;
    for (const c of custodyFunds) {
      if (c.status === 'returned') continue;
      const rem = Math.max(0, (c.totalAmount || 0) - (c.returnedAmount || 0));
      if (rem <= 0) continue;
      totalHeld += rem;
      if (c.accountId && custodyAccountIds.has(c.accountId)) {
        // Already isolated in custody pocket
      } else if (c.accountId && savingsAccountIds.has(c.accountId)) {
        heldInSavingsTotal += rem;
      } else {
        heldInOperationalTotal += rem;
      }
    }

    const operationalBal = operationalWallets.reduce((sum, a) => sum + (a.balance || 0), 0) - heldInOperationalTotal;
    const savingsWalletBal = Math.max(
      0,
      savingsWallets.reduce((sum, a) => sum + Math.max(0, a.balance || 0), 0) - heldInSavingsTotal
    );
    const goalsTotal = savingsGoals.reduce((sum, g) => sum + (g.currentAmount || 0), 0);

    const syncedSavings = savingsWallets.length > 0
      ? Math.max(savingsWalletBal, goalsTotal)
      : goalsTotal;

    const cashBal = accounts.length > 0
      ? operationalBal
      : transactions.reduce((sum, t) => {
          if (t.type === 'income') return sum + t.amount;
          if (t.type === 'expense') return sum - t.amount;
          return sum;
        }, 0);

    return {
      lifetimeCashBalance: cashBal,
      totalSavingsAmount: syncedSavings,
      heldFundsTotal: totalHeld,
    };
  }, [transactions, accounts, savingsGoals, custodyFunds]);

  // Total pending debts
  const totalPendingDebtAmount = useMemo(() => {
    return debts
      .filter(d => d.status === 'active')
      .flatMap(d => d.installments || [])
      .filter(i => i.status === 'pending')
      .reduce((sum, i) => sum + i.amount, 0);
  }, [debts]);

  // Chart data: if viewMode === 'cycle', show last 6 cycles comparison!
  const chartData = useMemo(() => {
    if (viewMode === 'cycle' && cycleHistoryComparison.length > 0) {
      return [...cycleHistoryComparison].reverse().map(c => ({
        label: c.shortLabel,
        income: c.income,
        expense: c.expense,
        savings: c.savings,
      }));
    }
    const map: Record<string, { income: number; expense: number }> = {};
    filtered.forEach(t => {
      const [y, m] = t.transactionDate.split('-').map(Number);
      const key = `${MONTH_NAMES[m - 1]} ${y}`;
      if (!map[key]) map[key] = { income: 0, expense: 0 };
      if (t.type === 'income') map[key].income += t.amount;
      else if (t.type === 'expense') map[key].expense += t.amount;
    });
    return Object.entries(map).map(([label, data]) => ({
      label,
      ...data,
      savings: data.income - data.expense,
    }));
  }, [viewMode, cycleHistoryComparison, filtered]);

  // Expense by category
  const expenseByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    filtered
      .filter(t => t.type === 'expense')
      .forEach(t => {
        const name = t.category?.name || 'Lainnya';
        map[name] = (map[name] || 0) + t.amount;
      });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .map(([name, amount]) => ({ name, amount }));
  }, [filtered]);

  // Category Trends comparing selected cycle vs previous cycle
  const categoryTrends = useMemo(() => {
    const currentMap: Record<string, number> = {};
    const previousMap: Record<string, number> = {};

    if (viewMode === 'cycle' && activeCycle && prevCycle) {
      transactions.forEach(t => {
        if (t.type !== 'expense') return;
        if (filterAccount !== 'all' && t.accountId !== filterAccount) return;
        const cat = t.category?.name || 'Lainnya';
        if (t.transactionDate >= activeCycle.startDateStr && t.transactionDate <= activeCycle.endDateStr) {
          currentMap[cat] = (currentMap[cat] || 0) + t.amount;
        } else if (t.transactionDate >= prevCycle.startDateStr && t.transactionDate <= prevCycle.endDateStr) {
          previousMap[cat] = (previousMap[cat] || 0) + t.amount;
        }
      });
    } else {
      const now = getJakartaNow();
      const d30 = new Date(now);
      d30.setDate(d30.getDate() - 30);
      const d60 = new Date(now);
      d60.setDate(d60.getDate() - 60);
      const d30Str = toDateString(d30);
      const d60Str = toDateString(d60);

      transactions.forEach(t => {
        if (t.type !== 'expense') return;
        const cat = t.category?.name || 'Lainnya';
        if (t.transactionDate >= d30Str) {
          currentMap[cat] = (currentMap[cat] || 0) + t.amount;
        } else if (t.transactionDate >= d60Str && t.transactionDate < d30Str) {
          previousMap[cat] = (previousMap[cat] || 0) + t.amount;
        }
      });
    }

    const allCatNames = Array.from(new Set([...Object.keys(currentMap), ...Object.keys(previousMap)]));

    return allCatNames
      .map(name => {
        const cur = currentMap[name] || 0;
        const prev = previousMap[name] || 0;
        const diff = cur - prev;
        let pct = 0;
        if (prev > 0) {
          pct = Math.round(((cur - prev) / prev) * 100);
        } else if (cur > 0) {
          pct = 100;
        }
        return {
          name,
          current: cur,
          previous: prev,
          diff,
          pct,
        };
      })
      .sort((a, b) => b.current - a.current);
  }, [transactions, viewMode, activeCycle, prevCycle, filterAccount]);

  // Export to CSV (Excel compatible, formula-safe, WIB filename)
  function handleExportCSV() {
    const ok = downloadTransactionsCSV(filtered, accounts, 'Laporan-Keuangan-MyBudget');
    if (!ok) {
      toast({ title: 'Tidak ada data untuk diekspor', variant: 'destructive' });
      return;
    }
    toast({ title: `Laporan ${filtered.length} transaksi (CSV/Excel) diunduh ✓` });
  }

  async function handleCopySummary() {
    const periodLabel =
      viewMode === 'cycle'
        ? activeCycle?.label || 'Siklus Aktif'
        : `${FILTERS.find((f) => f.days === filterDays)?.label || `${filterDays} Hari`} Terakhir`;
    const topCategories = expenseByCategory.slice(0, 5).map((c) => ({
      name: c.name,
      amount: c.amount,
      pct: totalExpense > 0 ? Math.round((c.amount / totalExpense) * 100) : 0,
    }));
    const summaryText = formatCycleSummaryText({
      periodLabel,
      totalIncome,
      totalExpense,
      savingRate,
      txCount: filtered.length,
      topCategories,
    });
    try {
      await navigator.clipboard.writeText(summaryText);
      toast({
        title: 'Ringkasan siklus disalin ✓',
        description: 'Siap ditempel ke WhatsApp atau catatan pribadimu.',
      });
    } catch {
      toast({ title: 'Gagal menyalin ke clipboard', variant: 'destructive' });
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Printable Report Header */}
      <div className="hidden print:block mb-6 border-b pb-4">
        <h1 className="text-2xl font-bold text-black">Laporan Keuangan Pribadi - My Budget</h1>
        <p className="text-xs text-gray-500">
          Dicetak pada {formatDate(todayStr)}
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="font-extrabold text-xl sm:text-2xl text-zinc-900 dark:text-white tracking-tight leading-tight">
            Laporan &amp; Riwayat Siklus
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Evaluasi pemasukan, pengeluaran, uang sisa per siklus ({isStudentMode ? 'Bulan Kalender' : `Tgl ${salaryDate}`}), serta filter per kategori &amp; bank/tunai
          </p>
        </div>

        {/* Action buttons (Copy Summary, CSV & Print) */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95 touch-manipulation"
            title="Salin ringkasan siklus siap tempel ke WhatsApp / Notes"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Salin Ringkasan</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95 touch-manipulation"
            title="Unduh laporan ke berkas CSV / Excel"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95 touch-manipulation"
            title="Cetak laporan atau simpan sebagai PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak / PDF</span>
          </button>
        </div>
      </div>

      {/* Signature Obsidian Report Hero Card */}
      <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.12)] dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.55)] no-print">
        <div className="hero-obsidian px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-zinc-300 truncate">
              Arus Kas Bersih · {viewMode === 'cycle' ? (activeCycle?.label || 'Siklus Aktif') : `${FILTERS.find(f => f.days === filterDays)?.label || `${filterDays} Hari`} Terakhir`}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border tabular-nums',
                totalIncome - totalExpense >= 0
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                  : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
              )}
            >
              {totalIncome - totalExpense >= 0 ? 'Surplus' : 'Defisit'} · Rasio Tabung {savingRate}%
            </span>
          </div>
          <p className="font-extrabold text-[clamp(1.75rem,6vw,2.65rem)] text-white tracking-[-0.03em] tabular-nums leading-none">
            {showBalance
              ? `${totalIncome - totalExpense < 0 ? '-' : '+'}${formatCurrency(Math.abs(totalIncome - totalExpense))}`
              : '••••••'}
          </p>
        </div>

        <div className="p-3.5 sm:px-6 sm:py-4 grid grid-cols-3 gap-2 text-xs">
          <div className="p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 min-w-0">
            <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">Pemasukan</span>
            <span className="font-extrabold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 tabular-nums truncate block mt-0.5">
              {showBalance ? `+${formatCurrency(totalIncome)}` : '••••••'}
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 min-w-0">
            <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">Pengeluaran</span>
            <span className="font-extrabold text-xs sm:text-sm text-rose-600 dark:text-rose-400 tabular-nums truncate block mt-0.5">
              {showBalance ? `-${formatCurrency(totalExpense)}` : '••••••'}
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 min-w-0">
            <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">Total Catatan</span>
            <span className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-white tabular-nums block mt-0.5">
              {filtered.length} transaksi
            </span>
          </div>
        </div>
      </div>

      {/* Mode Switcher + Filter Kategori & Bank/Tunai */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 sm:p-4 space-y-3 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Mode Toggle: Per Siklus (25-24) vs Rentang Hari */}
          <div className="flex gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setViewMode('cycle')}
              className={cn(
                'flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all touch-manipulation',
                viewMode === 'cycle'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              )}
            >
              <History className="w-3.5 h-3.5" />
              <span>Riwayat Per Siklus ({isStudentMode ? 'Bulanan' : `${salaryDate} ke ${salaryDate - 1 || 30}`})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('days')}
              className={cn(
                'flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all touch-manipulation',
                viewMode === 'days'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              )}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Rentang Hari (30h - 1Thn)</span>
            </button>
          </div>

          {/* Filter Kategori & Filter Bank/Tunai via Mobile Bottom Sheet */}
          <div className="w-full sm:w-auto">
            <FilterBottomSheet
              showSearch={false}
              showTypeBar={false}
              categories={categories}
              filterCategory={filterCategory}
              onFilterCategoryChange={setFilterCategory}
              accounts={accounts}
              filterAccount={filterAccount}
              onFilterAccountChange={setFilterAccount}
            />
          </div>
        </div>

        {/* If viewMode === 'days', show rolling days buttons */}
        {viewMode === 'days' && (
          <div className="flex gap-1.5 overflow-x-auto pt-1 text-xs">
            {FILTERS.map(f => (
              <button
                key={f.days}
                onClick={() => setFilterDays(f.days)}
                className={cn(
                  'px-3.5 py-1.5 rounded-xl font-medium whitespace-nowrap transition-all border touch-manipulation',
                  filterDays === f.days
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white border-zinc-200/80 dark:border-zinc-800'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* If viewMode === 'cycle', show CycleSelector & Multi-Cycle Comparison Table */}
      {viewMode === 'cycle' && cycles.length > 0 && (
        <>
          <CycleSelector
            cycles={cycles}
            currentOffset={selectedCycleOffset}
            salaryDate={salaryDate}
            isStudentMode={isStudentMode}
            onSelectOffset={setSelectedCycleOffset}
          />

          {/* Tabel Perbandingan 6 Siklus Terakhir */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 overflow-hidden shadow-sm">
            <div className="p-4 sm:px-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-zinc-900 dark:text-white">
                  Tabel Riwayat Siklus Bulanan ({isStudentMode ? '1 s/d Akhir Bulan' : `Tgl ${salaryDate} ke ${salaryDate - 1 || 30}`})
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Klik salah satu baris siklus untuk membuka rincian lengkap transaksi &amp; pos budgeting siklus tersebut
                </p>
              </div>
            </div>

            {/* Mobile Card List (No Horizontal Table Scroll on Phone) */}
            <div className="sm:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
              {cycleHistoryComparison.map(cyc => {
                const isSelected = cyc.offset === selectedCycleOffset;
                return (
                  <button
                    key={cyc.offset}
                    type="button"
                    onClick={() => setSelectedCycleOffset(cyc.offset)}
                    className={cn(
                      'w-full text-left p-3.5 transition-colors touch-manipulation space-y-2',
                      isSelected
                        ? 'bg-amber-50/70 dark:bg-amber-950/25'
                        : 'hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-xs text-zinc-900 dark:text-white truncate">
                          {cyc.label}
                        </span>
                        {cyc.offset === 0 && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex-shrink-0">
                            Aktif
                          </span>
                        )}
                        {cyc.offset === -1 && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 flex-shrink-0">
                            Kemarin
                          </span>
                        )}
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-semibold px-2 py-0.5 rounded-lg flex-shrink-0',
                          isSelected
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                        )}
                      >
                        {isSelected ? 'Aktif Dilihat' : 'Pilih'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
                      <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-lg p-2">
                        <p className="text-[9px] text-zinc-400">Pemasukan</p>
                        <p className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
                          {showBalance ? `+${formatCurrency(cyc.income)}` : '••••••'}
                        </p>
                      </div>
                      <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-lg p-2">
                        <p className="text-[9px] text-zinc-400">Pengeluaran</p>
                        <p className="font-bold text-rose-600 dark:text-rose-400 tabular-nums truncate">
                          {showBalance ? `-${formatCurrency(cyc.expense)}` : '••••••'}
                        </p>
                      </div>
                      <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-lg p-2">
                        <p className="text-[9px] text-zinc-400">Sisa Uang</p>
                        <p
                          className={cn(
                            'font-bold tabular-nums truncate',
                            cyc.savings >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {showBalance ? `${cyc.savings < 0 ? '-' : '+'}${formatCurrency(Math.abs(cyc.savings))}` : '••••••'}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400 border-b border-zinc-100 dark:border-zinc-800">
                    <th className="py-3 px-4 font-semibold">Siklus Rentang Tanggal</th>
                    <th className="py-3 px-4 font-semibold text-right">Pemasukan</th>
                    <th className="py-3 px-4 font-semibold text-right">Pengeluaran</th>
                    <th className="py-3 px-4 font-semibold text-right">Sisa Uang Siklus</th>
                    <th className="py-3 px-4 font-semibold text-right">Sisa Pos Budgeting</th>
                    <th className="py-3 px-4 font-semibold text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {cycleHistoryComparison.map(cyc => {
                    const isSelected = cyc.offset === selectedCycleOffset;
                    return (
                      <tr
                        key={cyc.offset}
                        onClick={() => setSelectedCycleOffset(cyc.offset)}
                        className={cn(
                          'cursor-pointer transition-colors',
                          isSelected
                            ? 'bg-amber-50/70 dark:bg-amber-950/25 font-semibold'
                            : 'hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40'
                        )}
                      >
                        <td className="py-3 px-4 text-zinc-900 dark:text-white whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>{cyc.label}</span>
                            {cyc.offset === 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                Aktif
                              </span>
                            )}
                            {cyc.offset === -1 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300">
                                Bulan Kemarin
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                          {showBalance ? `+${formatCurrency(cyc.income)}` : '••••••'}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                          {showBalance ? `-${formatCurrency(cyc.expense)}` : '••••••'}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap',
                            cyc.savings >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {showBalance ? `${cyc.savings < 0 ? '-' : '+'}${formatCurrency(Math.abs(cyc.savings))}` : '••••••'}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap',
                            cyc.posRemaining >= 0
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {showBalance ? `${cyc.posRemaining < 0 ? '-' : '+'}${formatCurrency(Math.abs(cyc.posRemaining))}` : '••••••'}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedCycleOffset(cyc.offset);
                            }}
                            className={cn(
                              'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors',
                              isSelected
                                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200'
                            )}
                          >
                            {isSelected ? 'Sedang Dilihat' : 'Lihat Detail'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Full Cycle Recap Component for Selected Cycle */}
          {activeCycle && (
            <CycleHistoryRecap
              cycleLabel={activeCycle.label}
              cycleEndDateStr={activeCycle.endDateStr}
              isHistorical={Boolean(activeCycle.isHistorical)}
              cycleIncome={dateFiltered.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)}
              cycleExpense={dateFiltered.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)}
              effectiveIncome={dateFiltered.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)}
              prevCycleLabel={prevCycle?.label || 'Siklus Lalu'}
              prevCycleIncome={prevCycleStats.income}
              prevCycleExpense={prevCycleStats.expense}
              budgets={cycleBudgetsWithSpending}
              foodBudgetTotal={foodBudgetTotal}
              foodSpent={cycleFoodSpent}
              transactions={dateFiltered}
              accounts={accounts}
              categories={categories}
              savingsGoals={savingsGoals}
            />
          )}
        </>
      )}

      {/* Summary 4-grid (for Days mode or quick overview) */}
      {viewMode === 'days' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 transition-colors">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Pemasukan</span>
              <div className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ArrowDownLeft className="w-3.5 h-3.5 stroke-[2.5]" />
              </div>
            </div>
            <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatMasked(totalIncome)}
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 transition-colors">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Pengeluaran</span>
              <div className="w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </div>
            </div>
            <p className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white tabular-nums">
              {formatMasked(totalExpense)}
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 transition-colors">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Sisa Uang (Surplus)</span>
              <div className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <PiggyBank className="w-3.5 h-3.5 stroke-[2.2]" />
              </div>
            </div>
            <p
              className={cn(
                'text-base sm:text-lg font-bold tabular-nums',
                savings >= 0 ? 'text-zinc-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {showBalance ? `${savings < 0 ? '-' : ''}${formatCurrency(Math.abs(savings))}` : '••••••'}
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 transition-colors">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Saving Rate</span>
              <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Wallet className="w-3.5 h-3.5 stroke-[2.2]" />
              </div>
            </div>
            <p className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white tabular-nums">
              {savingRate}%
            </p>
          </div>
        </div>
      )}

      {/* Net Worth Card in Reports */}
      <NetWorthCard
        totalSavings={totalSavingsAmount}
        currentBalance={lifetimeCashBalance}
        totalPendingDebt={totalPendingDebtAmount}
        totalHeldFunds={heldFundsTotal}
      />

      {/* Cashflow Chart */}
      {chartData.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 space-y-4 transition-colors">
          <h3 className="font-semibold text-sm text-zinc-900 dark:text-white">
            {viewMode === 'cycle'
              ? 'Grafik Perbandingan Antar Siklus (Pemasukan vs Pengeluaran)'
              : 'Perbandingan Cashflow (Pemasukan vs Pengeluaran)'}
          </h3>
          <div className="h-[230px] w-full min-w-0 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#88888820" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717A' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={v => (showBalance ? `${(v / 1000).toFixed(0)}k` : '•••')}
                />
                <Tooltip
                  formatter={(value: number) => [showBalance ? formatCurrency(value) : '••••••', '']}
                  contentStyle={{
                    backgroundColor: '#18181B',
                    borderRadius: '0.75rem',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar dataKey="income" fill="#10b981" radius={[4, 4, 0, 0]} name="Pemasukan" />
                <Bar dataKey="expense" fill="#f43f5e" radius={[4, 4, 0, 0]} name="Pengeluaran" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Expense by category chart */}
      {expenseByCategory.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 space-y-4 transition-colors">
          <h3 className="font-semibold text-sm text-zinc-900 dark:text-white">
            Pengeluaran per Pos Belanja {viewMode === 'cycle' && activeCycle ? `(${activeCycle.label})` : ''}
          </h3>
          <div className="h-[210px] w-full min-w-0 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={expenseByCategory} layout="vertical" margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#88888820" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={v => (showBalance ? `${(v / 1000).toFixed(0)}k` : '•••')}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#71717A' }}
                  width={80}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: number) => [showBalance ? formatCurrency(value) : '••••••', 'Total']}
                  contentStyle={{
                    backgroundColor: '#18181B',
                    borderRadius: '0.75rem',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" fill="#3B82F6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Category Trends across Cycles */}
      {categoryTrends.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)] border border-zinc-200/80 dark:border-zinc-800 space-y-3.5 transition-colors">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-white leading-none">
                Tren Fluktuasi Pos Belanja Antar Siklus
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {viewMode === 'cycle' && activeCycle && prevCycle
                  ? `Perbandingan siklus (${activeCycle.label}) vs siklus sebelumnya (${prevCycle.label})`
                  : 'Perbandingan belanja 30 hari terakhir vs 30 hari sebelumnya'}
              </p>
            </div>
            <span className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
              Evaluasi Pos
            </span>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {categoryTrends
              .slice((trendPage - 1) * trendPageSize, trendPage * trendPageSize)
              .map(cat => {
              const isUp = cat.diff > 0;
              const isDown = cat.diff < 0;

              return (
                <div key={cat.name} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {cat.name}
                    </p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      Siklus dipilih: {formatMasked(cat.current)} vs Sebelumnya: {formatMasked(cat.previous)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0 text-right">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 font-bold text-[11px] px-2 py-0.5 rounded-md tabular-nums',
                        isUp
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                          : isDown
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                      )}
                    >
                      {isUp && <TrendingUp className="w-3 h-3" />}
                      {isDown && <TrendingDown className="w-3 h-3" />}
                      {!isUp && !isDown && <Minus className="w-3 h-3" />}
                      <span>
                        {cat.diff > 0 ? '+' : ''}
                        {cat.pct}%
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <PaginationBar
            currentPage={trendPage}
            totalItems={categoryTrends.length}
            pageSize={trendPageSize}
            onPageChange={setTrendPage}
            onPageSizeChange={setTrendPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="kategori"
            className="rounded-xl border border-zinc-100 dark:border-zinc-800"
          />
        </div>
      )}
    </div>
  );
}
