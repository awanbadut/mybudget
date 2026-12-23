export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { SavingsClient } from '@/components/SavingsClient';
import { getUserId } from '@/lib/auth';
import { getAccounts } from '@/actions/accounts';

export default async function SavingsPage() {
  const userId = await getUserId();
  const [goals, accountsRes] = await Promise.all([
    db.query.savingsGoals.findMany({
      where: (g, { eq: eqFn }) => eqFn(g.userId, userId),
      with: { transactions: { orderBy: (t, { desc }) => desc(t.transactionDate) } },
    }),
    getAccounts(),
  ]);

  const accounts = accountsRes.data || [];
  const savingsWalletIds = accounts.filter(a => a.type === 'savings').map(a => a.id);

  let walletHistory: Array<{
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
  }> = [];

  if (savingsWalletIds.length > 0) {
    const idSet = new Set(savingsWalletIds);
    const allUserTx = await db.query.transactions.findMany({
      where: (t, { eq: eqFn }) => eqFn(t.userId, userId),
      with: {
        account: { columns: { id: true, name: true, type: true } },
        toAccount: { columns: { id: true, name: true, type: true } },
      },
      orderBy: (t, { desc }) => [desc(t.transactionDate), desc(t.createdAt)],
    });

    walletHistory = allUserTx.filter(
      t => (t.accountId && idSet.has(t.accountId)) || (t.toAccountId && idSet.has(t.toAccountId))
    );
  }

  return <SavingsClient goals={goals} accounts={accounts} walletHistory={walletHistory} />;
}
