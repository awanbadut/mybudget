'use server';

import { db } from '@/db';
import { savingsGoals, savingsTransactions, transactions, categories, accounts } from '@/db/schema';
import { SavingsGoalSchema, SavingsTransactionSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { getAccounts } from '@/actions/accounts';
import { eq, and, ne, inArray, asc } from 'drizzle-orm';

/**
 * Internal-only helper (NOT exported as a Server Action) that ensures the user has a 'Tabungan' category.
 * Does NOT hijack wallets, rewrite transactions, or silently overwrite goal balances.
 */
async function ensureSavingsCategoryInternal(userId: string) {
  try {
    let savingsCat = await db.query.categories.findFirst({
      where: (c, { and: a, eq: e }) => a(e(c.userId, userId), e(c.name, 'Tabungan'), e(c.type, 'expense')),
    });

    if (!savingsCat) {
      const [inserted] = await db.insert(categories).values({
        userId,
        name: 'Tabungan',
        type: 'expense',
        color: '#10b981',
        icon: 'PiggyBank',
      }).returning();
      savingsCat = inserted;
    }

    return savingsCat ?? null;
  } catch (err) {
    console.warn('[ensureSavingsCategoryInternal] Non-fatal error:', err);
    return null;
  }
}

export async function repairSavingsCategoryAction() {
  try {
    const userId = await getUserId();
    const cat = await ensureSavingsCategoryInternal(userId);
    if (!cat) {
      return { success: false, error: 'Gagal memastikan kategori tabungan.' };
    }
    safeRevalidate('/budget');
    safeRevalidate('/');
    safeRevalidate('/savings');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true, categoryId: cat.id };
  } catch (err) {
    console.error('repairSavingsCategoryAction error:', err);
    return { success: false, error: 'Gagal memperbaiki kategori tabungan.' };
  }
}

