export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { getUserId } from '@/lib/auth';
import { getAccounts } from '@/actions/accounts';
import { getCustodyFunds } from '@/actions/custody';
import { InterestHubClient } from '@/components/InterestHubClient';

export default async function InterestPage({
  searchParams,
}: {
  searchParams?: Promise<{ bank?: string; tab?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const userId = await getUserId();

  const [accountsRes, matchingTx, goals, custodyRes] = await Promise.all([
    getAccounts(),
    // Push filter into PostgreSQL via ILIKE instead of streaming every user transaction
    db.query.transactions.findMany({
      where: (t, { and, eq: eqFn, or, ilike }) =>
        and(
          eqFn(t.userId, userId),
          or(
            ilike(t.name, '%bunga%'),
            ilike(t.name, '%biaya admin%'),
            ilike(t.note, '%bunga / bagi hasil%'),
            ilike(t.note, '%biaya admin bulanan%')
          )
        ),
      with: {
        account: { columns: { id: true, name: true, type: true } },
      },
      orderBy: (t, { desc }) => [desc(t.transactionDate), desc(t.createdAt)],
    }),
    db.query.savingsGoals.findMany({
      where: (g, { eq: eqFn }) => eqFn(g.userId, userId),
      columns: { id: true, name: true, currentAmount: true, targetAmount: true },
    }),
    getCustodyFunds(),
  ]);

  const accounts = accountsRes.data || [];

  const heldByAccount: Record<string, number> = {};
  for (const c of custodyRes.data || []) {
    if (!c || c.status === 'returned' || !c.accountId) continue;
    const rem = Math.max(0, (c.totalAmount || 0) - (c.returnedAmount || 0));
    if (rem > 0) heldByAccount[c.accountId] = (heldByAccount[c.accountId] || 0) + rem;
  }

  // Filter historical interest & bank admin fee transactions
  const bankEvents = matchingTx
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
      heldByAccount={heldByAccount}
      goalsCount={goals.length}
      primaryGoalId={goals.length === 1 ? goals[0].id : null}
      initialBankId={params?.bank || null}
      initialTab={initialTab}
    />
  );
}
