import { db } from '@/db';
import { savingsGoals } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';

/**
 * Automatically syncs the user's primary savings goal `currentAmount` with their
 * dedicated savings wallet balance (e.g., Krom Bank) whenever a transaction
 * touches a `type = 'savings'` wallet. Safe no-op when user has 0 or >1 goals.
 */
export async function syncPrimaryGoalWithSavingsWallet(userId: string) {
  try {
    const [savWallets, goals] = await Promise.all([
      db.query.accounts.findMany({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.userId, userId), eFn(a.type, 'savings')),
        columns: { id: true, initialBalance: true },
      }),
      db.query.savingsGoals.findMany({
        where: (g, { eq: eFn }) => eFn(g.userId, userId),
        columns: { id: true, currentAmount: true },
      }),
    ]);

    if (savWallets.length === 0 || goals.length !== 1) return;

    let totalBalance = 0;
    for (const w of savWallets) {
      const agg: any = await db.execute(sql`
        SELECT
          COALESCE(SUM(CASE
            WHEN account_id = ${w.id} AND type = 'income' THEN amount
            WHEN account_id = ${w.id} AND type IN ('expense', 'transfer') THEN -amount
            WHEN to_account_id = ${w.id} AND type = 'transfer' THEN amount
            ELSE 0
          END), 0)::text AS net_delta
        FROM transactions
        WHERE user_id = ${userId} AND (account_id = ${w.id} OR to_account_id = ${w.id})
      `);
      const rows = agg?.rows || (Array.isArray(agg) ? agg : []);
      const delta = Number(rows[0]?.net_delta || 0);
      totalBalance += (w.initialBalance || 0) + delta;
    }

    // Subtract any active custody funds (uang titipan) parked inside savings wallets
    try {
      const savIds = savWallets.map((w) => w.id);
      const activeCustody = await db.query.custodyFunds.findMany({
        where: (c, { and: aFn, eq: eFn, ne, inArray }) =>
          aFn(eFn(c.userId, userId), ne(c.status, 'returned'), inArray(c.accountId, savIds)),
        columns: { totalAmount: true, returnedAmount: true },
      });
      const heldInSavings = activeCustody.reduce(
        (sum, c) => sum + Math.max(0, (c.totalAmount || 0) - (c.returnedAmount || 0)),
        0
      );
      totalBalance -= heldInSavings;
    } catch {
      // Ignore if custody_funds table does not exist yet
    }

    const syncedAmount = Math.max(0, totalBalance);
    if (goals[0].currentAmount !== syncedAmount) {
      await db
        .update(savingsGoals)
        .set({ currentAmount: syncedAmount, updatedAt: new Date() })
        .where(eq(savingsGoals.id, goals[0].id));
    }
  } catch (err) {
    console.warn('[syncPrimaryGoalWithSavingsWallet] Non-fatal error:', err);
  }
}
