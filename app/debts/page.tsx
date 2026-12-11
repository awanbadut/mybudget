export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { DebtTrackerClient } from '@/components/DebtTrackerClient';
import { getUserId } from '@/lib/auth';
import { getAccounts } from '@/actions/accounts';
import { getReceivables } from '@/actions/receivables';

export default async function DebtsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const userId = await getUserId();
  const [debts, accountsRes, receivablesRes] = await Promise.all([
    db.query.debts.findMany({
      where: (d, { eq: eqFn }) => eqFn(d.userId, userId),
      with: { installments: { orderBy: (i, { asc }) => asc(i.installmentNumber) } },
    }),
    getAccounts(),
    getReceivables(),
  ]);

  return (
    <DebtTrackerClient
      debts={debts}
      accounts={accountsRes.data || []}
      receivables={receivablesRes.data || []}
      initialTab={params?.tab === 'receivables' ? 'receivables' : 'debts'}
    />
  );
}
