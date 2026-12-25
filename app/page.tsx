export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { getCycleByOffset, getRecentCycles, getCurrentMonth, calculateProratedSalary, getJakartaNow, toDateString } from '@/lib/dates';
import { calculateSavingRate } from '@/lib/calculations';
import { getUserId, getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getOrInitializeBudgets } from '@/lib/budget-utils';
import { formatCurrency } from '@/lib/currency';
import { DashboardSummary } from '@/components/DashboardSummary';
import { RecentTransactions } from '@/components/RecentTransactions';
import { InsightCard } from '@/components/InsightCard';
import { DailyBudget } from '@/components/DailyBudget';
import { SavingsGoalCard } from '@/components/SavingsGoalCard';
import { DashboardCharts } from '@/components/DashboardCharts';
import { OnboardingModal } from '@/components/OnboardingModal';
import { OnboardingChecklist } from '@/components/OnboardingChecklist';
import { FinancialHealthScore } from '@/components/FinancialHealthScore';
import { NetWorthCard } from '@/components/NetWorthCard';
import { ForecastCard } from '@/components/ForecastCard';
import { WalletCards } from '@/components/WalletCards';
import { CycleSelector } from '@/components/CycleSelector';
import { CycleHistoryRecap } from '@/components/CycleHistoryRecap';
import { DashboardTabsClient } from '@/components/DashboardTabsClient';
import { CycleCalendarHeatmap } from '@/components/CycleCalendarHeatmap';
import { getAccounts } from '@/actions/accounts';
import { getRecurringTransactions } from '@/actions/recurring';
import { getReceivables } from '@/actions/receivables';
import { getCustodyFunds } from '@/actions/custody';
import { withDbRetry } from '@/lib/db-resilience';
import { DatabaseErrorRetry } from '@/components/DatabaseErrorRetry';
import { MaskedAmount } from '@/components/MaskedAmount';
import Link from 'next/link';
import { ChevronRight, Calendar, Bell, Repeat, HandCoins, Percent } from 'lucide-react';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ cycle?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const rawOffset = parseInt(params?.cycle || '0', 10);
  const cycleOffset = Number.isNaN(rawOffset) ? 0 : Math.min(0, rawOffset);

  const session = await getSession();
  if (session?.role === 'admin' && !session?.impersonatorAdminId) {
    redirect('/admin');
  }

  const DEV_USER_ID = await getUserId();
  const { month: currentMonth, year: currentYear } = getCurrentMonth();

  type UserSettingsType = typeof import('@/db/schema').settings.$inferSelect;
  type UserType = typeof import('@/db/schema').users.$inferSelect;

  let userSettings: UserSettingsType | null | undefined = null;
  let user: UserType | null | undefined = null;
  let allTransactions: Array<any> = [];
  let userCategories: Array<any> = [];
  let monthBudgets: Array<any> = [];
  let savingsGoalsList: Array<any> = [];
  let activeDebts: Array<any> = [];
  let userAccounts: Array<any> = [];
  let recurringList: Array<any> = [];
  let receivablesList: Array<any> = [];
  let custodyList: Array<any> = [];
  let fetchError: string | null = null;

  try {
    const [s, u, tx, cats, g, d, accRes, recRes, rcvRes, cusRes] = await Promise.all([
      withDbRetry(
        () => db.query.settings.findFirst({
          where: (s, { eq: eqFn }) => eqFn(s.userId, DEV_USER_ID),
        }),
        { retries: 2, fallback: null, tag: 'settings' }
      ),
      withDbRetry(
        () => db.query.users.findFirst({
          where: (u, { eq: eqFn }) => eqFn(u.id, DEV_USER_ID),
        }),
        { retries: 2, tag: 'users' }
      ),
      withDbRetry(
        () => db.query.transactions.findMany({
          where: (t, { eq: eqFn }) => eqFn(t.userId, DEV_USER_ID),
          with: { category: true, account: true, toAccount: true },
          orderBy: (t, { desc }) => [desc(t.transactionDate), desc(t.createdAt)],
        }),
        { retries: 2, tag: 'transactions' }
      ),
      withDbRetry(
        () => db.query.categories.findMany({
          where: (c, { eq: eqFn }) => eqFn(c.userId, DEV_USER_ID),
        }),
        { retries: 2, fallback: [], tag: 'categories' }
      ),
      withDbRetry(
        () => db.query.savingsGoals.findMany({
          where: (g, { eq: eqFn }) => eqFn(g.userId, DEV_USER_ID),
          with: { transactions: true },
        }),
        { retries: 2, fallback: [], tag: 'savingsGoals' }
      ),
      withDbRetry(
        () => db.query.debts.findMany({
          where: (d, { and: andFn, eq: eqFn }) =>
            andFn(eqFn(d.userId, DEV_USER_ID), eqFn(d.status, 'active')),
          with: { installments: true },
        }),
        { retries: 2, fallback: [], tag: 'debts' }
      ),
      withDbRetry(
        () => getAccounts(),
        { retries: 2, fallback: { success: true, data: [] }, tag: 'accounts' }
      ),
      withDbRetry(
        () => getRecurringTransactions(),
        { retries: 1, fallback: { success: true, data: [] }, tag: 'recurring' }
      ),
      withDbRetry(
        () => getReceivables(),
        { retries: 1, fallback: { success: true, data: [] }, tag: 'receivables' }
      ),
      withDbRetry(
        () => getCustodyFunds(),
        { retries: 1, fallback: { success: true, data: [] }, tag: 'custody' }
      ),
    ]);

    userSettings = s;
    user = u;
    allTransactions = tx || [];
    userCategories = cats || [];
    savingsGoalsList = g || [];
    activeDebts = d || [];
    userAccounts = accRes?.data || [];
    recurringList = recRes?.data || [];
    receivablesList = rcvRes?.data || [];
    custodyList = cusRes?.data || [];
  } catch (err: any) {
    console.error('Error fetching dashboard data:', err);
    fetchError = err?.message || String(err);
  }

  if (fetchError && !user && allTransactions.length === 0) {
    return <DatabaseErrorRetry error={fetchError} />;
  }

  // 1. User cycle configuration — otomatis pilih mode berdasarkan salary
  // Mahasiswa/kiriman (salary=0): pakai bulan kalender biasa (1 s/d akhir bulan)
  // Karyawan (salary>0): pakai siklus tanggal gajian (misal 25 Sep - 24 Okt)
  const salary = userSettings?.salary || 0;
  const salaryDate = userSettings?.salaryDate || 25;
  const isStudentMode = salary === 0;

  const payrollCycle = getCycleByOffset(salaryDate, isStudentMode, cycleOffset);
  const prevPayrollCycle = getCycleByOffset(salaryDate, isStudentMode, cycleOffset - 1);
  const recentCycles = getRecentCycles(salaryDate, isStudentMode, 12).map(c => ({
    offset: c.offset || 0,
    label: c.label,
    startDateStr: c.startDateStr,
    endDateStr: c.endDateStr,
    isHistorical: c.isHistorical,
  }));

  const targetBudgetMonth = payrollCycle.budgetMonth || currentMonth;
  const targetBudgetYear = payrollCycle.budgetYear || currentYear;
  try {
    monthBudgets = await withDbRetry(
      () => getOrInitializeBudgets(DEV_USER_ID, targetBudgetMonth, targetBudgetYear),
      { retries: 2, fallback: [], tag: 'budgets' }
    );
  } catch (err) {
    console.error('Error loading cycle budgets:', err);
  }

  // 2. Separate operational wallets vs dedicated savings wallets vs dedicated custody wallets
  const savingsWallets = userAccounts.filter(a => a.type === 'savings');
  const custodyWallets = userAccounts.filter(a => a.type === 'custody');
  const operationalWallets = userAccounts.filter(a => a.type !== 'savings' && a.type !== 'custody');

  const operationalWalletsBalance = operationalWallets.reduce((sum, a) => sum + (a.balance || 0), 0);
  const savingsWalletsBalance = savingsWallets.reduce((sum, a) => sum + Math.max(0, a.balance || 0), 0);
  const custodyWalletsBalance = custodyWallets.reduce((sum, a) => sum + Math.max(0, a.balance || 0), 0);

  const totalLifetimeIncome = allTransactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalLifetimeExpense = allTransactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  // 4. Separate entrusted/held funds (uang titipan) so personal available balance & savings are never inflated.
  // Funds already parked inside a dedicated `type === 'custody'` pocket are excluded from operationalWalletsBalance by design.
  const savingsWalletIdSetForCustody = new Set(savingsWallets.map((a: any) => a.id));
  const custodyWalletIdSet = new Set(custodyWallets.map((a: any) => a.id));
  let heldInOperationalTotal = 0;
  let heldInSavingsTotal = 0;
  let heldInCustodyTotal = 0;
  const heldByAccountId: Record<string, number> = {};

  for (const c of custodyList) {
    if (!c || c.status === 'returned') continue;
    const rem = Math.max(0, (c.totalAmount || 0) - (c.returnedAmount || 0));
    if (rem <= 0) continue;
    if (c.accountId && custodyWalletIdSet.has(c.accountId)) {
      heldInCustodyTotal += rem;
    } else if (c.accountId && savingsWalletIdSetForCustody.has(c.accountId)) {
      heldInSavingsTotal += rem;
      heldByAccountId[c.accountId] = (heldByAccountId[c.accountId] || 0) + rem;
    } else {
      heldInOperationalTotal += rem;
      if (c.accountId) {
        heldByAccountId[c.accountId] = (heldByAccountId[c.accountId] || 0) + rem;
      }
    }
  }
  const heldFundsTotal = Math.max(
    custodyWalletsBalance + heldInOperationalTotal + heldInSavingsTotal,
    heldInCustodyTotal + heldInOperationalTotal + heldInSavingsTotal
  );

  // Total savings (synced between savings wallet and savings goals, minus any entrusted funds parked in savings wallet)
  const goalsSavingsTotal = savingsGoalsList.reduce((sum, g) => sum + (g.currentAmount || 0), 0);
  const rawTotalSavings = savingsWallets.length > 0
    ? Math.max(savingsWalletsBalance, goalsSavingsTotal)
    : goalsSavingsTotal;
  const totalSavings = Math.max(0, rawTotalSavings - heldInSavingsTotal);

  // Operational available cash (own money = operational wallets minus any titipan still parked in operational wallets)
  const physicalOperationalBalance = userAccounts.length > 0
    ? operationalWalletsBalance
    : (totalLifetimeIncome - totalLifetimeExpense);
  const realAvailableBalance = physicalOperationalBalance - heldInOperationalTotal;

  // 3. Transactions inside selected payroll cycle (e.g., 25 Sep - 24 Okt) & previous cycle for comparison
  const cycleTransactions = allTransactions.filter(
    t => t.transactionDate >= payrollCycle.startDateStr && t.transactionDate <= payrollCycle.endDateStr
  );

  const prevCycleTransactions = allTransactions.filter(
    t => t.transactionDate >= prevPayrollCycle.startDateStr && t.transactionDate <= prevPayrollCycle.endDateStr
  );

  const cycleIncome = cycleTransactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const cycleExpense = cycleTransactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const prevCycleIncome = prevCycleTransactions
    .filter(t => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const prevCycleExpense = prevCycleTransactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const cycleNetFlow = cycleIncome - cycleExpense;
  const savingRate = calculateSavingRate(cycleIncome, cycleNetFlow);

  // 5. Effective income calculation
  // - Karyawan: pakai gaji dari settings (dengan prorata jika aktif)
  // - Mahasiswa/kiriman: pakai total pemasukan aktual dalam siklus bulan ini
  let effectiveIncome: number;
  if (isStudentMode) {
    // Uang yang sudah masuk bulan ini (kiriman, freelance, dll)
    effectiveIncome = cycleIncome;
  } else {
    effectiveIncome = userSettings?.salary || 0;
    if (userSettings?.salaryProrateEnabled && userSettings.startWorkDate) {
      const sDate = userSettings.startWorkDate;
      const [sy, sm] = sDate.split('-').map(Number);
      if (sm === targetBudgetMonth && sy === targetBudgetYear) {
        effectiveIncome = calculateProratedSalary(
          effectiveIncome,
          sDate,
          (userSettings.salaryProrateMethod as 'calendar_days' | 'working_days') || 'calendar_days'
        );
      }
    }
  }

  // 6. Expense by category for chart (active cycle distribution)
  const expenseByCategory = cycleTransactions
    .filter(t => t.type === 'expense')
    .reduce((acc, t) => {
      const catName = t.category?.name || 'Lainnya';
      acc[catName] = (acc[catName] || 0) + t.amount;
      return acc;
    }, {} as Record<string, number>);

  // 7. Budget with spending (spent during selected cycle)
  const budgetWithSpending = monthBudgets.map(budget => {
    const spent = cycleTransactions
      .filter(t => t.categoryId === budget.categoryId && t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);
    return {
      ...budget,
      spent,
      remaining: budget.amount - spent,
      percentage: budget.amount > 0 ? Math.round((spent / budget.amount) * 100) : 0,
    };
  });

  // 8. Recent transactions (top 6 inside selected cycle, or overall if active cycle has none yet)
  const recentTransactions = cycleTransactions.slice(0, 6);

  // 9. Food budget for daily widget (prefer active Makan/Makanan budget row so /budget edits stay in sync)
  const foodBudgetRow = budgetWithSpending.find(
    b => b.category?.name?.toLowerCase() === 'makan' || b.category?.name?.toLowerCase() === 'makanan'
  );
  const foodBudgetTotal = foodBudgetRow ? foodBudgetRow.amount : (userSettings?.foodBudget || 0);
  const foodSpent = cycleTransactions
    .filter(t => {
      const cat = t.category?.name?.toLowerCase();
      return t.type === 'expense' && (cat === 'makan' || cat === 'makanan');
    })
    .reduce((sum, t) => sum + t.amount, 0);

  const hasFoodInBudgets = Boolean(foodBudgetRow);
  const totalBudgetRemaining =
    budgetWithSpending.reduce((sum, b) => sum + b.remaining, 0) +
    (!hasFoodInBudgets && foodBudgetTotal > 0 ? foodBudgetTotal - foodSpent : 0);

  // 10. Pending installments in active cycle
  const pendingInstallments = activeDebts.flatMap(d =>
    (d?.installments || []).filter((i: any) =>
      i &&
      i.status === 'pending' &&
      i.dueDate >= payrollCycle.startDateStr &&
      i.dueDate <= payrollCycle.endDateStr
    )
  );

  const monthlyDebtAmount = pendingInstallments.reduce((sum: number, i: any) => sum + (i?.amount || 0), 0);
  const totalPendingDebtAmount = activeDebts
    .flatMap((d: any) => d?.installments || [])
    .filter((i: any) => i && i.status === 'pending')
    .reduce((sum: number, i: any) => sum + (i?.amount || 0), 0);

  // Pre-calculate last 6 months savings chart data
  // Includes real savings wallet mutations (e.g. transfers into Krom Bank + initialBalance)
  // plus external savingsTransactions (without linked cash transactionId) so chart matches totalSavings.
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const months: { month: number; year: number; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    let m = currentMonth - i;
    let y = currentYear;
    if (m <= 0) { m += 12; y -= 1; }
    months.push({ month: m, year: y, label: MONTH_NAMES[m - 1] });
  }

  const savingsWalletIdSet = new Set(savingsWallets.map((a: any) => a.id));
  const externalSavingsTxs = savingsGoalsList
    .flatMap((g: any) => g?.transactions || [])
    .filter((t: any) => t && !t.transactionId);

  const calcWalletSavingsDelta = (tx: any): number => {
    if (savingsWalletIdSet.size === 0) return 0;
    const isCustodyTx =
      (tx.name || '').startsWith('Terima Titipan:') ||
      (tx.name || '').startsWith('Kembalikan Titipan:') ||
      (tx.note || '').includes('[Titipan]');
    if (isCustodyTx) return 0;
    let delta = 0;
    if (tx.type === 'transfer') {
      if (tx.toAccountId && savingsWalletIdSet.has(tx.toAccountId)) delta += tx.amount;
      if (tx.accountId && savingsWalletIdSet.has(tx.accountId)) delta -= tx.amount;
    } else if (tx.accountId && savingsWalletIdSet.has(tx.accountId)) {
      if (tx.type === 'income') delta += tx.amount;
      else if (tx.type === 'expense') delta -= tx.amount;
    }
    return delta;
  };

  const firstChartDateStr = months.length > 0
    ? `${months[0].year}-${String(months[0].month).padStart(2, '0')}-01`
    : '9999-12-31';

  let cumulativeSavings = 0;
  if (savingsWalletIdSet.size > 0) {
    const initialTotal = savingsWallets.reduce((sum: number, a: any) => sum + (a.initialBalance || 0), 0);
    const priorWalletNet = allTransactions
      .filter((t: any) => t.transactionDate < firstChartDateStr)
      .reduce((sum: number, t: any) => sum + calcWalletSavingsDelta(t), 0);
    const priorExternal = externalSavingsTxs
      .filter((t: any) => t.transactionDate < firstChartDateStr)
      .reduce((sum: number, t: any) => sum + (t.amount || 0), 0);
    cumulativeSavings = initialTotal + priorWalletNet + priorExternal;
  } else {
    cumulativeSavings = savingsGoalsList
      .flatMap((g: any) => g?.transactions || [])
      .filter((t: any) => t && t.transactionDate < firstChartDateStr)
      .reduce((sum: number, t: any) => sum + (t?.amount || 0), 0);
  }

  const savingsChartData = months.map(({ month, year, label }) => {
    const sDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const eDate = `${year}-${String(month).padStart(2, '0')}-31`;

    let monthSavings = 0;
    if (savingsWalletIdSet.size > 0) {
      const walletMonthNet = allTransactions
        .filter((t: any) => t.transactionDate >= sDate && t.transactionDate <= eDate)
        .reduce((sum: number, t: any) => sum + calcWalletSavingsDelta(t), 0);
      const externalMonth = externalSavingsTxs
        .filter((t: any) => t.transactionDate >= sDate && t.transactionDate <= eDate)
        .reduce((sum: number, t: any) => sum + (t?.amount || 0), 0);
      monthSavings = walletMonthNet + externalMonth;
    } else {
      monthSavings = savingsGoalsList.flatMap((g: any) => g?.transactions || [])
        .filter((t: any) => t && t.transactionDate >= sDate && t.transactionDate <= eDate)
        .reduce((sum: number, t: any) => sum + (t?.amount || 0), 0);
    }

    cumulativeSavings += monthSavings;
    return { label, amount: Math.max(0, cumulativeSavings), monthly: monthSavings };
  });

  const remainingDaysInCycle = Math.max(1, payrollCycle.daysRemaining);
  const safeDailySpend = Math.max(0, Math.round(realAvailableBalance / remainingDaysInCycle));

  // Smart Reminder Strip computations (only shown on active cycle when urgent items exist)
  const jakartaNow = getJakartaNow();
  const todayStr = toDateString(jakartaNow);
  const plus7Date = new Date(jakartaNow.getFullYear(), jakartaNow.getMonth(), jakartaNow.getDate() + 7);
  const plus7Str = toDateString(plus7Date);
  const plus3Date = new Date(jakartaNow.getFullYear(), jakartaNow.getMonth(), jakartaNow.getDate() + 3);
  const plus3Str = toDateString(plus3Date);

  const urgentInstallments = activeDebts.flatMap((d: any) =>
    (d?.installments || []).filter((i: any) => i && i.status === 'pending' && i.dueDate <= plus7Str)
  );
  const dueRecurringCount = recurringList.filter((r: any) => {
    if (!r?.isActive) return false;
    const alreadyPosted = r.lastPostedMonth === currentMonth && r.lastPostedYear === currentYear;
    return !alreadyPosted && r.dueDay <= jakartaNow.getDate();
  }).length;
  const dueReceivablesCount = receivablesList.filter(
    (r: any) => r && r.status !== 'paid' && r.dueDate && r.dueDate <= plus3Str
  ).length;
  const currentYm = `${jakartaNow.getFullYear()}-${String(jakartaNow.getMonth() + 1).padStart(2, '0')}`;
  const daysInCurrMonth = new Date(jakartaNow.getFullYear(), jakartaNow.getMonth() + 1, 0).getDate();
  const dueInterestBanks = userAccounts.filter((acc: any) => {
    if (!acc || acc.type === 'cash' || acc.type === 'custody') return false;
    if ((acc.interestRate || 0) <= 0 || acc.interestPayoutFrequency === 'daily') return false;
    const rawDay = acc.interestPayoutDay ?? 1;
    const effDay = rawDay === 0 ? daysInCurrMonth : Math.min(rawDay, daysInCurrMonth);
    if (jakartaNow.getDate() < effDay) return false;
    const expectedName = `Bunga Tabungan: ${acc.name}`;
    const alreadyRecorded = allTransactions.some(
      (t: any) => t.name === expectedName && t.transactionDate.startsWith(currentYm)
    );
    return !alreadyRecorded;
  });
  const hasSmartReminders =
    !payrollCycle.isHistorical &&
    (urgentInstallments.length > 0 ||
      dueRecurringCount > 0 ||
      dueReceivablesCount > 0 ||
      dueInterestBanks.length > 0);

  return (
    <div className="space-y-2.5 sm:space-y-4 w-full max-w-full min-w-0 overflow-x-clip">
      {/* ═══════════ Compact Mobile-First Header ═══════════ */}
      <header className="flex items-center justify-between gap-2 min-w-0 reveal-up reveal-up-1">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="font-extrabold text-[15px] sm:text-xl text-zinc-900 dark:text-white tracking-tight truncate">
            Halo, {user?.name || 'Pengguna'}
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {payrollCycle.isHistorical
              ? `Riwayat (${payrollCycle.totalDays}h)`
              : isStudentMode
              ? `Bulanan · ${payrollCycle.daysRemaining}h lagi`
              : `Siklus Tgl ${salaryDate} · ${payrollCycle.daysRemaining}h lagi`}
          </span>
        </div>

        {/* Setup Button */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <OnboardingModal
            initialSalary={userSettings?.salary || 0}
            initialSalaryDate={salaryDate}
            initialName={user?.name || ''}
            hasTransactions={allTransactions.length > 0}
            isStudentMode={isStudentMode}
          />
        </div>
      </header>

      {/* ═══════════ Pemilih Siklus (Bottom Sheet Mobile Picker) ═══════════ */}
      <div className="reveal-up reveal-up-1">
        <CycleSelector
          cycles={recentCycles}
          currentOffset={cycleOffset}
          salaryDate={salaryDate}
          isStudentMode={isStudentMode}
        />
      </div>

      {/* ═══════════ Panduan Memulai (hilang otomatis jika semua langkah selesai) ═══════════ */}
      {!payrollCycle.isHistorical && (
        <div className="reveal-up reveal-up-2">
          <OnboardingChecklist
            hasSalary={(userSettings?.salary || 0) > 0}
            hasTransaction={allTransactions.length > 0}
            hasSavingsGoal={savingsGoalsList.length > 0}
          />
        </div>
      )}

      {/* ═══════════ Smart Reminder Strip (Hanya muncul bila ada item mendesak) ═══════════ */}
      {hasSmartReminders && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 reveal-up reveal-up-2">
          {urgentInstallments.length > 0 && (
            <Link
              href="/debts"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-[11px] font-bold whitespace-nowrap hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors flex-shrink-0"
            >
              <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{urgentInstallments.length} cicilan jatuh tempo ≤7 hari</span>
              <ChevronRight className="w-3 h-3 opacity-70" />
            </Link>
          )}
          {dueRecurringCount > 0 && (
            <Link
              href="/transactions?tab=recurring"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 text-blue-800 dark:text-blue-300 text-[11px] font-bold whitespace-nowrap hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors flex-shrink-0"
            >
              <Repeat className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{dueRecurringCount} tagihan berulang jatuh tempo</span>
              <ChevronRight className="w-3 h-3 opacity-70" />
            </Link>
          )}
          {dueReceivablesCount > 0 && (
            <Link
              href="/debts?tab=receivables"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 text-rose-800 dark:text-rose-300 text-[11px] font-bold whitespace-nowrap hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors flex-shrink-0"
            >
              <HandCoins className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>{dueReceivablesCount} piutang mendekati / lewat tenggat</span>
              <ChevronRight className="w-3 h-3 opacity-70" />
            </Link>
          )}
          {dueInterestBanks.map((acc: any) => (
            <Link
              key={acc.id}
              href={`/interest?bank=${acc.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors flex-shrink-0"
            >
              <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Bunga {acc.name} siap dicatat</span>
              <ChevronRight className="w-3 h-3 opacity-70" />
            </Link>
          ))}
        </div>
      )}

      {/* ═══════════ 3-Tab Mobile-First Dashboard ═══════════ */}
      <DashboardTabsClient
        isHistorical={Boolean(payrollCycle.isHistorical)}
        cycleLabel={payrollCycle.label}
        txCount={cycleTransactions.length}
        summaryContent={
          <div className="space-y-4">
            {/* 1. Saldo Utama + DANA-Style Quick Actions */}
            <DashboardSummary
              balance={realAvailableBalance}
              totalIncome={cycleIncome}
              totalExpense={cycleExpense}
              totalSavings={totalSavings}
              savingRate={savingRate}
              effectiveIncome={effectiveIncome}
              cycleLabel={payrollCycle.label}
              isHistorical={payrollCycle.isHistorical}
              budgetRemainingTotal={totalBudgetRemaining}
              safeDailySpend={safeDailySpend}
              daysRemaining={payrollCycle.daysRemaining}
              heldFundsTotal={heldFundsTotal}
              physicalOperationalBalance={physicalOperationalBalance}
            />

            {/* 2. Dompet & Rekening (2-Column Grid di HP + Ketuk untuk Mutasi Saldo) */}
            <WalletCards
              accounts={userAccounts}
              transactions={allTransactions}
              categories={userCategories}
              cycles={recentCycles}
              currentCycleOffset={cycleOffset}
              heldByAccount={heldByAccountId}
              custodyCardBalance={heldFundsTotal}
            />

            {/* 3. Jatah Makan Harian */}
            <DailyBudget
              foodBudgetTotal={foodBudgetTotal}
              foodSpent={foodSpent}
              salaryDate={salaryDate}
              isStudentMode={isStudentMode}
              cycleOffset={cycleOffset}
            />

            {/* 4. Transaksi Terbaru di Siklus Ini */}
            <section className="space-y-2 w-full min-w-0">
              <SectionHeader
                title="Transaksi Terakhir"
                href="/transactions"
                linkLabel="Lihat Semua"
              />
              <RecentTransactions transactions={recentTransactions} />
            </section>
          </div>
        }
        cycleContent={
          <div className="space-y-4">
            {/* Evaluasi Lengkap Siklus: Uang Sisa, Sisa Pos Budget, Vs Siklus Lalu, & Filter Transaksi */}
            <CycleHistoryRecap
              cycleLabel={payrollCycle.label}
              cycleEndDateStr={payrollCycle.endDateStr}
              isHistorical={Boolean(payrollCycle.isHistorical)}
              cycleIncome={cycleIncome}
              cycleExpense={cycleExpense}
              effectiveIncome={effectiveIncome}
              prevCycleLabel={prevPayrollCycle.label}
              prevCycleIncome={prevCycleIncome}
              prevCycleExpense={prevCycleExpense}
              budgets={budgetWithSpending}
              foodBudgetTotal={foodBudgetTotal}
              foodSpent={foodSpent}
              transactions={cycleTransactions}
              accounts={userAccounts}
              categories={userCategories}
              savingsGoals={savingsGoalsList}
            />

            {/* Cicilan Jatuh Tempo di Siklus Ini */}
            {pendingInstallments.length > 0 && (
              <section className="space-y-2.5 w-full min-w-0">
                <SectionHeader title="Cicilan Siklus Ini" desc="Tagihan jatuh tempo" href="/debts" linkLabel="Kelola" />
                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-amber-300 dark:border-amber-800 shadow-[0_1px_4px_rgba(0,0,0,0.03)] overflow-hidden transition-colors">
                  {pendingInstallments.map((inst: any, i: number) => (
                    <div key={inst.id} className={`flex items-center justify-between px-4 py-3 ${i > 0 ? 'border-t border-zinc-100 dark:border-zinc-800' : ''}`}>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                          <Calendar className="w-4 h-4" strokeWidth={2} />
                        </div>
                        <div>
                          <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-white">Cicilan ke-{inst.installmentNumber}</p>
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">Jatuh tempo: {inst.dueDate}</p>
                        </div>
                      </div>
                      <MaskedAmount
                        amount={inst.amount}
                        className="font-bold text-xs sm:text-sm tabular-nums text-amber-600 dark:text-amber-400"
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        }
        analyticsContent={
          <div className="space-y-4">
            {/* 1. Skor Kesehatan & Prediksi Saldo */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 w-full min-w-0">
              <FinancialHealthScore
                savingRate={savingRate}
                totalIncome={cycleIncome}
                totalExpense={cycleExpense}
                monthlyDebtAmount={monthlyDebtAmount}
                budgets={budgetWithSpending}
                balance={payrollCycle.isHistorical ? cycleNetFlow : realAvailableBalance}
                daysRemaining={payrollCycle.daysRemaining}
              />
              <ForecastCard
                balance={payrollCycle.isHistorical ? cycleNetFlow : realAvailableBalance}
                totalExpense={cycleExpense}
                effectiveIncome={effectiveIncome}
                elapsedDays={payrollCycle.elapsedDays}
                daysRemaining={payrollCycle.daysRemaining}
                salaryDate={salaryDate}
                isStudentMode={isStudentMode}
              />
            </div>

            {/* 2. Kalender Disiplin Harian & Streak Sesuai Target */}
            <CycleCalendarHeatmap
              startDateStr={payrollCycle.startDateStr}
              endDateStr={payrollCycle.endDateStr}
              cycleLabel={payrollCycle.label}
              transactions={cycleTransactions}
              dailyIdealBudget={(() => {
                const totalAllocatedBudget =
                  budgetWithSpending.reduce((sum, b) => sum + b.amount, 0) +
                  (!hasFoodInBudgets && foodBudgetTotal > 0 ? foodBudgetTotal : 0);
                if (totalAllocatedBudget > 0 && payrollCycle.totalDays > 0) {
                  return Math.round(totalAllocatedBudget / payrollCycle.totalDays);
                }
                if (payrollCycle.totalDays > 0 && effectiveIncome > 0) {
                  return Math.round((effectiveIncome * 0.7) / payrollCycle.totalDays);
                }
                return 100000;
              })()}
            />

            {/* 3. Kekayaan Bersih */}
            <NetWorthCard
              totalSavings={totalSavings}
              currentBalance={realAvailableBalance}
              totalPendingDebt={totalPendingDebtAmount}
              totalHeldFunds={heldFundsTotal}
            />

            {/* 3. Grafik Pengeluaran & Tabungan */}
            <DashboardCharts
              expenseByCategory={expenseByCategory}
              totalExpense={cycleExpense}
              savingsChartData={savingsChartData}
            />

            {/* 4. Target Tabungan */}
            {savingsGoalsList.length > 0 && (
              <section className="space-y-2.5 w-full min-w-0">
                <SectionHeader title="Target Tabungan" desc="Progres simpanan dana" href="/savings" linkLabel="Lihat Semua" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-w-0">
                  {savingsGoalsList.slice(0, 2).map(goal => (
                    <SavingsGoalCard key={goal.id} goal={goal} />
                  ))}
                </div>
              </section>
            )}

            {/* 5. Insight & Evaluasi Finansial */}
            <InsightCard
              totalIncome={cycleIncome}
              totalExpense={cycleExpense}
              budgets={budgetWithSpending}
              effectiveIncome={effectiveIncome}
              foodSpent={foodSpent}
              foodBudgetTotal={foodBudgetTotal}
              month={currentMonth}
              year={currentYear}
              pendingInstallmentsCount={pendingInstallments.length}
            />
          </div>
        }
      />

      {/* Footer */}
      <footer className="pt-4 pb-2 border-t border-zinc-200/40 dark:border-zinc-800/40 flex items-center justify-between text-[11px] text-zinc-400 dark:text-zinc-600">
        <p>My Budget · {isStudentMode ? 'Bulanan' : `Siklus ${salaryDate}`}</p>
        <p>Privat &amp; Aman</p>
      </footer>
    </div>
  );
}

/* ─── Section Header Component (premium) ─── */
function SectionHeader({
  title,
  desc,
  href,
  linkLabel,
}: {
  title: string;
  desc?: string;
  href: string;
  linkLabel: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="space-y-0.5">
        <h2 className="font-bold text-[15.5px] sm:text-[17px] text-zinc-900 dark:text-white leading-tight tracking-[-0.025em]">
          {title}
        </h2>
        {desc && (
          <p className="text-[11.5px] text-zinc-400 dark:text-zinc-500">{desc}</p>
        )}
      </div>
      <Link
        href={href}
        className="group press flex-shrink-0 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-all duration-300 ease-out whitespace-nowrap"
      >
        <span>{linkLabel}</span>
        <span className="w-5 h-5 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center flex-shrink-0 group-hover:bg-zinc-900 dark:group-hover:bg-white group-hover:text-white dark:group-hover:text-zinc-900 transition-all duration-300 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-px">
          <ChevronRight className="w-3 h-3" strokeWidth={2.5} />
        </span>
      </Link>
    </div>
  );
}
