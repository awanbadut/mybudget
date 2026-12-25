'use client';

import { useState, useMemo, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatCurrency, formatRupiahInput } from '@/lib/currency';
import { formatDateShort, getJakartaTodayString } from '@/lib/dates';
import { AccountWithBalance } from '@/actions/accounts';
import {
  updateAccountInterestConfig,
  recordSavingsInterest,
  recordManualBankAdminFee,
} from '@/actions/savings';
import { deleteTransaction } from '@/actions/transactions';
import { InterestProjectionChart, ProjectionPoint } from '@/components/InterestProjectionChart';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import {
  Percent,
  Landmark,
  TrendingUp,
  History,
  Settings2,
  Plus,
  Building2,
  PiggyBank,
  Smartphone,
  CalendarClock,
  Sparkles,
  AlertTriangle,
  Trash2,
  CheckCircle2,
  Receipt,
  Calculator,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BankEventItem {
  id: string;
  kind: 'interest' | 'admin_fee';
  name: string;
  amount: number;
  transactionDate: string;
  note: string | null;
  accountId: string | null;
  accountName: string;
}

interface InterestHubClientProps {
  accounts: AccountWithBalance[];
  bankEvents: BankEventItem[];
  heldByAccount?: Record<string, number>;
  goalsCount: number;
  primaryGoalId: string | null;
  initialBankId?: string | null;
  initialTab?: 'banks' | 'projection' | 'history';
}

const MONTH_LABELS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const BANK_PRESETS = [
  { label: 'Krom 6.25%', rate: '6.25', tax: '20', freq: 'monthly' as const, day: '1', admin: '0' },
  { label: 'Superbank 6%', rate: '6', tax: '20', freq: 'monthly' as const, day: '1', admin: '0' },
  { label: 'Deposito 5%', rate: '5', tax: '20', freq: 'monthly' as const, day: '0', admin: '0' },
  { label: 'Jago 3.75%', rate: '3.75', tax: '20', freq: 'monthly' as const, day: '0', admin: '0' },
  { label: 'SeaBank 3.5%', rate: '3.5', tax: '20', freq: 'daily' as const, day: '1', admin: '0' },
  { label: 'Bank Konv. 0%', rate: '0', tax: '20', freq: 'monthly' as const, day: '0', admin: '15000' },
];

function calcBankMonthlyStats(acc: AccountWithBalance, heldAmount = 0) {
  const principal = Math.max(0, acc.balance);
  const ownPrincipal = Math.max(0, acc.balance - heldAmount);
  const rate = Math.min(100, Math.max(0, acc.interestRate || 0));
  const tax = Math.min(100, Math.max(0, acc.taxRate ?? 20));
  const adminFee = Math.max(0, acc.monthlyAdminFee || 0);

  const grossMonthly = Math.round(principal * (rate / 100) * (30 / 365));
  const taxMonthly = Math.round(grossMonthly * (tax / 100));
  const netInterestMonthly = Math.max(0, grossMonthly - taxMonthly);
  const netDaily = Math.round((principal * (rate / 100) * (1 - tax / 100)) / 365);
  const netAfterAdminMonthly = netInterestMonthly - adminFee;
  const netAfterAdminYearly = Math.round(
    principal * (rate / 100) * (1 - tax / 100) - adminFee * 12
  );

  // Minimum balance required for net monthly interest to cover monthly admin fee
  const netMonthlyFactor = (rate / 100) * (1 - tax / 100) * (30 / 365);
  const breakEvenBalance =
    adminFee > 0 && netMonthlyFactor > 0 ? Math.ceil(adminFee / netMonthlyFactor) : null;

  return {
    principal,
    ownPrincipal,
    heldAmount,
    rate,
    tax,
    adminFee,
    grossMonthly,
    taxMonthly,
    netInterestMonthly,
    netDaily,
    netAfterAdminMonthly,
    netAfterAdminYearly,
    breakEvenBalance,
  };
}

function getNextScheduleLabel(freq: string, day: number, todayStr: string): string {
  if (freq === 'daily') return 'Cair setiap hari';
  const [y, m, d] = todayStr.split('-').map(Number);
  const daysInCurr = new Date(y, m, 0).getDate();
  const targetThis = day === 0 ? daysInCurr : Math.min(day, daysInCurr);
  let targetY = y;
  let targetM = m;
  let targetD = targetThis;
  if (d > targetThis) {
    targetM += 1;
    if (targetM > 12) {
      targetM = 1;
      targetY += 1;
    }
    const daysInNext = new Date(targetY, targetM, 0).getDate();
    targetD = day === 0 ? daysInNext : Math.min(day, daysInNext);
  }
  const diffDays = Math.max(
    0,
    Math.round(
      (new Date(targetY, targetM - 1, targetD).getTime() - new Date(y, m - 1, d).getTime()) /
        (1000 * 60 * 60 * 24)
    )
  );
  const dateLabel = `${targetD} ${MONTH_LABELS_ID[targetM - 1]}`;
  return diffDays === 0 ? `Cair hari ini (${dateLabel})` : `Cair ${dateLabel} · ${diffDays}h lagi`;
}

export function InterestHubClient({
  accounts,
  bankEvents,
  heldByAccount = {},
  goalsCount,
  primaryGoalId,
  initialBankId = null,
  initialTab = 'banks',
}: InterestHubClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [isPending, startTransition] = useTransition();

  const todayStr = getJakartaTodayString();
  const currentYm = todayStr.slice(0, 7);
  const currentYear = todayStr.slice(0, 4);

  // Eligible bank/savings/ewallet accounts (exclude cash & custody)
  const bankAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.type === 'bank' || a.type === 'savings' || a.type === 'ewallet'
      ),
    [accounts]
  );

  const [activeTab, setActiveTab] = useState<'banks' | 'projection' | 'history'>(initialTab);
  const [highlightedBankId, setHighlightedBankId] = useState<string | null>(initialBankId);

  // Config Modal State
  const [configAccount, setConfigAccount] = useState<AccountWithBalance | null>(null);
  const [rateInput, setRateInput] = useState('0');
  const [taxInput, setTaxInput] = useState('20');
  const [payoutFreq, setPayoutFreq] = useState<'monthly' | 'daily'>('monthly');
  const [payoutDay, setPayoutDay] = useState('1');
  const [adminFeeInput, setAdminFeeInput] = useState('0');
  const [adminFeeDay, setAdminFeeDay] = useState('0');

  // Record Interest Modal State
  const [recordAcc, setRecordAcc] = useState<AccountWithBalance | null>(null);
  const [recordAmount, setRecordAmount] = useState('');
  const [recordDate, setRecordDate] = useState(todayStr);
  const [recordNote, setRecordNote] = useState('');

  // Projection Tab State
  const [projScope, setProjScope] = useState<string>(initialBankId || 'all');
  const [projMonths, setProjMonths] = useState<number>(12);
  const [projMonthlyDeposit, setProjMonthlyDeposit] = useState<number>(0);
  const [projCompounding, setProjCompounding] = useState<boolean>(true);
  const [projIncludeAdmin, setProjIncludeAdmin] = useState<boolean>(true);

  // History Tab Filter & Confirm Dialogs
  const [historyFilterBank, setHistoryFilterBank] = useState<string>('all');
  const [pendingDeleteEventId, setPendingDeleteEventId] = useState<string | null>(null);
  const [pendingAdminFeeAcc, setPendingAdminFeeAcc] = useState<AccountWithBalance | null>(null);

  // Portfolio-level aggregated stats across all bank accounts
  const portfolio = useMemo(() => {
    let totalPrincipal = 0;
    let totalGrossMonthly = 0;
    let totalTaxMonthly = 0;
    let totalNetInterestMonthly = 0;
    let totalAdminMonthly = 0;
    let totalNetYearly = 0;

    const perBank = bankAccounts.map((acc) => {
      const held = heldByAccount[acc.id] || 0;
      const stats = calcBankMonthlyStats(acc, held);
      totalPrincipal += stats.principal;
      totalGrossMonthly += stats.grossMonthly;
      totalTaxMonthly += stats.taxMonthly;
      totalNetInterestMonthly += stats.netInterestMonthly;
      totalAdminMonthly += stats.adminFee;
      totalNetYearly += stats.netAfterAdminYearly;
      return { acc, stats };
    });

    const totalNetMonthly = totalNetInterestMonthly - totalAdminMonthly;
    const effectiveNetYieldPct =
      totalPrincipal > 0 ? (totalNetYearly / totalPrincipal) * 100 : 0;

    // Best yielding bank for What-If optimizer (only move own funds, never held custody funds)
    const bestBank = [...perBank]
      .filter((b) => b.stats.rate > 0)
      .sort((a, b) => {
        const effA = a.stats.rate * (1 - a.stats.tax / 100);
        const effB = b.stats.rate * (1 - b.stats.tax / 100);
        return effB - effA;
      })[0];

    let optimizerExtraMonthly = 0;
    let optimizerSourceNames: string[] = [];
    if (bestBank) {
      const bestEffMonthlyRate =
        (bestBank.stats.rate / 100) * (1 - bestBank.stats.tax / 100) * (30 / 365);
      for (const b of perBank) {
        if (b.acc.id === bestBank.acc.id || b.stats.ownPrincipal <= 0) continue;
        const currEffMonthlyRate =
          (b.stats.rate / 100) * (1 - b.stats.tax / 100) * (30 / 365);
        if (bestEffMonthlyRate > currEffMonthlyRate) {
          const gain = Math.round(b.stats.ownPrincipal * (bestEffMonthlyRate - currEffMonthlyRate));
          if (gain > 1000) {
            optimizerExtraMonthly += gain;
            optimizerSourceNames.push(b.acc.name);
          }
        }
      }
    }

    return {
      perBank,
      totalPrincipal,
      totalGrossMonthly,
      totalTaxMonthly,
      totalNetInterestMonthly,
      totalAdminMonthly,
      totalNetMonthly,
      totalNetYearly,
      effectiveNetYieldPct,
      bestBank,
      optimizerExtraMonthly,
      optimizerSourceNames,
    };
  }, [bankAccounts, heldByAccount]);

  // Projection simulation series (uses ownPrincipal so held custody funds are excluded from long-term wealth projection)
  const projectionData = useMemo(() => {
    const selectedEntries =
      projScope === 'all'
        ? portfolio.perBank
        : portfolio.perBank.filter((b) => b.acc.id === projScope);

    const [startY, startM] = todayStr.split('-').map(Number);

    // Track per-bank state so multi-bank portfolio projection uses each bank's exact rate/tax/admin
    const states = selectedEntries.map((entry) => ({
      balance: entry.stats.ownPrincipal,
      principal: entry.stats.ownPrincipal,
      rate: entry.stats.rate,
      tax: entry.stats.tax,
      admin: projIncludeAdmin ? entry.stats.adminFee : 0,
    }));

    // Assign extra monthly deposit to the highest-yielding bank in scope (or first bank)
    let depositTargetIdx = 0;
    let bestRate = -1;
    states.forEach((s, idx) => {
      const eff = s.rate * (1 - s.tax / 100);
      if (eff > bestRate) {
        bestRate = eff;
        depositTargetIdx = idx;
      }
    });

    const initialTotal = states.reduce((s, x) => s + x.balance, 0);
    const points: ProjectionPoint[] = [
      {
        month: 0,
        label: 'Skrg',
        principal: initialTotal,
        totalBalance: initialTotal,
        cumulativeInterest: 0,
        cumulativeTax: 0,
        cumulativeAdmin: 0,
      },
    ];

    let cumInterest = 0;
    let cumTax = 0;
    let cumAdmin = 0;

    for (let m = 1; m <= projMonths; m++) {
      let stepPrincipal = 0;
      let stepBalance = 0;

      states.forEach((st, idx) => {
        const deposit = idx === depositTargetIdx ? projMonthlyDeposit : 0;
        const baseForInterest = projCompounding
          ? Math.max(0, st.balance)
          : Math.max(0, st.principal);

        const gross = Math.round(baseForInterest * (st.rate / 100) * (30 / 365));
        const tax = Math.round(gross * (st.tax / 100));
        const netInt = Math.max(0, gross - tax);
        const admin = st.admin;

        st.principal += deposit;
        st.balance = Math.max(0, st.balance + deposit + netInt - admin);

        cumInterest += netInt;
        cumTax += tax;
        cumAdmin += admin;

        stepPrincipal += st.principal;
        stepBalance += st.balance;
      });

      const totalMonthsOffset = startM - 1 + m;
      const lblY = startY + Math.floor(totalMonthsOffset / 12);
      const lblM = MONTH_LABELS_ID[totalMonthsOffset % 12];
      const label = projMonths > 12 ? `${lblM} '${String(lblY).slice(-2)}` : lblM;

      points.push({
        month: m,
        label,
        principal: stepPrincipal,
        totalBalance: stepBalance,
        cumulativeInterest: cumInterest,
        cumulativeTax: cumTax,
        cumulativeAdmin: cumAdmin,
      });
    }

    return points;
  }, [portfolio.perBank, projScope, projMonths, projMonthlyDeposit, projCompounding, projIncludeAdmin, todayStr]);

  const finalProj = projectionData[projectionData.length - 1] || {
    principal: 0,
    totalBalance: 0,
    cumulativeInterest: 0,
    cumulativeTax: 0,
    cumulativeAdmin: 0,
  };

  // Milestones table rows
  const milestoneRows = useMemo(() => {
    const candidates = [1, 3, 6, 12, 24, 36, 60].filter((m) => m <= projMonths);
    if (!candidates.includes(projMonths)) candidates.push(projMonths);
    return candidates
      .map((m) => projectionData.find((p) => p.month === m))
      .filter((p): p is ProjectionPoint => Boolean(p));
  }, [projectionData, projMonths]);

  // Historical stats
  const historyStats = useMemo(() => {
    const filtered =
      historyFilterBank === 'all'
        ? bankEvents
        : bankEvents.filter((e) => e.accountId === historyFilterBank);

    let totalInterestAll = 0;
    let totalAdminAll = 0;
    let totalInterestYear = 0;
    let totalAdminYear = 0;

    for (const ev of filtered) {
      const isThisYear = ev.transactionDate.startsWith(currentYear);
      if (ev.kind === 'interest') {
        totalInterestAll += ev.amount;
        if (isThisYear) totalInterestYear += ev.amount;
      } else {
        totalAdminAll += ev.amount;
        if (isThisYear) totalAdminYear += ev.amount;
      }
    }

    return {
      filtered,
      totalInterestAll,
      totalAdminAll,
      netAll: totalInterestAll - totalAdminAll,
      totalInterestYear,
      totalAdminYear,
      netYear: totalInterestYear - totalAdminYear,
    };
  }, [bankEvents, historyFilterBank, currentYear]);

  function openConfigModal(acc: AccountWithBalance) {
    setConfigAccount(acc);
    setRateInput(String(acc.interestRate ?? 0));
    setTaxInput(String(acc.taxRate ?? 20));
    setPayoutFreq((acc.interestPayoutFrequency as 'monthly' | 'daily') || 'monthly');
    setPayoutDay(String(acc.interestPayoutDay ?? 1));
    setAdminFeeInput(String(acc.monthlyAdminFee ?? 0));
    setAdminFeeDay(String(acc.adminFeeDay ?? 0));
  }

  function handleSaveConfig() {
    if (!configAccount) return;
    const rate = Math.min(100, Math.max(0, parseFloat(rateInput.replace(',', '.')) || 0));
    const tax = Math.min(100, Math.max(0, parseFloat(taxInput.replace(',', '.')) || 0));
    const pDay = Math.min(31, Math.max(0, parseInt(payoutDay, 10) || 0));
    const aFee = Math.max(0, parseInt(adminFeeInput.replace(/[^0-9]/g, ''), 10) || 0);
    const aDay = Math.min(31, Math.max(0, parseInt(adminFeeDay, 10) || 0));

    startTransition(async () => {
      const res = await updateAccountInterestConfig({
        accountId: configAccount.id,
        interestRate: rate,
        taxRate: tax,
        interestPayoutFrequency: payoutFreq,
        interestPayoutDay: pDay,
        monthlyAdminFee: aFee,
        adminFeeDay: aDay,
      });
      if (res.success) {
        toast({
          title: `Tarif ${configAccount.name} disimpan ✓`,
          description: `Bunga ${rate}% p.a. (pajak ${tax}%) · Admin ${formatCurrency(aFee)}/bln`,
        });
        setConfigAccount(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal menyimpan tarif bank', variant: 'destructive' });
      }
    });
  }

  function openRecordInterestModal(acc: AccountWithBalance) {
    const stats = calcBankMonthlyStats(acc);
    const isDaily = acc.interestPayoutFrequency === 'daily';
    const suggested = isDaily ? stats.netDaily : stats.netInterestMonthly;
    setRecordAcc(acc);
    setRecordAmount(suggested > 0 ? String(suggested) : '');
    setRecordDate(todayStr);
    setRecordNote(
      stats.rate > 0
        ? isDaily
          ? `Bunga harian ${stats.rate}% p.a. (net pajak ${stats.tax}%)`
          : `Bunga ${stats.rate}% p.a. (net setelah pajak ${stats.tax}%)`
        : `Bunga bulanan ${acc.name}`
    );
  }

  function handleRecordInterest() {
    if (!recordAcc) return;
    const amount = parseInt(recordAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      toast({ title: 'Masukkan nominal bunga yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await recordSavingsInterest({
        amount,
        transactionDate: recordDate || todayStr,
        note: recordNote.trim() || null,
        accountId: recordAcc.id,
        goalId: recordAcc.type === 'savings' && goalsCount === 1 ? primaryGoalId : null,
      });
      if (res.success) {
        toast({
          title: `Bunga ${recordAcc.name} dicatat ✓`,
          description: `+${formatCurrency(amount)} masuk ke saldo ${recordAcc.name}.`,
        });
        setRecordAcc(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal mencatat bunga', variant: 'destructive' });
      }
    });
  }

  function confirmManualAdminFee() {
    if (!pendingAdminFeeAcc) return;
    const acc = pendingAdminFeeAcc;
    startTransition(async () => {
      const res = await recordManualBankAdminFee(acc.id);
      if (res.success) {
        toast({
          title: `Biaya admin ${acc.name} dicatat ✓`,
          description: `-${formatCurrency(acc.monthlyAdminFee)} dipotong dari ${acc.name}.`,
        });
        setPendingAdminFeeAcc(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal mencatat biaya admin', variant: 'destructive' });
      }
    });
  }

  function confirmDeleteEvent() {
    if (!pendingDeleteEventId) return;
    const txId = pendingDeleteEventId;
    startTransition(async () => {
      const res = await deleteTransaction(txId);
      if (res.success) {
        toast({ title: 'Catatan dihapus & saldo disesuaikan ✓' });
        setPendingDeleteEventId(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal menghapus transaksi', variant: 'destructive' });
      }
    });
  }

  const heroPositive = portfolio.totalNetMonthly >= 0;

  return (
    <div className="space-y-5 font-sans w-full max-w-full min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-extrabold text-xl sm:text-2xl text-zinc-900 dark:text-white tracking-tight leading-tight">
            Bunga &amp; Biaya Bank
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Kelola suku bunga, pajak, jadwal pencairan, biaya admin otomatis &amp; proyeksi seluruh rekening
          </p>
        </div>
      </div>

      {/* ═══════════ Signature Obsidian Portfolio Yield Hero Card ═══════════ */}
      <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.12)] dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.55)]">
        <div className="hero-obsidian px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-zinc-300">
              Estimasi Net Yield / Bulan (Semua Rekening)
            </span>
            <div className="flex items-center gap-1.5">
              {portfolio.totalPrincipal > 0 && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10 text-zinc-200 tabular-nums">
                  Eff. {portfolio.effectiveNetYieldPct >= 0 ? '+' : ''}
                  {portfolio.effectiveNetYieldPct.toFixed(2)}% p.a.
                </span>
              )}
              <span
                className={cn(
                  'inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border',
                  portfolio.totalNetMonthly > 0
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                    : portfolio.totalNetMonthly < 0
                    ? 'bg-rose-500/15 text-rose-300 border-rose-400/25'
                    : 'bg-white/10 text-zinc-300 border-white/15'
                )}
              >
                {portfolio.totalNetMonthly > 0
                  ? 'Surplus Bunga'
                  : portfolio.totalNetMonthly < 0
                  ? 'Tergerus Admin'
                  : 'Netral'}
              </span>
            </div>
          </div>

          <p className="font-extrabold text-[clamp(1.85rem,6.2vw,2.85rem)] text-white tracking-[-0.03em] tabular-nums leading-none">
            {showBalance ? (
              <>
                <span className={heroPositive ? 'text-emerald-400' : 'text-rose-400'}>
                  {portfolio.totalNetMonthly > 0 ? '+' : portfolio.totalNetMonthly < 0 ? '-' : ''}
                </span>
                {formatCurrency(Math.abs(portfolio.totalNetMonthly))}
                <span className="text-sm sm:text-base font-semibold text-zinc-400 ml-1">/bln</span>
              </>
            ) : (
              '••••••'
            )}
          </p>

          <p className="text-[11.5px] text-zinc-300/90 tabular-nums">
            Total saldo terpantau di {bankAccounts.length} rekening:{' '}
            <strong className="text-white">{formatMasked(portfolio.totalPrincipal)}</strong>
          </p>
        </div>

        {/* 4-Metric Breakdown Strip */}
        <div className="p-3.5 sm:px-6 sm:py-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 min-w-0">
            <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">
              Bunga Kotor / Bln
            </span>
            <span className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white tabular-nums block truncate mt-0.5">
              {showBalance ? `+${formatCurrency(portfolio.totalGrossMonthly)}` : '••••••'}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-rose-50/50 dark:bg-rose-950/25 border border-rose-100 dark:border-rose-900/40 min-w-0">
            <span className="text-[10.5px] text-rose-700 dark:text-rose-300 block truncate">
              Pajak Bunga / Bln
            </span>
            <span className="font-extrabold text-sm sm:text-base text-rose-600 dark:text-rose-400 tabular-nums block truncate mt-0.5">
              {showBalance ? `-${formatCurrency(portfolio.totalTaxMonthly)}` : '••••••'}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-100 dark:border-amber-900/40 min-w-0">
            <span className="text-[10.5px] text-amber-800 dark:text-amber-300 block truncate">
              Biaya Admin / Bln
            </span>
            <span className="font-extrabold text-sm sm:text-base text-amber-700 dark:text-amber-400 tabular-nums block truncate mt-0.5">
              {showBalance ? `-${formatCurrency(portfolio.totalAdminMonthly)}` : '••••••'}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/60 dark:border-emerald-800/50 min-w-0">
            <span className="text-[10.5px] text-emerald-700 dark:text-emerald-300 block truncate">
              Proyeksi Net 1 Thn
            </span>
            <span
              className={cn(
                'font-extrabold text-sm sm:text-base tabular-nums block truncate mt-0.5',
                portfolio.totalNetYearly >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {showBalance
                ? `${portfolio.totalNetYearly >= 0 ? '+' : '-'}${formatCurrency(Math.abs(portfolio.totalNetYearly))}`
                : '••••••'}
            </span>
          </div>
        </div>
      </div>

      {/* ═══════════ 3-Tab Navigation ═══════════ */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100/90 dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800">
        {[
          { id: 'banks' as const, label: 'Rekening & Tarif', shortLabel: 'Rekening', icon: Landmark },
          { id: 'projection' as const, label: 'Proyeksi & Simulasi', shortLabel: 'Proyeksi', icon: TrendingUp },
          { id: 'history' as const, label: 'Riwayat Bunga', shortLabel: 'Riwayat', icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-[13px] font-bold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] touch-manipulation min-w-0',
                active
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              )}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
              <span className="hidden sm:inline truncate">{tab.label}</span>
              <span className="sm:hidden truncate">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* TAB 1: REKENING & TARIF PER BANK                               */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {activeTab === 'banks' && (
        <div className="space-y-3.5">
          {bankAccounts.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center space-y-2">
              <p className="font-bold text-sm text-zinc-900 dark:text-white">
                Belum Ada Rekening Bank / E-Wallet
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Tambahkan rekening bank atau tabungan di halaman Beranda terlebih dahulu.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {portfolio.perBank.map(({ acc, stats }) => {
                const isSavings = acc.type === 'savings';
                const isEwallet = acc.type === 'ewallet';
                const Icon = isSavings ? PiggyBank : isEwallet ? Smartphone : Building2;
                const accent = isSavings ? '#10b981' : acc.color || '#2563eb';
                const nextPayout =
                  stats.rate > 0
                    ? getNextScheduleLabel(
                        acc.interestPayoutFrequency || 'monthly',
                        acc.interestPayoutDay ?? 1,
                        todayStr
                      )
                    : 'Tanpa bunga';
                const adminAlreadyCharged = bankEvents.some(
                  (ev) =>
                    ev.kind === 'admin_fee' &&
                    ev.accountId === acc.id &&
                    ev.transactionDate.startsWith(currentYm)
                );
                const isHighlighted = highlightedBankId === acc.id;

                return (
                  <div
                    key={acc.id}
                    onClick={() => isHighlighted && setHighlightedBankId(null)}
                    className={cn(
                      'bg-white dark:bg-zinc-900 rounded-3xl border p-4 sm:p-5 space-y-3.5 transition-all relative overflow-hidden',
                      isHighlighted
                        ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md'
                        : 'border-zinc-200/80 dark:border-zinc-800 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.04)]'
                    )}
                  >
                    <div
                      className="absolute inset-x-0 top-0 h-[3px]"
                      style={{ backgroundColor: accent }}
                    />

                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-3 pt-0.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                          style={{ backgroundColor: `${accent}18`, color: accent }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h2 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white truncate">
                              {acc.name}
                            </h2>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                              {isSavings ? 'Tabungan' : isEwallet ? 'E-Wallet' : 'Bank'}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-zinc-600 dark:text-zinc-300 tabular-nums mt-0.5">
                            Saldo: {formatMasked(acc.balance)}
                          </p>
                          {stats.heldAmount > 0 && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold tabular-nums">
                              Termasuk titipan {formatMasked(stats.heldAmount)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums',
                            stats.rate > 0
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                          )}
                        >
                          <Percent className="w-3 h-3" />
                          {stats.rate}% p.a.
                        </span>
                        <p className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-1">
                          Pajak {stats.tax}%
                        </p>
                      </div>
                    </div>

                    {/* Schedule & Admin Info Badges */}
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/70 dark:border-zinc-700/70 text-zinc-700 dark:text-zinc-300 font-semibold">
                        <CalendarClock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {nextPayout}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border font-semibold',
                          stats.adminFee > 0
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/60 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300'
                        )}
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        {stats.adminFee > 0
                          ? `Admin ${formatMasked(stats.adminFee)} · ${
                              (acc.adminFeeDay ?? 0) === 0 ? 'Akhir Bln' : `Tgl ${acc.adminFeeDay}`
                            }`
                          : 'Bebas Biaya Admin'}
                      </span>
                    </div>

                    {/* 4-Metric Mini Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
                        <span className="text-[9.5px] text-zinc-400 block">Kotor/Bln</span>
                        <span className="font-bold text-[11px] sm:text-xs text-zinc-900 dark:text-white tabular-nums truncate block mt-0.5">
                          {formatMasked(stats.grossMonthly)}
                        </span>
                      </div>
                      <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
                        <span className="text-[9.5px] text-zinc-400 block">Pajak</span>
                        <span className="font-bold text-[11px] sm:text-xs text-rose-600 dark:text-rose-400 tabular-nums truncate block mt-0.5">
                          {showBalance ? `-${formatCurrency(stats.taxMonthly)}` : '••••'}
                        </span>
                      </div>
                      <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
                        <span className="text-[9.5px] text-zinc-400 block">Net/Hari</span>
                        <span className="font-bold text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 tabular-nums truncate block mt-0.5">
                          {showBalance ? `+${formatCurrency(stats.netDaily)}` : '••••'}
                        </span>
                      </div>
                      <div
                        className={cn(
                          'p-2 rounded-xl border',
                          stats.netAfterAdminMonthly >= 0
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-800/50'
                            : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/50'
                        )}
                      >
                        <span className="text-[9.5px] text-zinc-500 dark:text-zinc-400 block">
                          Net/Bln
                        </span>
                        <span
                          className={cn(
                            'font-extrabold text-[11px] sm:text-xs tabular-nums truncate block mt-0.5',
                            stats.netAfterAdminMonthly >= 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {showBalance
                            ? `${stats.netAfterAdminMonthly >= 0 ? '+' : '-'}${formatCurrency(
                                Math.abs(stats.netAfterAdminMonthly)
                              )}`
                            : '••••'}
                        </span>
                      </div>
                    </div>

                    {/* Smart Break-Even / Admin Drag Insight */}
                    {stats.adminFee > 0 && (
                      <div className="px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/60 dark:border-amber-900/40 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                        <span>
                          {stats.breakEvenBalance ? (
                            stats.principal >= stats.breakEvenBalance ? (
                              <>
                                Saldo sudah menutup biaya admin (impas di{' '}
                                <strong className="tabular-nums">
                                  {formatMasked(stats.breakEvenBalance)}
                                </strong>
                                ).
                              </>
                            ) : (
                              <>
                                Butuh saldo min.{' '}
                                <strong className="tabular-nums">
                                  {formatMasked(stats.breakEvenBalance)}
                                </strong>{' '}
                                agar bunga bersih menutup biaya admin {formatMasked(stats.adminFee)}/bln.
                              </>
                            )
                          ) : (
                            <>
                              Tanpa bunga, biaya admin bank ini menggerus{' '}
                              <strong className="tabular-nums">
                                {showBalance ? `-${formatCurrency(stats.adminFee * 12)}/tahun` : '••••••/tahun'}
                              </strong>
                              .
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openConfigModal(acc)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-bold transition-colors touch-manipulation"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Atur Tarif &amp; Admin</span>
                      </button>

                      {stats.rate > 0 && (
                        <button
                          type="button"
                          onClick={() => openRecordInterestModal(acc)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95 touch-manipulation"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {acc.interestPayoutFrequency === 'daily'
                              ? 'Catat Harian'
                              : 'Catat Bunga'}
                          </span>
                        </button>
                      )}

                      {stats.adminFee > 0 && !adminAlreadyCharged && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setPendingAdminFeeAcc(acc)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 text-[11px] font-bold transition-colors touch-manipulation"
                          title="Potong biaya admin bulan ini sekarang"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Potong Admin</span>
                        </button>
                      )}
                      {stats.adminFee > 0 && adminAlreadyCharged && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-400">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          Admin bln ini lunas
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* TAB 2: PROYEKSI & SIMULASI COMPOUNDING                         */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {activeTab === 'projection' && (
        <div className="space-y-4">
          {/* Controls Panel */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm sm:text-base text-zinc-900 dark:text-white flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Simulasi Pertumbuhan &amp; Compounding</span>
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Proyeksikan hasil bunga bersih setelah pajak dan biaya admin selama 6 bulan – 5 tahun
                </p>
              </div>

              {/* Horizon Selector */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex-shrink-0">
                {[
                  { label: '6 Bln', val: 6 },
                  { label: '1 Thn', val: 12 },
                  { label: '3 Thn', val: 36 },
                  { label: '5 Thn', val: 60 },
                ].map((h) => (
                  <button
                    key={h.val}
                    type="button"
                    onClick={() => setProjMonths(h.val)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all',
                      projMonths === h.val
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    )}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scope Picker */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setProjScope('all')}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all',
                  projScope === 'all'
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                )}
              >
                Semua Bank ({bankAccounts.length})
              </button>
              {bankAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setProjScope(acc.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all',
                    projScope === acc.id
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  )}
                >
                  {acc.name} ({acc.interestRate || 0}%)
                </button>
              ))}
            </div>

            {/* Monthly Extra Deposit Slider + Options */}
            <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-700/70 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Tambahan Setoran Rutin / Bulan:
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[0, 500000, 1000000, 2000000, 5000000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setProjMonthlyDeposit(v)}
                      className={cn(
                        'px-2 py-0.5 rounded-lg text-[10.5px] font-bold border transition-colors',
                        projMonthlyDeposit === v
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                      )}
                    >
                      {v === 0 ? 'Rp 0' : `+${v >= 1000000 ? `${v / 1000000}jt` : `${v / 1000}rb`}`}
                    </button>
                  ))}
                  <strong className="text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-white tabular-nums ml-1">
                    {formatCurrency(projMonthlyDeposit)}/bln
                  </strong>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={10000000}
                step={100000}
                value={projMonthlyDeposit}
                onChange={(e) => setProjMonthlyDeposit(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />

              <div className="flex items-center gap-4 flex-wrap text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-zinc-700 dark:text-zinc-300 font-medium">
                  <input
                    type="checkbox"
                    checked={projCompounding}
                    onChange={(e) => setProjCompounding(e.target.checked)}
                    className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Bunga Majemuk (Compounding bulanan)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-zinc-700 dark:text-zinc-300 font-medium">
                  <input
                    type="checkbox"
                    checked={projIncludeAdmin}
                    onChange={(e) => setProjIncludeAdmin(e.target.checked)}
                    className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Sertakan potongan biaya admin</span>
                </label>
              </div>
            </div>

            {/* Projection Outcome Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-2xl bg-zinc-900 dark:bg-zinc-950 text-white space-y-0.5">
                <span className="text-[10px] text-zinc-400">Estimasi Saldo Akhir ({projMonths} bln)</span>
                <p className="font-extrabold text-sm sm:text-base tabular-nums">
                  {formatMasked(finalProj.totalBalance)}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 space-y-0.5">
                <span className="text-[10px] text-indigo-700 dark:text-indigo-300">Total Modal + Setoran</span>
                <p className="font-extrabold text-sm sm:text-base text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {formatMasked(finalProj.principal)}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 space-y-0.5">
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300">Total Bunga Bersih</span>
                <p className="font-extrabold text-sm sm:text-base text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {showBalance ? `+${formatCurrency(finalProj.cumulativeInterest)}` : '••••••'}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200/60 dark:border-rose-900/40 space-y-0.5">
                <span className="text-[10px] text-rose-700 dark:text-rose-300">Total Pajak + Admin</span>
                <p className="font-extrabold text-sm sm:text-base text-rose-600 dark:text-rose-400 tabular-nums">
                  {showBalance
                    ? `-${formatCurrency(finalProj.cumulativeTax + finalProj.cumulativeAdmin)}`
                    : '••••••'}
                </p>
              </div>
            </div>

            {/* Area Chart */}
            <div className="pt-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">
                <span className="font-semibold">Kurva Pertumbuhan Saldo</span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Total Saldo
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                    Modal + Setoran
                  </span>
                </div>
              </div>
              <InterestProjectionChart data={projectionData} />
            </div>
          </div>

          {/* What-If Bank Yield Optimizer */}
          {portfolio.bestBank && portfolio.optimizerExtraMonthly > 0 && (
            <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-emerald-50 to-teal-50/60 dark:from-emerald-950/40 dark:to-teal-950/20 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-xs sm:text-sm text-emerald-950 dark:text-emerald-200">
                    Potensi Optimasi Bunga (What-If Pindah Dana)
                  </p>
                  <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                    Jika dana mengendap di{' '}
                    <strong>{portfolio.optimizerSourceNames.slice(0, 3).join(', ')}</strong>{' '}
                    dipindahkan ke <strong>{portfolio.bestBank.acc.name}</strong> (
                    {portfolio.bestBank.stats.rate}% p.a.), kamu berpotensi mendapat tambahan bunga bersih{' '}
                    <strong className="tabular-nums">
                      +{formatMasked(portfolio.optimizerExtraMonthly)}/bln
                    </strong>{' '}
                    (sekitar{' '}
                    <strong className="tabular-nums">
                      +{formatMasked(portfolio.optimizerExtraMonthly * 12)}/tahun
                    </strong>
                    ).
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Milestone Breakdown Table */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
            <div className="px-4 py-3.5 sm:px-5 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="font-bold text-xs sm:text-sm text-zinc-900 dark:text-white">
                Tabel Milestone Proyeksi
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-zinc-50 dark:bg-zinc-800/60 text-[10.5px] text-zinc-500 dark:text-zinc-400 uppercase">
                    <th className="py-2.5 px-4 font-bold">Periode</th>
                    <th className="py-2.5 px-4 font-bold text-right">Modal + Setoran</th>
                    <th className="py-2.5 px-4 font-bold text-right">Bunga Bersih</th>
                    <th className="py-2.5 px-4 font-bold text-right">Pajak + Admin</th>
                    <th className="py-2.5 px-4 font-bold text-right">Saldo Akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 tabular-nums">
                  {milestoneRows.map((row) => (
                    <tr
                      key={row.month}
                      className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-bold text-zinc-900 dark:text-white whitespace-nowrap">
                        Bulan ke-{row.month} <span className="text-zinc-400 font-normal">({row.label})</span>
                      </td>
                      <td className="py-2.5 px-4 text-right text-zinc-700 dark:text-zinc-300 font-medium">
                        {formatMasked(row.principal)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-emerald-600 dark:text-emerald-400 font-bold">
                        {showBalance ? `+${formatCurrency(row.cumulativeInterest)}` : '••••••'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-rose-600 dark:text-rose-400 font-semibold">
                        {showBalance
                          ? `-${formatCurrency(row.cumulativeTax + row.cumulativeAdmin)}`
                          : '••••••'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-extrabold text-zinc-900 dark:text-white">
                        {formatMasked(row.totalBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* TAB 3: RIWAYAT REALISASI BUNGA & BIAYA ADMIN                   */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {/* Realization Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Bunga Terealisasi ({currentYear})
              </span>
              <p className="font-extrabold text-lg text-emerald-600 dark:text-emerald-400 tabular-nums">
                {showBalance ? `+${formatCurrency(historyStats.totalInterestYear)}` : '••••••'}
              </p>
              <span className="text-[10.5px] text-zinc-400 block tabular-nums">
                Sepanjang waktu: {formatMasked(historyStats.totalInterestAll)}
              </span>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Biaya Admin Terpotong ({currentYear})
              </span>
              <p className="font-extrabold text-lg text-rose-600 dark:text-rose-400 tabular-nums">
                {showBalance ? `-${formatCurrency(historyStats.totalAdminYear)}` : '••••••'}
              </p>
              <span className="text-[10.5px] text-zinc-400 block tabular-nums">
                Sepanjang waktu: {formatMasked(historyStats.totalAdminAll)}
              </span>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Net Realisasi ({currentYear})
              </span>
              <p
                className={cn(
                  'font-extrabold text-lg tabular-nums',
                  historyStats.netYear >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {showBalance
                  ? `${historyStats.netYear >= 0 ? '+' : '-'}${formatCurrency(
                      Math.abs(historyStats.netYear)
                    )}`
                  : '••••••'}
              </p>
              <span className="text-[10.5px] text-zinc-400 block tabular-nums">
                Total tercatat: {historyStats.filtered.length} transaksi
              </span>
            </div>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setHistoryFilterBank('all')}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all',
                historyFilterBank === 'all'
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                  : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
              )}
            >
              Semua Rekening
            </button>
            {bankAccounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => setHistoryFilterBank(acc.id)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all',
                  historyFilterBank === acc.id
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                )}
              >
                {acc.name}
              </button>
            ))}
          </div>

          {/* History List */}
          {historyStats.filtered.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-400 flex items-center justify-center mx-auto">
                <History className="w-5 h-5" />
              </div>
              <p className="font-semibold text-sm text-zinc-900 dark:text-white">
                Belum Ada Riwayat Bunga atau Biaya Admin
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                Catat bunga bank dari tab Rekening &amp; Tarif, atau aktifkan biaya admin bulanan agar tercatat otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
              {historyStats.filtered.map((ev) => {
                const isInt = ev.kind === 'interest';
                return (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0',
                          isInt
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {isInt ? <Percent className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs sm:text-sm text-zinc-900 dark:text-white truncate">
                          {ev.name}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500 flex-wrap">
                          <span className="font-medium text-zinc-600 dark:text-zinc-300">
                            {ev.accountName}
                          </span>
                          <span>·</span>
                          <span>{formatDateShort(ev.transactionDate)}</span>
                          {ev.note && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-[180px]">{ev.note}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span
                        className={cn(
                          'font-bold text-xs sm:text-sm tabular-nums',
                          isInt
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {showBalance
                          ? `${isInt ? '+' : '-'}${formatCurrency(ev.amount)}`
                          : '••••••'}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setPendingDeleteEventId(ev.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        title="Hapus transaksi ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════ MODAL: ATUR TARIF BUNGA, JADWAL & ADMIN BANK ═══════════ */}
      <Dialog open={Boolean(configAccount)} onOpenChange={(o) => !o && setConfigAccount(null)}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Atur Bunga &amp; Admin · {configAccount?.name}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 text-xs pt-1">
            {/* Quick Indonesian Bank Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                Preset Cepat Bank Indonesia:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {BANK_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setRateInput(p.rate);
                      setTaxInput(p.tax);
                      setPayoutFreq(p.freq);
                      setPayoutDay(p.day);
                      setAdminFeeInput(p.admin);
                    }}
                    className="px-2.5 py-1 rounded-xl bg-zinc-100 hover:bg-emerald-50 dark:bg-zinc-800 dark:hover:bg-emerald-950/50 text-zinc-700 dark:text-zinc-300 font-bold text-[10.5px] transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Suku Bunga (% / tahun)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="6.25"
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm text-zinc-900 dark:text-white tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Pajak Bunga (%)
                  </label>
                  <div className="flex gap-1">
                    {['20', '0'].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTaxInput(v)}
                        className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold"
                      >
                        {v}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="20"
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
            </div>

            {/* Payout Schedule */}
            <div className="space-y-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300 block">
                Jadwal Pencairan Bunga
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayoutFreq('monthly')}
                  className={cn(
                    'py-2 rounded-xl font-bold border transition-all',
                    payoutFreq === 'monthly'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  )}
                >
                  Tiap Bulan
                </button>
                <button
                  type="button"
                  onClick={() => setPayoutFreq('daily')}
                  className={cn(
                    'py-2 rounded-xl font-bold border transition-all',
                    payoutFreq === 'daily'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  )}
                >
                  Tiap Hari
                </button>
              </div>
              {payoutFreq === 'monthly' && (
                <div className="flex items-center gap-1.5 pt-1">
                  {[
                    { label: 'Tgl 1', val: '1' },
                    { label: 'Tgl 25', val: '25' },
                    { label: 'Akhir Bulan', val: '0' },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setPayoutDay(p.val)}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border',
                        payoutDay === p.val
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                          : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={31}
                    value={payoutDay}
                    onChange={(e) => setPayoutDay(e.target.value)}
                    className="w-16 px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-center tabular-nums"
                    title="Tanggal cair (0 = Akhir Bulan)"
                  />
                </div>
              )}
            </div>

            {/* Automatic Monthly Admin Fee */}
            <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Biaya Admin Otomatis (Rp / bln)
                </label>
                <div className="flex gap-1">
                  {[
                    { label: 'Rp 0', val: '0' },
                    { label: '10rb', val: '10000' },
                    { label: '12.5rb', val: '12500' },
                    { label: '15rb', val: '15000' },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setAdminFeeInput(p.val)}
                      className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatRupiahInput(adminFeeInput)}
                  onChange={(e) => setAdminFeeInput(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="0"
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm tabular-nums"
                />
                <select
                  value={adminFeeDay}
                  onChange={(e) => setAdminFeeDay(e.target.value)}
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-semibold text-xs text-zinc-900 dark:text-white"
                >
                  <option value="0">Potong Akhir Bulan</option>
                  <option value="1">Potong Tgl 1</option>
                  <option value="15">Potong Tgl 15</option>
                  <option value="25">Potong Tgl 25</option>
                  <option value="28">Potong Tgl 28</option>
                </select>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setConfigAccount(null)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleSaveConfig}
              className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══════════ MODAL: CATAT BUNGA MASUK ═══════════ */}
      <Dialog open={Boolean(recordAcc)} onOpenChange={(o) => !o && setRecordAcc(null)}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">
              Catat Bunga · {recordAcc?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-1">
            <p className="text-zinc-500 dark:text-zinc-400">
              Nominal bunga bersih akan langsung masuk menambah saldo <strong>{recordAcc?.name}</strong>.
            </p>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">
                Nominal Bunga Bersih (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={recordAmount ? Number(recordAmount).toLocaleString('id-ID') : ''}
                onChange={(e) => setRecordAmount(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-base tabular-nums text-zinc-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal</label>
              <input
                type="date"
                value={recordDate}
                onChange={(e) => setRecordDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Catatan</label>
              <input
                type="text"
                value={recordNote}
                onChange={(e) => setRecordNote(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setRecordAcc(null)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleRecordInterest}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Bunga'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingAdminFeeAcc)}
        onOpenChange={(o) => !o && setPendingAdminFeeAcc(null)}
        title={`Potong biaya admin ${pendingAdminFeeAcc?.name || ''}?`}
        description={
          pendingAdminFeeAcc
            ? `Saldo ${pendingAdminFeeAcc.name} akan dikurangi ${formatMasked(pendingAdminFeeAcc.monthlyAdminFee)} sebagai transaksi Biaya Admin Bank bulan ini.`
            : ''
        }
        confirmLabel="Potong Sekarang"
        pending={isPending}
        onConfirm={confirmManualAdminFee}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteEventId)}
        onOpenChange={(o) => !o && setPendingDeleteEventId(null)}
        title="Hapus riwayat bunga / biaya admin?"
        description="Transaksi akan dihapus dari buku kas dan saldo rekening akan disesuaikan otomatis."
        confirmLabel="Hapus Catatan"
        destructive
        pending={isPending}
        onConfirm={confirmDeleteEvent}
      />
    </div>
  );
}