export async function createSavingsGoal(data: unknown) {
  try {
    const validated = SavingsGoalSchema.parse(data);
    const userId = await getUserId();
    const [goal] = await db.insert(savingsGoals).values({ userId, ...validated }).returning();
    safeRevalidate('/savings');
    safeRevalidate('/');
    return { success: true, data: goal };
  } catch (error) {
    console.error('createSavingsGoal error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function updateSavingsGoal(id: string, data: unknown) {
  try {
    const validated = SavingsGoalSchema.parse(data);
    const userId = await getUserId();
    await db.update(savingsGoals)
      .set({ ...validated, updatedAt: new Date() })
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)));
    safeRevalidate('/savings');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('updateSavingsGoal error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function deleteSavingsGoal(id: string) {
  try {
    const userId = await getUserId();
    const goal = await db.query.savingsGoals.findFirst({
      where: (g, { and: a, eq: e }) => a(e(g.id, id), e(g.userId, userId)),
      with: { transactions: true },
    });
    if (!goal) {
      return { success: false, error: 'Target tabungan tidak ditemukan.' };
    }

    // Refund / clean up linked cash-ledger transactions so money does not vanish from wallets
    const linkedTxIds = (goal.transactions || [])
      .map(st => st.transactionId)
      .filter((txId): txId is string => Boolean(txId));

    if (linkedTxIds.length > 0) {
      await db.delete(transactions).where(
        and(eq(transactions.userId, userId), inArray(transactions.id, linkedTxIds))
      );
    }

    await db.delete(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)));

    safeRevalidate('/savings');
    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true };
  } catch (error) {
    console.error('deleteSavingsGoal error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function addSavings(data: unknown) {
  try {
    const validated = SavingsTransactionSchema.parse(data);
    const userId = await getUserId();

    // Verify the goal belongs to user
    const goal = await db.query.savingsGoals.findFirst({
      where: (g, { and: andFn, eq: eqFn }) => andFn(
        eqFn(g.id, validated.savingsGoalId),
        eqFn(g.userId, userId)
      ),
    });

    if (!goal) {
      return { success: false, error: 'Target tabungan tidak ditemukan.' };
    }

    // Load user accounts & verify ownership if accountId supplied
    const userAccs = await db.query.accounts.findMany({
      where: (a, { eq: e }) => e(a.userId, userId),
    });
    const savingsAcc = userAccs.find(a => a.type === 'savings');

    if (validated.accountId) {
      const selectedAcc = userAccs.find(a => a.id === validated.accountId);
      if (!selectedAcc) {
        return { success: false, error: 'Dompet sumber tidak valid atau bukan milik akun ini.' };
      }
      if (validated.deductFromCash && selectedAcc.type === 'savings') {
        return {
          success: false,
          error: 'Pilih dompet kas operasional sebagai sumber setoran (uang di dompet tabungan sudah termasuk tabungan).',
        };
      }
    }

    let linkedCashTxId: string | null = null;

    // If deductFromCash is true, record matching asset transfer in cash ledger
    if (validated.deductFromCash) {
      const savingsCat = await ensureSavingsCategoryInternal(userId);
      const sourceAccountId =
        validated.accountId ||
        userAccs.find(a => a.type !== 'savings' && a.isDefault)?.id ||
        userAccs.find(a => a.type !== 'savings')?.id ||
        null;

      const [cashTx] = await db.insert(transactions).values({
        userId,
        categoryId: savingsCat?.id || null,
        accountId: sourceAccountId,
        toAccountId: savingsAcc ? savingsAcc.id : null,
        type: 'transfer',
        name: `Setor Tabungan: ${goal.name}`,
        amount: validated.amount,
        transactionDate: validated.transactionDate,
        note: validated.note ? `[Tabungan] ${validated.note}` : `[Alokasi ke target: ${goal.name}]`,
      }).returning();

      linkedCashTxId = cashTx.id;
    }

    await db.insert(savingsTransactions).values({
      savingsGoalId: validated.savingsGoalId,
      amount: validated.amount,
      transactionDate: validated.transactionDate,
      note: validated.note,
      accountId: validated.deductFromCash ? (validated.accountId || null) : null,
      transactionId: linkedCashTxId,
    });

    // Update current amount
    await db.update(savingsGoals)
      .set({
        currentAmount: goal.currentAmount + validated.amount,
        updatedAt: new Date(),
      })
      .where(eq(savingsGoals.id, validated.savingsGoalId));

    safeRevalidate('/savings');
    safeRevalidate('/');
    safeRevalidate('/budget');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true };
  } catch (error) {
    console.error('addSavings error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function deleteSavingsTransaction(id: string, goalId: string) {
  try {
    const userId = await getUserId();

    // Verify goal belongs to user
    const goal = await db.query.savingsGoals.findFirst({
      where: (g, { and: a, eq: e }) => a(e(g.id, goalId), e(g.userId, userId)),
    });
    if (!goal) return { success: false, error: 'Target tabungan tidak ditemukan.' };

    // Verify the savings transaction belongs to THIS goal (prevents IDOR)
    const tx = await db.query.savingsTransactions.findFirst({
      where: (t, { and: a, eq: e }) => a(e(t.id, id), e(t.savingsGoalId, goalId)),
    });
    if (!tx) return { success: false, error: 'Setoran tidak ditemukan.' };

    // If there is a linked cash transfer transaction, delete it to refund the wallet balance
    if (tx.transactionId) {
      await db.delete(transactions)
        .where(and(eq(transactions.id, tx.transactionId), eq(transactions.userId, userId)));
    }

    // Delete savings transaction scoped to goalId
    await db.delete(savingsTransactions).where(
      and(eq(savingsTransactions.id, id), eq(savingsTransactions.savingsGoalId, goalId))
    );

    // Update currentAmount
    const newAmount = Math.max(0, goal.currentAmount - tx.amount);
    await db.update(savingsGoals)
      .set({ currentAmount: newAmount, updatedAt: new Date() })
      .where(eq(savingsGoals.id, goalId));

    safeRevalidate('/savings');
    safeRevalidate('/');
    safeRevalidate('/budget');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true };
  } catch (error) {
    console.error('deleteSavingsTransaction error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function syncSavingsWithWallet(accountId: string) {
  try {
    const userId = await getUserId();

    const targetAcc = await db.query.accounts.findFirst({
      where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId), eFn(a.userId, userId)),
    });

    if (!targetAcc) {
      return { success: false, error: 'Dompet tidak ditemukan.' };
    }

    // Revert any OTHER previously-marked savings wallet back to operational 'bank' so only 1 wallet is designated as savings
    await db.update(accounts)
      .set({
        type: 'bank',
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.userId, userId), eq(accounts.type, 'savings'), ne(accounts.id, accountId)));

    // Set this account as the dedicated savings wallet
    await db.update(accounts)
      .set({
        type: 'savings',
        icon: 'PiggyBank',
        color: '#10b981',
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

    await ensureSavingsCategoryInternal(userId);

    // Get live balance of this savings wallet
    const accsRes = await getAccounts();
    const liveSavingsAcc = accsRes.data.find(a => a.id === accountId);
    const walletBalance = Math.max(0, liveSavingsAcc?.balance || 0);

    // Sync user's savings goals deterministically (ordered by createdAt)
    const userGoals = await db.query.savingsGoals.findMany({
      where: (g, { eq: eFn }) => eFn(g.userId, userId),
      orderBy: (g) => [asc(g.createdAt)],
    });

    if (userGoals.length === 0) {
      await db.insert(savingsGoals).values({
        userId,
        name: targetAcc.name || 'Tabungan Utama',
        targetAmount: Math.max(10000000, walletBalance * 2 || 5000000),
        currentAmount: walletBalance,
      });
    } else if (userGoals.length === 1) {
      await db.update(savingsGoals)
        .set({ currentAmount: walletBalance, updatedAt: new Date() })
        .where(eq(savingsGoals.id, userGoals[0].id));
    } else {
      const otherGoalsSum = userGoals.slice(1).reduce((s, g) => s + (g.currentAmount || 0), 0);
      const firstGoalAmount = Math.max(0, walletBalance - otherGoalsSum);
      await db.update(savingsGoals)
        .set({ currentAmount: firstGoalAmount, updatedAt: new Date() })
        .where(eq(savingsGoals.id, userGoals[0].id));
    }

    safeRevalidate('/savings');
    safeRevalidate('/');
    safeRevalidate('/budget');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    safeRevalidate('/admin');

    return { success: true, syncedBalance: walletBalance };
  } catch (error) {
    console.error('syncSavingsWithWallet error:', error);
    return { success: false, error: 'Gagal menyinkronkan dompet tabungan.' };
  }
}
