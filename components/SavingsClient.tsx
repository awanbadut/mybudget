'use client';

import { useState, useTransition, useMemo } from 'react';
import { formatCurrency } from '@/lib/currency';
import { formatDateShort, getJakartaTodayString } from '@/lib/dates';
import {
  createSavingsGoal,
  updateSavingsGoal,
  deleteSavingsGoal,
  addSavings,
  deleteSavingsTransaction,
  syncSavingsWithWallet,
  recordSavingsInterest,
  withdrawFromSavings,
  allocateSavingsToGoal,
  updateAccountInterestConfig,
} from '@/actions/savings';
import { AccountWithBalance } from '@/actions/accounts';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  Target,
  Plus,
  Pencil,
  Trash2,
  PiggyBank,
  ChevronDown,
  ChevronUp,
  Wallet,
  RefreshCw,
  CheckCircle2,
  X,
  Sparkles,
  CalendarClock,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  SlidersHorizontal,
  Flame,
  Percent,
  ArrowRightLeft,
  Calculator,
  Split,
} from 'lucide-react';
import { calculateProgress } from '@/lib/calculations';
import { PaginationBar } from '@/components/PaginationBar';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { cn } from '@/lib/utils';

interface SavingsTransaction {
  id: string;
  amount: number;
  transactionDate: string;
  note: string | null;
  accountId?: string | null;
  transactionId?: string | null;
}

interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string | null;
  transactions: SavingsTransaction[];
}

interface WalletSavingsTx {
  id: string;
  name: string;
  type: string;
  amount: number;
  transactionDate: string;
  note: string | null;
  accountId: string | null;
  toAccountId: string | null;
  account?: { id: string; name: string; type: string } | null;
  toAccount?: { id: string; name: string; type: string } | null;
}

interface UnifiedHistoryItem {
  key: string;
  kind: 'goal' | 'wallet' | 'initial';
  goalTxId?: string;
  title: string;
  subtitle?: string | null;
  date: string;
  amount: number;
  isIncoming: boolean;
  badge?: string;
}

const MONTH_LABELS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function CircularProgress({ percent, completed }: { percent: number; completed: boolean }) {
  const clamped = Math.min(100, Math.max(0, percent));
  const size = 52;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex-shrink-0 flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-zinc-100 dark:stroke-zinc-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn(
            'transition-all duration-700',
            completed ? 'stroke-emerald-500' : 'stroke-emerald-500 dark:stroke-emerald-400'
          )}
        />
      </svg>
      <span
        className={cn(
          'absolute text-[11px] font-extrabold tabular-nums',
          completed ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-white'
        )}
      >
        {clamped}%
      </span>
    </div>
  );
}

