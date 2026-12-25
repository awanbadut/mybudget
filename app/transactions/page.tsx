export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { TransactionListClient } from '@/components/TransactionListClient';
import { getUserId } from '@/lib/auth';
import { getRecurringTransactions } from '@/actions/recurring';
import { getCurrentMonth, getCycleByOffset, getRecentCycles } from '@/lib/dates';
import { getOrInitializeBudgets } from '@/lib/budget-utils';
import { getAccounts } from '@/actions/accounts';

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; action?: string; name?: string; amount?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const userId = await getUserId();
  const { month: currentMonth, year: currentYear } = getCurrentMonth();

  const [allCategories, allTransactions, recurringRes, accountsRes, userSettings] = await Promise.all([
    db.query.categories.findMany({
      where: (c, { eq: eqFn }) => eqFn(c.userId, userId),
    }),
    db.query.transactions.findMany({
      where: (t, { eq: eqFn }) => eqFn(t.userId, userId),
      with: {
        category: true,
        account: true,
        toAccount: true,
      },
      orderBy: (t, { desc }) => [desc(t.transactionDate), desc(t.createdAt)],
    }),
    getRecurringTransactions(),
    getAccounts(),
    db.query.settings.findFirst({
      where: (s, { eq: eqFn }) => eqFn(s.userId, userId),
    }),
  ]);

  const salary = userSettings?.salary || 0;
  const salaryDate = userSettings?.salaryDate || 25;
  const isStudentMode = salary === 0;
  const activeCycle = getCycleByOffset(salaryDate, isStudentMode, 0);
  const cycles = getRecentCycles(salaryDate, isStudentMode, 12).map(c => ({
    offset: c.offset || 0,
    label: c.label,
    startDateStr: c.startDateStr,
    endDateStr: c.endDateStr,
    isHistorical: c.isHistorical,
  }));

  // Active cycle budgets for real-time Live Budget Guard inside Transaction modal
  const targetBudgetMonth = activeCycle.budgetMonth || currentMonth;
  const targetBudgetYear = activeCycle.budgetYear || currentYear;
  const activeBudgets = await getOrInitializeBudgets(userId, targetBudgetMonth, targetBudgetYear);

  const cycleBudgets = activeBudgets.map((b) => {
    const spent = allTransactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.categoryId === b.categoryId &&
          t.transactionDate >= activeCycle.startDateStr &&
          t.transactionDate <= activeCycle.endDateStr
      )
      .reduce((sum, t) => sum + t.amount, 0);
    return {
      categoryId: b.categoryId,
      categoryName: b.category?.name || 'Kategori',
      budgetAmount: b.amount,
      spent,
    };
  });

  return (
    <TransactionListClient
      transactions={allTransactions}
      categories={allCategories}
      accounts={accountsRes.data || []}
      recurringList={recurringRes.data || []}
      cycles={cycles}
      cycleBudgets={cycleBudgets}
      currentMonth={currentMonth}
      currentYear={currentYear}
      initialType={(params.type as 'income' | 'expense' | 'transfer') || undefined}
      initialName={params.name || ''}
      initialAmount={params.amount || ''}
      initialSubTab={params.tab === 'recurring' ? 'recurring' : 'ledger'}
      openForm={params.action === 'new' || Boolean(params.name)}
      smartInputEnabled={Boolean(userSettings?.smartInputEnabled)}
    />
  );
}
