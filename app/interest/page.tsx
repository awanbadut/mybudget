export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { getUserId } from '@/lib/auth';
import { getAccounts } from '@/actions/accounts';
import { InterestHubClient } from '@/components/InterestHubClient';

export default async function InterestPage({
  searchParams,
}: {
  searchParams?: Promise<{ bank?: string; tab?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const userId = await getUserId();

  const [accountsRes, allTx, goals] = await Promise.all([
    getAccounts(),
    db.query.transactions.findMany({
      where: (t, { eq: eqFn }) => eqFn(t.userId, userId),
      with: {
        account: { columns: { id: true, name: true, type: true } },
      },
      orderBy: (t, { desc }) => [desc(t.transactionDate), desc(t.createdAt)],
    }),
    db.query.savingsGoals.findMany({
      where: (g, { eq: eqFn }) => eqFn(g.userId, userId),
      columns: { id: true, name: true, currentAmount: true, targetAmount: true },
    }),
  ]);

  const accounts = accountsRes.data || [];

  // Filter historical interest & bank admin fee transactions
  const bankEvents = allTx
    .filter((tx) => {
      const nameLower = (tx.name || '').toLowerCase();
      const noteLower = (tx.note || '').toLowerCase();
      const isInterest =
        nameLower.startsWith('bunga tabungan:') ||
        nameLower.startsWith('bunga bank:') ||
        (tx.type === 'income' && (nameLower.includes('bunga') || noteLower.includes('bunga / bagi hasil')));
      const isAdminFee =
        nameLower.startsWith('biaya admin bank:') ||
        (tx.type === 'expense' && (nameLower.includes('biaya admin') || noteLower.includes('biaya admin bulanan')));
      return isInterest || isAdminFee;
    })
    .map((tx) => {
      const nameLower = (tx.name || '').toLowerCase();
      const kind: 'interest' | 'admin_fee' =
        nameLower.startsWith('biaya admin') || tx.type === 'expense' ? 'admin_fee' : 'interest';
      return {
        id: tx.id,
        kind,
        name: tx.name,
        amount: tx.amount,
        transactionDate: tx.transactionDate,
        note: tx.note,
        accountId: tx.accountId,
        accountName: tx.account?.name || 'Rekening',
      };
    });

  const initialTab =
    params?.tab === 'projection'
      ? 'projection'
      : params?.tab === 'history'
      ? 'history'
      : 'banks';

  return (
    <InterestHubClient
      accounts={accounts}
      bankEvents={bankEvents}
      goalsCount={goals.length}
      primaryGoalId={goals.length === 1 ? goals[0].id : null}
      initialBankId={params?.bank || null}
      initialTab={initialTab}
    />
  );
}