function getMilestoneBadge(progress: number) {
  if (progress >= 100) return { label: 'Target Tercapai!', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25' };
  if (progress >= 75) return { label: 'Hampir Sampai!', cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60' };
  if (progress >= 50) return { label: 'Setengah Jalan', cls: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60' };
  if (progress >= 25) return { label: 'Konsisten 25%+', cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60' };
  return { label: 'Langkah Awal', cls: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-700' };
}

export function SavingsClient({
  goals,
  accounts = [],
  walletHistory = [],
}: {
  goals: SavingsGoal[];
  accounts?: AccountWithBalance[];
  walletHistory?: WalletSavingsTx[];
}) {
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [isPending, startTransition] = useTransition();
  const savingsWallet = accounts.find(a => a.type === 'savings');
  const operationalAccounts = accounts.filter(a => a.type !== 'savings' && a.type !== 'custody');
  const interestEligibleAccounts = accounts.filter(
    a => a.type === 'savings' || a.type === 'bank' || a.type === 'ewallet'
  );
  const defaultAccount = operationalAccounts.find(a => a.isDefault) || operationalAccounts[0];

  const [showWalletConfig, setShowWalletConfig] = useState(false);
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editGoal, setEditGoal] = useState<SavingsGoal | null>(null);
  const [deleteGoalId, setDeleteGoalId] = useState<string | null>(null);
  const [deleteEntry, setDeleteEntry] = useState<{ txId: string; goalId: string } | null>(null);
  const [addSavingsGoalId, setAddSavingsGoalId] = useState<string | null>(null);
  const [expandedGoal, setExpandedGoal] = useState<string | null>(null);
  const [simGoalId, setSimGoalId] = useState<string | null>(null);
  const [simMonthly, setSimMonthly] = useState<number>(1500000);
  const [includeInterestInSim, setIncludeInterestInSim] = useState(true);
  const [txPage, setTxPage] = useState(1);
  const [txPageSize, setTxPageSize] = useState(10);

  // Per-Bank Interest & Tax Calculator State
  const initialInterestAcc = savingsWallet || interestEligibleAccounts[0];
  const [interestAccountId, setInterestAccountId] = useState<string>(initialInterestAcc?.id || '');
  const selectedInterestAccount =
    interestEligibleAccounts.find(a => a.id === interestAccountId) || initialInterestAcc;
  const [rateInput, setRateInput] = useState<string>(
    initialInterestAcc?.interestRate !== undefined ? String(initialInterestAcc.interestRate) : '0'
  );
  const [taxInput, setTaxInput] = useState<string>(
    initialInterestAcc?.taxRate !== undefined ? String(initialInterestAcc.taxRate) : '20'
  );
  const [payoutFreqInput, setPayoutFreqInput] = useState<'monthly' | 'daily'>(
    (initialInterestAcc?.interestPayoutFrequency as 'monthly' | 'daily') || 'monthly'
  );
  const [payoutDayInput, setPayoutDayInput] = useState<string>(
    initialInterestAcc?.interestPayoutDay !== undefined ? String(initialInterestAcc.interestPayoutDay) : '1'
  );
  const [adminFeeInput, setAdminFeeInput] = useState<string>(
    initialInterestAcc?.monthlyAdminFee !== undefined ? String(initialInterestAcc.monthlyAdminFee) : '0'
  );
  const [adminFeeDayInput, setAdminFeeDayInput] = useState<string>(
    initialInterestAcc?.adminFeeDay !== undefined ? String(initialInterestAcc.adminFeeDay) : '0'
  );

  // Quick Interest Modal
  const [showInterestModal, setShowInterestModal] = useState(false);
  const [interestAmount, setInterestAmount] = useState('');
  const [interestDate, setInterestDate] = useState(getJakartaTodayString());
  const [interestNote, setInterestNote] = useState('');

  // Quick Withdraw Modal
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawToAccId, setWithdrawToAccId] = useState(defaultAccount?.id || '');
  const [withdrawDate, setWithdrawDate] = useState(getJakartaTodayString());
  const [withdrawNote, setWithdrawNote] = useState('');

  // Multi-Target Allocation Modal
  const [showAllocateModal, setShowAllocateModal] = useState(false);
  const [allocateGoalId, setAllocateGoalId] = useState(goals[0]?.id || '');
  const [allocateAmount, setAllocateAmount] = useState('');

  // Goal form
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('');

  // Add savings form
  const [savingsAmount, setSavingsAmount] = useState('');
  const [savingsNote, setSavingsNote] = useState('');
  const [savingsDate, setSavingsDate] = useState(getJakartaTodayString());
  const [selectedAccountId, setSelectedAccountId] = useState(defaultAccount?.id || '');
  const [deductFromCash, setDeductFromCash] = useState(true);

  const totalGoalsSaved = goals.reduce((s, g) => s + (g.currentAmount || 0), 0);
  const totalTargetAll = goals.reduce((s, g) => s + (g.targetAmount || 0), 0);
  const totalSavedHero = savingsWallet ? Math.max(savingsWallet.balance, totalGoalsSaved) : totalGoalsSaved;
  const totalRemainingHero = Math.max(0, totalTargetAll - totalSavedHero);
  const overallProgress = totalTargetAll > 0 ? Math.min(100, Math.round((totalSavedHero / totalTargetAll) * 100)) : 0;
  const unallocatedBalance = savingsWallet && goals.length > 1
    ? Math.max(0, savingsWallet.balance - totalGoalsSaved)
    : 0;

  const todayStr = getJakartaTodayString();
  const currentMonthPrefix = todayStr.slice(0, 7);

  // Live Bank Interest & Tax Calculation
  const parsedRate = Math.min(100, Math.max(0, parseFloat(rateInput.replace(',', '.')) || 0));
  const parsedTax = Math.min(100, Math.max(0, parseFloat(taxInput.replace(',', '.')) || 0));
  const parsedPayoutDay = Math.min(31, Math.max(0, parseInt(payoutDayInput, 10) || 0));
  const parsedAdminFee = Math.max(0, parseInt(adminFeeInput.replace(/[^0-9]/g, ''), 10) || 0);
  const parsedAdminFeeDay = Math.min(31, Math.max(0, parseInt(adminFeeDayInput, 10) || 0));
  const interestPrincipal = selectedInterestAccount
    ? Math.max(0, selectedInterestAccount.balance)
    : Math.max(0, totalSavedHero);
  const grossMonthlyInterest = Math.round(interestPrincipal * (parsedRate / 100) * (30 / 365));
  const taxMonthlyAmount = Math.round(grossMonthlyInterest * (parsedTax / 100));
  const netMonthlyInterest = Math.max(0, grossMonthlyInterest - taxMonthlyAmount);
  const netDailyInterest = Math.round(
    (interestPrincipal * (parsedRate / 100) * (1 - parsedTax / 100)) / 365
  );
  const netYearlyInterest = Math.round(
    interestPrincipal * (parsedRate / 100) * (1 - parsedTax / 100)
  );
  const netMonthlyAfterAdmin = netMonthlyInterest - parsedAdminFee;

  const nextPayoutInfo = useMemo(() => {
    if (payoutFreqInput === 'daily') {
      return 'Cair setiap hari';
    }
    const [y, m, d] = todayStr.split('-').map(Number);
    const daysInCurr = new Date(y, m, 0).getDate();
    const targetThisMonth = parsedPayoutDay === 0 ? daysInCurr : Math.min(parsedPayoutDay, daysInCurr);
    let targetY = y;
    let targetM = m;
    let targetD = targetThisMonth;
    if (d > targetThisMonth) {
      targetM += 1;
      if (targetM > 12) {
        targetM = 1;
        targetY += 1;
      }
      const daysInNext = new Date(targetY, targetM, 0).getDate();
      targetD = parsedPayoutDay === 0 ? daysInNext : Math.min(parsedPayoutDay, daysInNext);
    }
    const diffDays = Math.max(
      0,
      Math.round(
        (new Date(targetY, targetM - 1, targetD).getTime() - new Date(y, m - 1, d).getTime()) /
          (1000 * 60 * 60 * 24)
      )
    );
    const label = `${targetD} ${MONTH_LABELS_ID[targetM - 1]}`;
    return diffDays === 0 ? `Cair hari ini (${label})` : `Cair ${label} (${diffDays}h lagi)`;
  }, [payoutFreqInput, parsedPayoutDay, todayStr]);

  function selectInterestBank(accId: string) {
    setInterestAccountId(accId);
    const acc = interestEligibleAccounts.find(a => a.id === accId);
    if (acc) {
      setRateInput(String(acc.interestRate ?? 0));
      setTaxInput(String(acc.taxRate ?? 20));
      setPayoutFreqInput((acc.interestPayoutFrequency as 'monthly' | 'daily') || 'monthly');
      setPayoutDayInput(String(acc.interestPayoutDay ?? 1));
      setAdminFeeInput(String(acc.monthlyAdminFee ?? 0));
      setAdminFeeDayInput(String(acc.adminFeeDay ?? 0));
    }
  }

  function handleSaveInterestConfig() {
    if (!selectedInterestAccount) return;
    startTransition(async () => {
      const res = await updateAccountInterestConfig({
        accountId: selectedInterestAccount.id,
        interestRate: parsedRate,
        taxRate: parsedTax,
        interestPayoutFrequency: payoutFreqInput,
        interestPayoutDay: parsedPayoutDay,
        monthlyAdminFee: parsedAdminFee,
        adminFeeDay: parsedAdminFeeDay,
      });
      if (res.success) {
        toast({
          title: `Tarif ${selectedInterestAccount.name} disimpan ✓`,
          description: `Bunga ${parsedRate}% (${payoutFreqInput === 'daily' ? 'Harian' : parsedPayoutDay === 0 ? 'Akhir Bln' : `Tgl ${parsedPayoutDay}`}) · Admin ${formatCurrency(parsedAdminFee)}/bln`,
        });
      } else {
        toast({ title: res.error || 'Gagal menyimpan tarif bank', variant: 'destructive' });
      }
    });
  }

  // Compute monthly savings streak & average monthly inflow
  const { monthSavingsIn, savingStreakMonths, avgMonthlySaving } = useMemo(() => {
    const byMonth = new Map<string, number>();

    if (savingsWallet) {
      for (const tx of walletHistory) {
        const isIncoming =
          (tx.type === 'transfer' && tx.toAccountId === savingsWallet.id) ||
          (tx.type === 'income' && tx.accountId === savingsWallet.id);
        if (!isIncoming) continue;
        const ym = tx.transactionDate.slice(0, 7);
        byMonth.set(ym, (byMonth.get(ym) || 0) + tx.amount);
      }
    } else {
      for (const g of goals) {
        for (const t of g.transactions) {
          const ym = t.transactionDate.slice(0, 7);
          byMonth.set(ym, (byMonth.get(ym) || 0) + t.amount);
        }
      }
    }

    const thisMonthVal = byMonth.get(currentMonthPrefix) || 0;

    // Count consecutive months with positive savings inflow ending at current month (or previous month if current month hasn't deposited yet)
    const [curY, curM] = currentMonthPrefix.split('-').map(Number);
    const getYm = (offsetBack: number) => {
      let m = curM - offsetBack;
      let y = curY;
      while (m <= 0) {
        m += 12;
        y -= 1;
      }
      return `${y}-${String(m).padStart(2, '0')}`;
    };

    let streak = 0;
    const startOffset = thisMonthVal > 0 ? 0 : 1;
    for (let i = startOffset; i < 24; i++) {
      const val = byMonth.get(getYm(i)) || 0;
      if (val > 0) streak++;
      else break;
    }

    const positiveMonths = Array.from(byMonth.values()).filter(v => v > 0);
    const avg = positiveMonths.length > 0
      ? Math.round(positiveMonths.reduce((s, v) => s + v, 0) / positiveMonths.length)
      : 0;

    return {
      monthSavingsIn: thisMonthVal,
      savingStreakMonths: streak,
      avgMonthlySaving: avg,
    };
  }, [savingsWallet, walletHistory, goals, currentMonthPrefix]);

  function resetGoalForm() {
    setGoalName('');
    setGoalTarget('');
    setGoalDeadline('');
    setEditGoal(null);
  }

  function openEditGoal(goal: SavingsGoal) {
    setEditGoal(goal);
    setGoalName(goal.name);
    setGoalTarget(String(goal.targetAmount));
    setGoalDeadline(goal.deadline || '');
  }

  function handleCreateGoal() {
    const targetAmount = parseInt(goalTarget.replace(/[^0-9]/g, ''), 10);
    if (!goalName.trim() || !targetAmount || targetAmount <= 0) {
      toast({ title: 'Nama target dan nominal target wajib diisi', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await createSavingsGoal({
        name: goalName.trim(),
        targetAmount,
        deadline: goalDeadline || null,
      });
      if (res.success) {
        toast({ title: 'Target tabungan berhasil dibuat ✓' });
        setShowAddGoal(false);
        resetGoalForm();
      } else {
        toast({ title: res.error || 'Gagal membuat target', variant: 'destructive' });
      }
    });
  }

  function handleUpdateGoal() {
    if (!editGoal) return;
    const targetAmount = parseInt(goalTarget.replace(/[^0-9]/g, ''), 10);
    if (!goalName.trim() || !targetAmount || targetAmount <= 0) {
      toast({ title: 'Nama target dan nominal target wajib diisi', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await updateSavingsGoal(editGoal.id, {
        name: goalName.trim(),
        targetAmount,
        deadline: goalDeadline || null,
      });
      if (res.success) {
        toast({ title: 'Target tabungan diperbarui ✓' });
        setEditGoal(null);
        resetGoalForm();
      } else {
        toast({ title: res.error || 'Gagal memperbarui target', variant: 'destructive' });
      }
    });
  }

  function handleDeleteGoal() {
    if (!deleteGoalId) return;
    startTransition(async () => {
      const res = await deleteSavingsGoal(deleteGoalId);
      if (res.success) {
        toast({ title: 'Target tabungan dihapus ✓' });
        setDeleteGoalId(null);
      } else {
        toast({ title: res.error || 'Gagal menghapus target', variant: 'destructive' });
      }
    });
  }

  function handleAddSavings() {
    if (!addSavingsGoalId) return;
    const amount = parseInt(savingsAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      toast({ title: 'Masukkan nominal setoran yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await addSavings({
        savingsGoalId: addSavingsGoalId,
        amount,
        transactionDate: savingsDate || getJakartaTodayString(),
        note: savingsNote.trim() || null,
        accountId: deductFromCash ? selectedAccountId || null : null,
        deductFromCash,
      });
      if (res.success) {
        toast({ title: 'Setoran tabungan berhasil dicatat ✓' });
        setAddSavingsGoalId(null);
        setSavingsAmount('');
        setSavingsNote('');
      } else {
        toast({ title: res.error || 'Gagal mencatat setoran', variant: 'destructive' });
      }
    });
  }

  function handleRecordInterest() {
    const amount = parseInt(interestAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      toast({ title: 'Masukkan nominal bunga yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await recordSavingsInterest({
        amount,
        transactionDate: interestDate || getJakartaTodayString(),
        note: interestNote.trim() || null,
        goalId: goals.length === 1 && selectedInterestAccount?.type === 'savings' ? goals[0].id : null,
        accountId: selectedInterestAccount?.id || null,
      });
      if (res.success) {
        toast({
          title: 'Bunga tabungan berhasil dicatat ✓',
          description: `Saldo ${selectedInterestAccount?.name || savingsWallet?.name || 'bank'} otomatis bertambah.`,
        });
        setShowInterestModal(false);
        setInterestAmount('');
        setInterestNote('');
      } else {
        toast({ title: res.error || 'Gagal mencatat bunga', variant: 'destructive' });
      }
    });
  }

  function handleWithdrawSavings() {
    const amount = parseInt(withdrawAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0 || !withdrawToAccId) {
      toast({ title: 'Isi nominal penarikan dan pilih dompet tujuan', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await withdrawFromSavings({
        amount,
        toAccountId: withdrawToAccId,
        transactionDate: withdrawDate || getJakartaTodayString(),
        note: withdrawNote.trim() || null,
        goalId: goals.length === 1 ? goals[0].id : null,
      });
      if (res.success) {
        toast({
          title: 'Penarikan dana tabungan dicatat ✓',
          description: 'Dana dipindahkan ke dompet operasional tujuan.',
        });
        setShowWithdrawModal(false);
        setWithdrawAmount('');
        setWithdrawNote('');
      } else {
        toast({ title: res.error || 'Gagal menarik dana tabungan', variant: 'destructive' });
      }
    });
  }

  function handleAllocate() {
    const amount = parseInt(allocateAmount.replace(/[^0-9]/g, ''), 10);
    if (!allocateGoalId || !amount || amount <= 0) {
      toast({ title: 'Pilih target dan isi nominal alokasi', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await allocateSavingsToGoal({ goalId: allocateGoalId, amount });
      if (res.success) {
        toast({ title: 'Alokasi dana ke target berhasil ✓' });
        setShowAllocateModal(false);
        setAllocateAmount('');
      } else {
        toast({ title: res.error || 'Gagal mengalokasikan dana', variant: 'destructive' });
      }
    });
  }

  function handleDeleteSavingsEntry(txId: string, goalId: string) {
    setDeleteEntry({ txId, goalId });
  }

  function confirmDeleteSavingsEntry() {
    if (!deleteEntry) return;
    startTransition(async () => {
      const res = await deleteSavingsTransaction(deleteEntry.txId, deleteEntry.goalId);
      if (res.success) {
        toast({ title: 'Setoran dihapus & saldo disesuaikan ✓' });
        setDeleteEntry(null);
      } else {
        toast({ title: res.error || 'Gagal menghapus setoran', variant: 'destructive' });
      }
    });
  }

  function handleSyncWallet(accountId: string) {
    startTransition(async () => {
      const res = await syncSavingsWithWallet(accountId);
      if (res.success) {
        toast({ title: 'Dompet tabungan tersinkronisasi ✓' });
      } else {
        toast({ title: res.error || 'Gagal menyinkronkan dompet', variant: 'destructive' });
      }
    });
  }

  // Build unified history items for a goal (includes Krom Bank mutations on primary goal)
  function buildGoalHistory(goal: SavingsGoal, includeWalletHistory: boolean): UnifiedHistoryItem[] {
    const items: UnifiedHistoryItem[] = [];
    const linkedTxIds = new Set<string>();

    for (const st of goal.transactions) {
      if (st.transactionId) linkedTxIds.add(st.transactionId);
      const acc = st.accountId ? accounts.find(a => a.id === st.accountId) : null;
      items.push({
        key: `goal-${st.id}`,
        kind: 'goal',
        goalTxId: st.id,
        title: acc ? acc.name : 'Setoran Langsung',
        subtitle: st.note || 'Setor Tabungan',
        date: st.transactionDate,
        amount: st.amount,
        isIncoming: true,
        badge: 'Setoran Target',
      });
    }

    if (includeWalletHistory && savingsWallet) {
      for (const tx of walletHistory) {
        if (linkedTxIds.has(tx.id)) continue;
        const isIncoming =
          (tx.type === 'transfer' && tx.toAccountId === savingsWallet.id) ||
          (tx.type === 'income' && tx.accountId === savingsWallet.id);
        const sourceOrDest = isIncoming
          ? (tx.account && tx.account.id !== savingsWallet.id ? `Dari ${tx.account.name}` : savingsWallet.name)
          : (tx.toAccount && tx.toAccount.id !== savingsWallet.id ? `Ke ${tx.toAccount.name}` : savingsWallet.name);

        items.push({
          key: `wallet-${tx.id}`,
          kind: 'wallet',
          title: tx.name,
          subtitle: `${sourceOrDest}${tx.note && tx.note !== tx.name ? ` · ${tx.note}` : ''}`,
          date: tx.transactionDate,
          amount: tx.amount,
          isIncoming,
          badge: isIncoming ? 'Masuk Otomatis' : 'Penarikan',
        });
      }

      if ((savingsWallet.initialBalance || 0) > 0) {
        items.push({
          key: `initial-${savingsWallet.id}`,
          kind: 'initial',
          title: `Saldo Awal ${savingsWallet.name}`,
          subtitle: 'Modal awal dompet tabungan',
          date: '0000-00-00',
          amount: savingsWallet.initialBalance,
          isIncoming: true,
          badge: 'Saldo Awal',
        });
      }
    }

    return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-extrabold text-xl sm:text-2xl text-zinc-900 dark:text-white tracking-tight leading-tight">
            Tabungan &amp; Target
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
            Wujudkan rencana masa depan dengan progres nyata
          </p>
        </div>

        <button
          onClick={() => { resetGoalForm(); setShowAddGoal(true); }}
          className="inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all active:scale-[0.98] flex-shrink-0 touch-manipulation"
        >
          <Plus className="w-4 h-4" />
          <span>Target Baru</span>
        </button>
      </div>

      {/* ═══════════ Signature Obsidian Savings Hero Card ═══════════ */}
      <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.12)] dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.55)]">
        <div className="hero-obsidian px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white space-y-4">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center">
                <PiggyBank className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-zinc-300">
                Total Tabungan Terkumpul
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {savingStreakMonths > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-bold tabular-nums">
                  <Flame className="w-3 h-3" />
                  <span>{savingStreakMonths} Bln Streak</span>
                </span>
              )}

              {accounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowWalletConfig(v => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200 transition-all active:scale-95 touch-manipulation"
                >
                  <Wallet className="w-3 h-3 text-emerald-400" />
                  <span>{savingsWallet ? savingsWallet.name : 'Hubungkan Dompet'}</span>
                  <SlidersHorizontal className="w-3 h-3 text-zinc-400" />
                </button>
              )}
            </div>
          </div>

          {/* Big Savings Number + Overall Target */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="font-extrabold text-[clamp(1.85rem,6vw,2.85rem)] text-white tracking-[-0.03em] tabular-nums leading-none">
                {formatMasked(totalSavedHero)}
              </p>
              <div className="flex items-center gap-2 flex-wrap mt-2 text-xs text-zinc-400">
                {totalTargetAll > 0 && (
                  <span className="tabular-nums">
                    dari target <strong className="text-zinc-200">{formatMasked(totalTargetAll)}</strong>
                  </span>
                )}
                {avgMonthlySaving > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg bg-white/[0.08] text-zinc-200 tabular-nums">
                    Rata-rata {formatMasked(avgMonthlySaving)}/bln
                  </span>
                )}
              </div>
            </div>

            {totalTargetAll > 0 && (
              <span className="inline-flex items-center gap-1.5 self-start sm:self-end px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-extrabold tabular-nums">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{overallProgress}% Tercapai</span>
              </span>
            )}
          </div>

          {/* Milestone Progress Bar (0%, 25%, 50%, 75%, 100%) */}
          {totalTargetAll > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="relative w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-700"
                  style={{ width: `${overallProgress}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-bold tabular-nums">
                {[0, 25, 50, 75, 100].map(m => (
                  <span
                    key={m}
                    className={cn(
                      'transition-colors',
                      overallProgress >= m ? 'text-emerald-400' : 'text-zinc-500'
                    )}
                  >
                    {m}%
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Lower Stat Strip + Quick Bank Actions */}
        <div className="p-3.5 sm:px-6 sm:py-4 space-y-3 bg-white dark:bg-zinc-900">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-zinc-50/90 dark:bg-zinc-800/50 rounded-2xl px-3 py-2.5 border border-zinc-100 dark:border-zinc-800 min-w-0">
              <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 block truncate">
                Masuk Bulan Ini
              </span>
              <p className="font-extrabold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 tabular-nums truncate mt-0.5">
                {showBalance ? `+${formatCurrency(monthSavingsIn)}` : '••••••'}
              </p>
            </div>
            <div className="bg-zinc-50/90 dark:bg-zinc-800/50 rounded-2xl px-3 py-2.5 border border-zinc-100 dark:border-zinc-800 min-w-0">
              <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 block truncate">
                Sisa ke Target
              </span>
              <p className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-white tabular-nums truncate mt-0.5">
                {formatMasked(totalRemainingHero)}
              </p>
            </div>
            <div className="bg-zinc-50/90 dark:bg-zinc-800/50 rounded-2xl px-3 py-2.5 border border-zinc-100 dark:border-zinc-800 min-w-0">
              <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400 block truncate">
                Dompet Tabungan
              </span>
              <p className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-white truncate mt-0.5 flex items-center gap-1">
                {savingsWallet ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                    <span className="truncate">{savingsWallet.name}</span>
                  </>
                ) : (
                  <span className="text-zinc-400">Belum dipilih</span>
                )}
              </p>
            </div>
          </div>

          {/* Quick Actions: Catat Bunga Bank & Tarik Dana */}
          {savingsWallet && (
            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setInterestAmount('');
                  setInterestDate(getJakartaTodayString());
                  setInterestNote('');
                  setShowInterestModal(true);
                }}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-xs font-bold transition-all active:scale-95 touch-manipulation"
              >
                <Percent className="w-3.5 h-3.5" />
                <span>Catat Bunga {savingsWallet.name}</span>
              </button>

              {operationalAccounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setWithdrawAmount('');
                    setWithdrawToAccId(defaultAccount?.id || operationalAccounts[0]?.id || '');
                    setWithdrawDate(getJakartaTodayString());
                    setWithdrawNote('');
                    setShowWithdrawModal(true);
                  }}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-bold transition-all active:scale-95 touch-manipulation"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>Tarik Dana</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Multi-Target Unallocated Balance Banner */}
        {unallocatedBalance > 0 && (
          <div className="px-4 py-3 sm:px-6 bg-amber-50/80 dark:bg-amber-950/30 border-t border-amber-200/70 dark:border-amber-800/60 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <Split className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span>
                Saldo <strong>{savingsWallet?.name}</strong> belum dialokasikan ke target:{' '}
                <strong className="tabular-nums">{formatMasked(unallocatedBalance)}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setAllocateGoalId(goals[0]?.id || '');
                setAllocateAmount(String(unallocatedBalance));
                setShowAllocateModal(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shadow-sm transition-all active:scale-95 touch-manipulation"
            >
              Bagi ke Target
            </button>
          </div>
        )}

        {/* Collapsible Wallet Selector & Sync Bar */}
        {(showWalletConfig || !savingsWallet) && accounts.length > 0 && (
          <div className="px-4 py-3.5 sm:px-6 bg-zinc-50 dark:bg-zinc-950/60 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                Pilih dompet khusus tabungan (anti saldo dobel &amp; riwayat transfer masuk otomatis tercatat):
              </p>
              {savingsWallet && totalGoalsSaved !== savingsWallet.balance && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleSyncWallet(savingsWallet.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm transition-all"
                >
                  <RefreshCw className={cn('w-3 h-3', isPending && 'animate-spin')} />
                  <span>Samakan ({formatMasked(savingsWallet.balance)})</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {accounts.map(acc => {
                const isSelected = savingsWallet?.id === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSyncWallet(acc.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all touch-manipulation',
                      isSelected
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                    )}
                  >
                    {acc.name} ({formatMasked(acc.balance)})
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ═══════════ Per-Bank Interest & Tax Calculator Card ═══════════ */}
      {interestEligibleAccounts.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] p-4 sm:p-5 space-y-4 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                <Percent className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-sm text-zinc-900 dark:text-white leading-tight">
                  Bunga &amp; Pajak Bank (Per Rekening)
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Hitung otomatis bunga kotor dikurangi pajak bunga tiap rekening
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {interestEligibleAccounts.map(acc => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => selectInterestBank(acc.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all touch-manipulation',
                    selectedInterestAccount?.id === acc.id
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                  )}
                >
                  {acc.name}
                </button>
              ))}
            </div>
          </div>

          {/* Rate & Tax Inputs + Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                  Bunga (% / tahun)
                </label>
                <div className="flex items-center gap-1">
                  {['6.25', '5', '3.5'].map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRateInput(preset)}
                      className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-[10px] font-bold text-zinc-600 dark:text-zinc-300"
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder="6.25"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm text-zinc-900 dark:text-white tabular-nums outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white"
              />
            </div>

            <div className="sm:col-span-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                  Potongan Pajak (%)
                </label>
                <div className="flex items-center gap-1">
                  {['20', '0'].map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTaxInput(preset)}
                      className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[10px] font-bold text-zinc-600 dark:text-zinc-300"
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder="20"
                value={taxInput}
                onChange={(e) => setTaxInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-sm text-zinc-900 dark:text-white tabular-nums outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white"
              />
            </div>

            <div className="sm:col-span-4 flex items-center gap-2">
              <button
                type="button"
                disabled={isPending || !selectedInterestAccount}
                onClick={handleSaveInterestConfig}
                className="flex-1 py-2.5 px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-bold transition-colors touch-manipulation disabled:opacity-50"
              >
                Simpan Tarif
              </button>
              <button
                type="button"
                disabled={(payoutFreqInput === 'daily' ? netDailyInterest : netMonthlyInterest) <= 0}
                onClick={() => {
                  const defaultAmt = payoutFreqInput === 'daily' ? netDailyInterest : netMonthlyInterest;
                  setInterestAmount(String(defaultAmt));
                  setInterestDate(getJakartaTodayString());
                  setInterestNote(
                    payoutFreqInput === 'daily'
                      ? `Bunga harian ${parsedRate}% p.a. (net pajak ${parsedTax}%)`
                      : `Bunga ${parsedRate}% p.a. (net setelah pajak ${parsedTax}%)`
                  );
                  setShowInterestModal(true);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95 touch-manipulation disabled:opacity-40"
              >
                {payoutFreqInput === 'daily' ? 'Catat Harian' : 'Catat Bunga'}
              </button>
            </div>
          </div>

          {/* Jadwal Pencairan Bunga & Biaya Admin Otomatis */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-zinc-100 dark:border-zinc-800">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                  Jadwal Cair Bunga
                </label>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                  {nextPayoutInfo}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setPayoutFreqInput('monthly')}
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all',
                    payoutFreqInput === 'monthly'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  )}
                >
                  Tiap Bulan
                </button>
                <button
                  type="button"
                  onClick={() => setPayoutFreqInput('daily')}
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all',
                    payoutFreqInput === 'daily'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  )}
                >
                  Tiap Hari
                </button>
                {payoutFreqInput === 'monthly' && (
                  <>
                    {[
                      { label: 'Tgl 1', val: '1' },
                      { label: 'Tgl 25', val: '25' },
                      { label: 'Akhir Bln', val: '0' },
                    ].map(p => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => setPayoutDayInput(p.val)}
                        className={cn(
                          'px-2 py-1 rounded-lg text-[10px] font-bold border',
                          payoutDayInput === p.val
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : 'bg-white dark:bg-zinc-900 text-zinc-500 border-zinc-200 dark:border-zinc-700'
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      max={31}
                      value={payoutDayInput}
                      onChange={(e) => setPayoutDayInput(e.target.value)}
                      className="w-14 px-2 py-1 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-[11px] font-bold text-center text-zinc-900 dark:text-white tabular-nums"
                      title="Tanggal cair (0 = Akhir Bulan)"
                    />
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                  Biaya Admin Bank Otomatis (Rp/bln)
                </label>
                <div className="flex items-center gap-1">
                  {[
                    { label: 'Rp 0', val: '0' },
                    { label: '10rb', val: '10000' },
                    { label: '12.5rb', val: '12500' },
                    { label: '15rb', val: '15000' },
                  ].map(p => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setAdminFeeInput(p.val)}
                      className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-[10px] font-bold text-zinc-600 dark:text-zinc-300"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={adminFeeInput}
                  onChange={(e) => setAdminFeeInput(e.target.value.replace(/[^0-9]/g, ''))}
                  className="flex-1 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-xs text-zinc-900 dark:text-white tabular-nums"
                />
                <select
                  value={adminFeeDayInput}
                  onChange={(e) => setAdminFeeDayInput(e.target.value)}
                  className="px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-[11px] font-semibold text-zinc-700 dark:text-zinc-200"
                  title="Tanggal pemotongan biaya admin otomatis"
                >
                  <option value="0">Potong Akhir Bln</option>
                  <option value="1">Potong Tgl 1</option>
                  <option value="15">Potong Tgl 15</option>
                  <option value="25">Potong Tgl 25</option>
                  <option value="28">Potong Tgl 28</option>
                </select>
              </div>
            </div>
          </div>

          {/* Live Breakdown Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <div className="p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">
                Bunga Kotor (30h)
              </span>
              <p className="font-bold text-xs sm:text-sm text-zinc-900 dark:text-white tabular-nums mt-0.5">
                {formatMasked(grossMonthlyInterest)}
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-rose-50/50 dark:bg-rose-950/25 border border-rose-100 dark:border-rose-900/40">
              <span className="text-[10px] text-rose-700 dark:text-rose-300 block">
                Pajak ({parsedTax}%) + Admin
              </span>
              <p className="font-bold text-xs sm:text-sm text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                {showBalance ? `-${formatCurrency(taxMonthlyAmount + parsedAdminFee)}` : '••••••'}
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-800/50">
              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 block">
                Net / Bln (stlh Admin)
              </span>
              <p
                className={cn(
                  'font-extrabold text-xs sm:text-sm tabular-nums mt-0.5',
                  netMonthlyAfterAdmin >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {showBalance
                  ? `${netMonthlyAfterAdmin >= 0 ? '+' : '-'}${formatCurrency(Math.abs(netMonthlyAfterAdmin))}`
                  : '••••••'}
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">
                Bunga Net / Hari
              </span>
              <p className="font-bold text-xs sm:text-sm text-zinc-900 dark:text-white tabular-nums mt-0.5 truncate">
                {showBalance
                  ? `+${formatCurrency(netDailyInterest)}/hr (1th +${formatCurrency(netYearlyInterest)})`
                  : '••••••'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════ Goals Grid ═══════════ */}
      {goals.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center shadow-sm space-y-3 transition-colors">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <PiggyBank className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="font-bold text-sm text-zinc-900 dark:text-white">Belum Ada Target Tabungan</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto">
              Buat target pertamamu agar setiap setoran ke {savingsWallet?.name || 'dompet tabungan'} langsung terasa progresnya.
            </p>
          </div>
          <button
            className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 px-4 py-2.5 rounded-xl transition-all shadow-sm"
            onClick={() => { resetGoalForm(); setShowAddGoal(true); }}
          >
            <Plus className="w-4 h-4" />
            <span>Buat Target Sekarang</span>
          </button>
        </div>
      ) : (
        <div className={cn('grid gap-4', goals.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2')}>
          {goals.map((goal, idx) => {
            const progress = calculateProgress(goal.currentAmount, goal.targetAmount);
            const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
            const isExpanded = expandedGoal === goal.id;
            const isSimOpen = simGoalId === goal.id;
            const isCompleted = progress >= 100;
            const milestone = getMilestoneBadge(progress);
            const unifiedHistory = buildGoalHistory(goal, idx === 0);

            let smartHint: string | null = null;
            let monthlyNeededForDeadline = 0;
            if (!isCompleted && remaining > 0) {
              if (goal.deadline) {
                const [dy, dm, dd] = goal.deadline.split('-').map(Number);
                const deadlineLocal = new Date(dy, (dm || 1) - 1, dd || 1).getTime();
                const diffMs = deadlineLocal - Date.now();
                if (diffMs <= 0) {
                  smartHint = `Tenggat terlewati · sisa ${formatMasked(remaining)}`;
                } else {
                  const monthsLeft = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24 * 30)));
                  monthlyNeededForDeadline = Math.ceil(remaining / monthsLeft);
                  smartHint = `Target nabung: ${formatMasked(monthlyNeededForDeadline)}/bln (${monthsLeft} bln lagi)`;
                }
              } else if (avgMonthlySaving > 0) {
                const estMonths = Math.ceil(remaining / avgMonthlySaving);
                smartHint = `Dengan ritme saat ini, tercapai dalam ~${estMonths} bulan`;
              }
            }

            // Interactive simulator calculation (optionally includes compounding net monthly bank interest)
            const simMonthsNeeded = (() => {
              if (remaining <= 0) return 0;
              if (simMonthly <= 0 && (!includeInterestInSim || parsedRate <= 0)) return 0;
              if (!includeInterestInSim || parsedRate <= 0) {
                return Math.ceil(remaining / Math.max(1, simMonthly));
              }
              const monthlyNetRate = (parsedRate / 100) * (1 - parsedTax / 100) / 12;
              let bal = goal.currentAmount;
              let months = 0;
              while (bal < goal.targetAmount && months < 600) {
                bal = bal + simMonthly + Math.round(bal * monthlyNetRate);
                months++;
              }
              return months;
            })();
            const [nowY, nowM] = currentMonthPrefix.split('-').map(Number);
            const targetMonthTotal = (nowM - 1) + simMonthsNeeded;
            const projYear = nowY + Math.floor(targetMonthTotal / 12);
            const projMonthLabel = MONTH_LABELS_ID[targetMonthTotal % 12];

            const totalPages = Math.max(1, Math.ceil(unifiedHistory.length / txPageSize));
            const safeTxPage = Math.min(txPage, totalPages);
            const pagedHistory = unifiedHistory.slice((safeTxPage - 1) * txPageSize, safeTxPage * txPageSize);

            return (
              <div
                key={goal.id}
                className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.04)] p-5 sm:p-6 flex flex-col justify-between space-y-4 transition-colors"
              >
                {/* Header with Circular Progress Ring */}
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <CircularProgress percent={progress} completed={isCompleted} />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="font-extrabold text-base sm:text-lg text-zinc-900 dark:text-white leading-tight truncate">
                            {goal.name}
                          </h2>
                          <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border', milestone.cls)}>
                            {isCompleted ? <Sparkles className="w-3 h-3" /> : <Target className="w-3 h-3" />}
                            <span>{milestone.label}</span>
                          </span>
                        </div>
                        {goal.deadline && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Tenggat: <strong className="text-zinc-700 dark:text-zinc-300">{formatDateShort(goal.deadline)}</strong>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => openEditGoal(goal)}
                        className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl transition-colors"
                        title="Edit Target"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteGoalId(goal.id)}
                        className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors"
                        title="Hapus Target"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Amounts + Progress Bar */}
                  <div className="space-y-2">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="font-extrabold text-lg sm:text-xl text-zinc-900 dark:text-white tabular-nums">
                        {formatMasked(goal.currentAmount)}
                      </span>
                      <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                        Target {formatMasked(goal.targetAmount)}
                      </span>
                    </div>

                    <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2.5 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700"
                        style={{ width: `${progress}%` }}
                      />
                    </div>

                    <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {progress}% Tercapai
                      </span>
                      <span className="tabular-nums">Sisa {formatMasked(remaining)}</span>
                    </div>
                  </div>

                  {smartHint && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <div className="flex items-center gap-2 min-w-0">
                        <CalendarClock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        <span className="truncate">{smartHint}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (isSimOpen) {
                            setSimGoalId(null);
                          } else {
                            setSimMonthly(
                              Math.min(
                                10000000,
                                Math.max(250000, Math.round((monthlyNeededForDeadline || avgMonthlySaving || 1500000) / 50000) * 50000)
                              )
                            );
                            setSimGoalId(goal.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/80 dark:bg-zinc-900/80 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold flex-shrink-0 hover:bg-white transition-colors"
                      >
                        <Calculator className="w-3 h-3" />
                        <span>{isSimOpen ? 'Tutup' : 'Simulasi'}</span>
                      </button>
                    </div>
                  )}

                  {/* Interactive "Kapan Target Tercapai?" Simulator */}
                  {isSimOpen && !isCompleted && remaining > 0 && (
                    <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700 space-y-2.5 animate-in fade-in-50">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-600 dark:text-zinc-300">
                          Kalau nabung rutin per bulan:
                        </span>
                        <strong className="font-extrabold text-zinc-900 dark:text-white tabular-nums">
                          {formatCurrency(simMonthly)}/bln
                        </strong>
                      </div>
                      <input
                        type="range"
                        min={250000}
                        max={10000000}
                        step={50000}
                        value={simMonthly}
                        onChange={(e) => setSimMonthly(Number(e.target.value))}
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                      <div className="flex items-center justify-between text-[11px] pt-0.5 flex-wrap gap-2">
                        {parsedRate > 0 ? (
                          <label className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeInterestInSim}
                              onChange={(e) => setIncludeInterestInSim(e.target.checked)}
                              className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>+ Bunga net {parsedRate}% (pajak {parsedTax}%)</span>
                          </label>
                        ) : (
                          <span className="text-zinc-500 dark:text-zinc-400">Estimasi tercapai:</span>
                        )}
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                          {projMonthLabel} {projYear} ({simMonthsNeeded} bulan lagi)
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions & Integrated History Dropdown */}
                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                  <div className="flex gap-2 text-xs">
                    <button
                      onClick={() => {
                        setAddSavingsGoalId(goal.id);
                        setSavingsAmount('');
                        setSavingsNote('');
                        setSavingsDate(getJakartaTodayString());
                        setSelectedAccountId(defaultAccount?.id || '');
                      }}
                      className="flex-1 py-2.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl font-bold shadow-sm transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 touch-manipulation"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Setor Tabungan</span>
                    </button>

                    {unifiedHistory.length > 0 && (
                      <button
                        onClick={() => {
                          setExpandedGoal(isExpanded ? null : goal.id);
                          setTxPage(1);
                        }}
                        className={cn(
                          'px-3.5 py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 border touch-manipulation',
                          isExpanded
                            ? 'bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-white'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                        )}
                        title="Lihat semua riwayat setoran & transfer dompet tabungan"
                      >
                        <span>Riwayat ({unifiedHistory.length})</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    )}
                  </div>

                  {/* Unified History inside Goal Card */}
                  {isExpanded && unifiedHistory.length > 0 && (
                    <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 overflow-hidden text-xs">
                      <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {pagedHistory.map(item => (
                          <div key={item.key} className="flex justify-between items-center gap-3 py-2.5 px-3.5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div
                                className={cn(
                                  'w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0',
                                  item.kind === 'initial'
                                    ? 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                                    : item.isIncoming
                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {item.kind === 'initial' ? (
                                  <Wallet className="w-3.5 h-3.5" />
                                ) : item.isIncoming ? (
                                  <ArrowDownLeft className="w-3.5 h-3.5" />
                                ) : (
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-zinc-900 dark:text-white font-semibold truncate">
                                    {item.title}
                                  </span>
                                  {item.date !== '0000-00-00' && (
                                    <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 flex-shrink-0">
                                      · {formatDateShort(item.date)}
                                    </span>
                                  )}
                                </div>
                                {item.subtitle && (
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                    {item.subtitle}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span
                                className={cn(
                                  'font-bold tabular-nums',
                                  item.isIncoming
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {showBalance ? `${item.isIncoming ? '+' : '-'}${formatCurrency(item.amount)}` : '••••••'}
                              </span>
                              {item.kind === 'goal' && item.goalTxId && (
                                <button
                                  onClick={() => handleDeleteSavingsEntry(item.goalTxId!, goal.id)}
                                  className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                                  title="Hapus setoran ini"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="px-2 border-t border-zinc-100 dark:border-zinc-800">
                        <PaginationBar
                          currentPage={safeTxPage}
                          totalItems={unifiedHistory.length}
                          pageSize={txPageSize}
                          onPageChange={setTxPage}
                          onPageSizeChange={setTxPageSize}
                          pageSizeOptions={[10, 20, 50]}
                          itemLabel="riwayat"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Catat Bunga Bank */}
      <Dialog open={showInterestModal} onOpenChange={setShowInterestModal}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">
              Catat Bunga {selectedInterestAccount?.name || savingsWallet?.name || 'Tabungan'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-1">
            <p className="text-zinc-500 dark:text-zinc-400">
              Bunga atau bagi hasil akan masuk langsung ke saldo <strong>{selectedInterestAccount?.name || savingsWallet?.name}</strong> tanpa memotong dompet kas lainnya.
            </p>
            {interestEligibleAccounts.length > 1 && (
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Rekening Penerima Bunga</label>
                <select
                  value={selectedInterestAccount?.id || ''}
                  onChange={(e) => selectInterestBank(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold text-zinc-900 dark:text-white"
                >
                  {interestEligibleAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Bunga Bersih (Rp)</label>
                {netMonthlyInterest > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setInterestAmount(String(netMonthlyInterest));
                      setInterestNote(`Bunga ${parsedRate}% p.a. (net setelah pajak ${parsedTax}%)`);
                    }}
                    className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Pakai hitungan ({formatCurrency(netMonthlyInterest)})
                  </button>
                )}
              </div>
              <input
                placeholder="17500"
                value={interestAmount ? Number(interestAmount).toLocaleString('id-ID') : ''}
                onChange={(e) => setInterestAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-base tabular-nums text-zinc-900 dark:text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal</label>
              <input
                type="date"
                value={interestDate}
                onChange={(e) => setInterestDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Catatan (opsional)</label>
              <input
                placeholder="Bunga bulanan"
                value={interestNote}
                onChange={(e) => setInterestNote(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setShowInterestModal(false)}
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

      {/* Modal: Tarik Dana Tabungan */}
      <Dialog open={showWithdrawModal} onOpenChange={setShowWithdrawModal}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">
              Tarik Dana dari {savingsWallet?.name || 'Tabungan'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-1">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Penarikan (Rp)</label>
              <input
                placeholder="500000"
                value={withdrawAmount ? Number(withdrawAmount).toLocaleString('id-ID') : ''}
                onChange={(e) => setWithdrawAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-base tabular-nums text-zinc-900 dark:text-white focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Pindahkan ke Dompet</label>
              <div className="flex flex-wrap gap-1.5">
                {operationalAccounts.map(acc => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setWithdrawToAccId(acc.id)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all',
                      withdrawToAccId === acc.id
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                    )}
                  >
                    {acc.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal</label>
              <input
                type="date"
                value={withdrawDate}
                onChange={(e) => setWithdrawDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Keperluan (opsional)</label>
              <input
                placeholder="Mis: Dana darurat / kebutuhan mendadak"
                value={withdrawNote}
                onChange={(e) => setWithdrawNote(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setShowWithdrawModal(false)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleWithdrawSavings}
              className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Memproses...' : 'Konfirmasi Tarik'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Multi-Target Allocation */}
      <Dialog open={showAllocateModal} onOpenChange={setShowAllocateModal}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">Bagi Saldo ke Target</DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-1">
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 flex justify-between">
              <span className="text-amber-800 dark:text-amber-300 font-medium">Tersedia dialokasikan</span>
              <strong className="text-amber-700 dark:text-amber-300 tabular-nums">{formatCurrency(unallocatedBalance)}</strong>
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Pilih Target Tujuan</label>
              <div className="space-y-1.5">
                {goals.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setAllocateGoalId(g.id)}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all',
                      allocateGoalId === g.id
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                    )}
                  >
                    <span className="font-bold truncate">{g.name}</span>
                    <span className="text-[11px] tabular-nums opacity-80">{formatCurrency(g.currentAmount)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Alokasi (Rp)</label>
              <input
                value={allocateAmount ? Number(allocateAmount).toLocaleString('id-ID') : ''}
                onChange={(e) => setAllocateAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-base tabular-nums text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setShowAllocateModal(false)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleAllocate}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Membagi...' : 'Terapkan Alokasi'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Savings Deposit Dialog */}
      <Dialog open={!!addSavingsGoalId} onOpenChange={(open) => { if (!open) setAddSavingsGoalId(null); }}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Setor Dana Tabungan
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-xs pt-2">
            {/* Hero Currency Input */}
            <div className="space-y-2">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Setoran</label>
              <div className="relative flex items-center bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/80 rounded-2xl px-4 py-3 focus-within:ring-2 focus-within:ring-zinc-900 dark:focus-within:ring-white transition-all">
                <span className="font-bold text-sm text-zinc-400 dark:text-zinc-500 mr-2 select-none">Rp</span>
                <input
                  placeholder="0"
                  value={savingsAmount ? Number(savingsAmount.replace(/[^0-9]/g, '')).toLocaleString('id-ID') : ''}
                  onChange={e => setSavingsAmount(e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  className="w-full bg-transparent font-sans font-extrabold text-xl text-zinc-900 dark:text-white focus:outline-none tabular-nums touch-manipulation"
                />
                {savingsAmount && (
                  <button
                    type="button"
                    onClick={() => setSavingsAmount('')}
                    className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded-lg"
                    title="Reset nominal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Quick Preset Chips */}
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                {[
                  { label: '+50rb', val: 50000 },
                  { label: '+100rb', val: 100000 },
                  { label: '+250rb', val: 250000 },
                  { label: '+500rb', val: 500000 },
                  { label: '+1jt', val: 1000000 },
                  { label: '+2jt', val: 2000000 },
                ].map(p => (
                  <button
                    key={p.val}
                    type="button"
                    onClick={() => {
                      const curr = parseInt(savingsAmount.replace(/[^0-9]/g, '') || '0', 10);
                      setSavingsAmount(String(curr + p.val));
                    }}
                    className="py-1.5 px-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-[11px] transition-colors active:scale-[0.98]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal Setor</label>
                <input
                  type="date"
                  value={savingsDate}
                  onChange={e => setSavingsDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Catatan (opsional)</label>
                <input
                  placeholder="Mis: Sisa gaji"
                  value={savingsNote}
                  onChange={e => setSavingsNote(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
                />
              </div>
            </div>

            {/* Connected wallet deduction */}
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="deductFromCashCheck"
                  checked={deductFromCash}
                  onChange={(e) => setDeductFromCash(e.target.checked)}
                  className="w-4 h-4 rounded text-zinc-900 focus:ring-zinc-900 dark:focus:ring-white border-zinc-300 dark:border-zinc-700 cursor-pointer"
                />
                <label htmlFor="deductFromCashCheck" className="font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  Potong dari Saldo Kas / Dompet
                </label>
              </div>

              {deductFromCash && operationalAccounts.length > 0 && (
                <div className="space-y-2">
                  <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Pilih Dompet Kas Sumber Dana:</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {operationalAccounts.map(acc => {
                      const isSelected = selectedAccountId === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedAccountId(acc.id)}
                          className={cn(
                            'flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all touch-manipulation',
                            isSelected
                              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                              : 'bg-white dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                          )}
                        >
                          <span className="font-bold truncate pr-2">{acc.name}</span>
                          <span className={cn(
                            'text-[10px] font-semibold tabular-nums flex-shrink-0',
                            isSelected ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-400 dark:text-zinc-500'
                          )}>
                            {formatMasked(acc.balance)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-zinc-400 dark:text-zinc-500 leading-tight">
                    Saldo dompet ini akan otomatis dipindahkan ke tabungan sehingga tidak dihitung sebagai pengeluaran.
                  </p>
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setAddSavingsGoalId(null)}
              className="px-3.5 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs touch-manipulation"
            >
              Batal
            </button>
            <button
              onClick={handleAddSavings}
              disabled={isPending}
              className="px-4 py-2 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-semibold shadow-sm transition-all touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Setoran'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Goal Dialog */}
      <Dialog open={showAddGoal || !!editGoal} onOpenChange={(open) => { if (!open) { setShowAddGoal(false); setEditGoal(null); resetGoalForm(); } }}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              {editGoal ? 'Ubah Target Tabungan' : 'Target Tabungan Baru'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-xs pt-2">
            <div className="space-y-1.5">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nama Target</label>
              <input
                placeholder="Contoh: Dana Darurat / Laptop Baru"
                value={goalName}
                onChange={e => setGoalName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
              />
            </div>

            <div className="space-y-2">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Target Nominal</label>
              <div className="relative flex items-center bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/80 rounded-2xl px-4 py-3 focus-within:ring-2 focus-within:ring-zinc-900 dark:focus-within:ring-white transition-all">
                <span className="font-bold text-sm text-zinc-400 dark:text-zinc-500 mr-2 select-none">Rp</span>
                <input
                  placeholder="0"
                  value={goalTarget ? Number(goalTarget.replace(/[^0-9]/g, '')).toLocaleString('id-ID') : ''}
                  onChange={e => setGoalTarget(e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  className="w-full bg-transparent font-sans font-extrabold text-xl text-zinc-900 dark:text-white focus:outline-none tabular-nums touch-manipulation"
                />
                {goalTarget && (
                  <button
                    type="button"
                    onClick={() => setGoalTarget('')}
                    className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded-lg"
                    title="Reset nominal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                {[
                  { label: '+1jt', val: 1000000 },
                  { label: '+2,5jt', val: 2500000 },
                  { label: '+5jt', val: 5000000 },
                  { label: '+10jt', val: 10000000 },
                  { label: '+25jt', val: 25000000 },
                  { label: '+50jt', val: 50000000 },
                ].map(p => (
                  <button
                    key={p.val}
                    type="button"
                    onClick={() => {
                      const curr = parseInt(goalTarget.replace(/[^0-9]/g, '') || '0', 10);
                      setGoalTarget(String(curr + p.val));
                    }}
                    className="py-1.5 px-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-[11px] transition-colors active:scale-[0.98]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tenggat Waktu (opsional)</label>
              <input
                type="date"
                value={goalDeadline}
                onChange={e => setGoalDeadline(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
              />
            </div>
          </div>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => { setShowAddGoal(false); setEditGoal(null); resetGoalForm(); }}
              className="px-3.5 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs touch-manipulation"
            >
              Batal
            </button>
            <button
              onClick={editGoal ? handleUpdateGoal : handleCreateGoal}
              disabled={isPending}
              className="px-4 py-2 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-semibold shadow-sm transition-all touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Target'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteGoalId} onOpenChange={(open) => { if (!open) setDeleteGoalId(null); }}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Hapus Target
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Apakah kamu yakin ingin menghapus target tabungan ini?</p>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setDeleteGoalId(null)}
              className="px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
            >
              Batal
            </button>
            <button
              onClick={handleDeleteGoal}
              disabled={isPending}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm"
            >
              {isPending ? 'Menghapus...' : 'Hapus'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteEntry}
        onOpenChange={(open) => { if (!open) setDeleteEntry(null); }}
        title="Hapus setoran tabungan?"
        description="Jika setoran ini terpotong dari kas, saldo akan dikembalikan ke dompet."
        confirmLabel="Hapus Setoran"
        destructive
        pending={isPending}
        onConfirm={confirmDeleteSavingsEntry}
      />
    </div>
  );
}
