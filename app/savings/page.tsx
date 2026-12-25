export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { SavingsClient } from '@/components/SavingsClient';
import { getUserId } from '@/lib/auth';
import { getAccounts } from '@/actions/accounts';
import { getCustodyFunds } from '@/actions/custody';

export default async function SavingsPage() {
  const userId = await getUserId();
  const [goals, accountsRes, custodyRes] = await Promise.all([
    db.query.savingsGoals.findMany({
      where: (g, { eq: eqFn }) => eqFn(g.userId, userId),
      with: { transactions: { orderBy: (t, { desc }) => desc(t.transactionDate) } },
    }),
    getAccounts(),
    getCustodyFunds(),
  ]);

  const accounts = accountsRes.data || [];
  const savingsWalletIds = accounts.filter(a => a.type === 'savings').map(a => a.id);
  const savingsWalletIdSet = new Set(savingsWalletIds);
  const heldInSavings = (custodyRes.data || [])
    .filter((c: any) => c && c.status !== 'returned' && c.accountId && savingsWalletIdSet.has(c.accountId))
    .reduce((sum: number, c: any) => sum + Math.max(0, (c.totalAmount || 0) - (c.returnedAmount || 0)), 0);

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
    // Push wallet filter directly to PostgreSQL instead of streaming all lifetime transactions
    walletHistory = await db.query.transactions.findMany({
      where: (t, { and, eq: eqFn, or, inArray }) =>
        and(
          eqFn(t.userId, userId),
          or(inArray(t.accountId, savingsWalletIds), inArray(t.toAccountId, savingsWalletIds))
        ),
      with: {
        account: { columns: { id: true, name: true, type: true } },
        toAccount: { columns: { id: true, name: true, type: true } },
      },
      orderBy: (t, { desc }) => [desc(t.transactionDate), desc(t.createdAt)],
    });
  }

  return (
    <SavingsClient
      goals={goals}
      accounts={accounts}
      walletHistory={walletHistory}
      heldInSavings={heldInSavings}
    />
  );
}
