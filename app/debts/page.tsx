export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { DebtTrackerClient } from '@/components/DebtTrackerClient';
import { getUserId } from '@/lib/auth';
import { getAccounts } from '@/actions/accounts';
import { getReceivables } from '@/actions/receivables';
import { getCustodyFunds } from '@/actions/custody';

export default async function DebtsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const userId = await getUserId();
  const [debts, accountsRes, receivablesRes, custodyRes] = await Promise.all([
    db.query.debts.findMany({
      where: (d, { eq: eqFn }) => eqFn(d.userId, userId),
      with: { installments: { orderBy: (i, { asc }) => asc(i.installmentNumber) } },
    }),
    getAccounts(),
    getReceivables(),
    getCustodyFunds(),
  ]);

  const initialTab =
    params?.tab === 'receivables'
      ? 'receivables'
      : params?.tab === 'custody'
      ? 'custody'
      : 'debts';

  return (
    <DebtTrackerClient
      debts={debts}
      accounts={accountsRes.data || []}
      receivables={receivablesRes.data || []}
      custodyFunds={custodyRes.data || []}
      initialTab={initialTab}
    />
  );
}
