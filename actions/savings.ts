'use server';

import { db } from '@/db';
import { savingsGoals, savingsTransactions, transactions, categories, accounts } from '@/db/schema';
import { SavingsGoalSchema, SavingsTransactionSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { getAccounts } from '@/actions/accounts';
import { syncPrimaryGoalWithSavingsWallet } from '@/lib/savings-sync';
import { getJakartaTodayString } from '@/lib/dates';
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
      if (selectedAcc.type === 'custody') {
        return {
          success: false,
          error: 'Kantong Titipan tidak dapat digunakan sebagai sumber setoran tabungan pribadi.',
        };
      }
      if (validated.deductFromCash && selectedAcc.type === 'savings') {
        return {
          success: false,
          error: 'Pilih dompet kas operasional sebagai sumber setoran (uang di dompet tabungan sudah termasuk tabungan).',
        };
      }
    }

    let linkedCashTxId: string | null = null;
    let sourceAccountId: string | null = null;

    // If deductFromCash is true, record matching asset transfer in cash ledger
    if (validated.deductFromCash) {
      const savingsCat = await ensureSavingsCategoryInternal(userId);
      sourceAccountId =
        validated.accountId ||
        userAccs.find(a => a.type !== 'savings' && a.type !== 'custody' && a.isDefault)?.id ||
        userAccs.find(a => a.type !== 'savings' && a.type !== 'custody')?.id ||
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
      accountId: validated.deductFromCash ? sourceAccountId : null,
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
    safeRevalidate('/interest');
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
    if (targetAcc.type === 'custody') {
      return { success: false, error: 'Kantong Titipan tidak dapat dijadikan dompet tabungan pribadi.' };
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
        isDefault: false,
        icon: 'PiggyBank',
        color: '#10b981',
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

    await ensureSavingsCategoryInternal(userId);

    // Get live balance of this savings wallet minus any active custody funds parked inside it
    const accsRes = await getAccounts();
    const liveSavingsAcc = accsRes.data.find(a => a.id === accountId);
    let heldInWallet = 0;
    try {
      const activeCustody = await db.query.custodyFunds.findMany({
        where: (c, { and: aFn, eq: eFn, ne: neFn }) =>
          aFn(eFn(c.userId, userId), eFn(c.accountId, accountId), neFn(c.status, 'returned')),
        columns: { totalAmount: true, returnedAmount: true },
      });
      heldInWallet = activeCustody.reduce(
        (sum, c) => sum + Math.max(0, (c.totalAmount || 0) - (c.returnedAmount || 0)),
        0
      );
    } catch {
      // Ignore if custody table absent
    }
    const walletBalance = Math.max(0, (liveSavingsAcc?.balance || 0) - heldInWallet);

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

export async function updateAccountInterestConfig(data: {
  accountId: string;
  interestRate: number;
  taxRate: number;
  interestPayoutFrequency?: 'monthly' | 'daily';
  interestPayoutDay?: number;
  monthlyAdminFee?: number;
  adminFeeDay?: number;
}) {
  try {
    const userId = await getUserId();
    const interestRate = Math.min(100, Math.max(0, Number(data.interestRate) || 0));
    const taxRate = Math.min(100, Math.max(0, Number(data.taxRate) || 0));
    const interestPayoutFrequency = data.interestPayoutFrequency === 'daily' ? 'daily' : 'monthly';
    const interestPayoutDay = Math.min(31, Math.max(0, Math.round(Number(data.interestPayoutDay ?? 1) || 0)));
    const monthlyAdminFee = Math.max(0, Math.round(Number(data.monthlyAdminFee ?? 0) || 0));
    const adminFeeDay = Math.min(31, Math.max(0, Math.round(Number(data.adminFeeDay ?? 0) || 0)));

    const acc = await db.query.accounts.findFirst({
      where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, data.accountId), eFn(a.userId, userId)),
      columns: { id: true },
    });
    if (!acc) {
      return { success: false, error: 'Rekening bank tidak ditemukan.' };
    }

    await db
      .update(accounts)
      .set({
        interestRate,
        taxRate,
        interestPayoutFrequency,
        interestPayoutDay,
        monthlyAdminFee,
        adminFeeDay,
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.id, data.accountId), eq(accounts.userId, userId)));

    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/');
    safeRevalidate('/transactions');
    return { success: true };
  } catch (error) {
    console.error('updateAccountInterestConfig error:', error);
    return { success: false, error: 'Gagal menyimpan konfigurasi bank.' };
  }
}

/**
 * Manually record this month's bank admin fee for a specific account and mark
 * `lastAdminFeeMonth` so the automatic scheduler will not double-charge this month.
 */
export async function recordManualBankAdminFee(accountId: string) {
  try {
    const userId = await getUserId();
    const acc = await db.query.accounts.findFirst({
      where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId), eFn(a.userId, userId)),
    });
    if (!acc) {
      return { success: false, error: 'Rekening bank tidak ditemukan.' };
    }
    if (acc.type === 'cash' || acc.type === 'custody') {
      return { success: false, error: 'Biaya admin bank tidak berlaku untuk kas tunai atau kantong titipan.' };
    }
    if (!acc.monthlyAdminFee || acc.monthlyAdminFee <= 0) {
      return { success: false, error: 'Biaya admin rekening ini adalah Rp 0.' };
    }

    const today = getJakartaTodayString();
    const currentYm = today.slice(0, 7);
    const feeName = `Biaya Admin Bank: ${acc.name}`;

    // Check actual transaction in current month (allows re-recording if user manually deleted earlier tx)
    const existingFeeTx = await db.query.transactions.findFirst({
      where: (t, { and: aFn, eq: eFn, gte, lte }) =>
        aFn(
          eFn(t.userId, userId),
          eFn(t.accountId, acc.id),
          eFn(t.name, feeName),
          gte(t.transactionDate, `${currentYm}-01`),
          lte(t.transactionDate, `${currentYm}-31`)
        ),
      columns: { id: true },
    });
    if (existingFeeTx) {
      return { success: false, error: `Biaya admin ${acc.name} bulan ini sudah tercatat.` };
    }

    await db
      .update(accounts)
      .set({ lastAdminFeeMonth: currentYm, updatedAt: new Date() })
      .where(and(eq(accounts.id, acc.id), eq(accounts.userId, userId)));

    await db.insert(transactions).values({
      userId,
      accountId: acc.id,
      toAccountId: null,
      categoryId: null,
      type: 'expense',
      name: feeName,
      amount: acc.monthlyAdminFee,
      transactionDate: today,
      note: `Potongan biaya admin bulanan ${acc.name}`,
    });

    if (acc.type === 'savings') {
      await syncPrimaryGoalWithSavingsWallet(userId);
    }

    safeRevalidate('/interest');
    safeRevalidate('/savings');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('recordManualBankAdminFee error:', error);
    return { success: false, error: 'Gagal mencatat biaya admin bank.' };
  }
}

/**
 * Record bank interest / yield (e.g. Krom Bank monthly interest) directly into the savings wallet
 * (or any chosen bank wallet) without deducting any operational cash wallet.
 */
export async function recordSavingsInterest(data: {
  amount: number;
  transactionDate?: string;
  note?: string | null;
  goalId?: string | null;
  accountId?: string | null;
}) {
  try {
    const userId = await getUserId();
    const amount = Math.round(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Nominal bunga harus lebih dari 0.' };
    }

    const savingsAcc = data.accountId
      ? await db.query.accounts.findFirst({
          where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, data.accountId!), eFn(a.userId, userId)),
        })
      : await db.query.accounts.findFirst({
          where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.userId, userId), eFn(a.type, 'savings')),
        });
    if (!savingsAcc) {
      return { success: false, error: 'Hubungkan dompet tabungan terlebih dahulu.' };
    }
    if (savingsAcc.type === 'custody') {
      return { success: false, error: 'Bunga bank tidak dapat dicatat ke Kantong Titipan.' };
    }

    const txDate = data.transactionDate && /^\d{4}-\d{2}-\d{2}$/.test(data.transactionDate)
      ? data.transactionDate
      : getJakartaTodayString();

    await db.insert(transactions).values({
      userId,
      accountId: savingsAcc.id,
      toAccountId: null,
      categoryId: null,
      type: 'income',
      name: `Bunga Tabungan: ${savingsAcc.name}`,
      amount,
      transactionDate: txDate,
      note: data.note?.trim() || `Bunga / bagi hasil ${savingsAcc.name}`,
    });

    if (savingsAcc.type === 'savings') {
      if (data.goalId) {
        const targetGoal = await db.query.savingsGoals.findFirst({
          where: (g, { and: aFn, eq: eFn }) => aFn(eFn(g.id, data.goalId!), eFn(g.userId, userId)),
        });
        if (targetGoal) {
          await db.update(savingsGoals)
            .set({ currentAmount: targetGoal.currentAmount + amount, updatedAt: new Date() })
            .where(eq(savingsGoals.id, targetGoal.id));
        }
      } else {
        await syncPrimaryGoalWithSavingsWallet(userId);
      }
    }

    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error) {
    console.error('recordSavingsInterest error:', error);
    return { success: false, error: 'Gagal mencatat bunga tabungan.' };
  }
}

/**
 * Withdraw funds from the savings wallet back into an operational wallet (e.g. BCA / Tunai)
 * for emergency use while keeping ledger & goal balances accurately synced.
 */
export async function withdrawFromSavings(data: {
  amount: number;
  toAccountId: string;
  transactionDate?: string;
  note?: string | null;
  goalId?: string | null;
}) {
  try {
    const userId = await getUserId();
    const amount = Math.round(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Nominal penarikan harus lebih dari 0.' };
    }

    const [savingsAcc, destAcc] = await Promise.all([
      db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.userId, userId), eFn(a.type, 'savings')),
      }),
      db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, data.toAccountId), eFn(a.userId, userId)),
      }),
    ]);

    if (!savingsAcc) {
      return { success: false, error: 'Dompet tabungan tidak ditemukan.' };
    }
    if (!destAcc || destAcc.id === savingsAcc.id || destAcc.type === 'custody') {
      return { success: false, error: 'Pilih dompet tujuan operasional yang valid.' };
    }

    const txDate = data.transactionDate && /^\d{4}-\d{2}-\d{2}$/.test(data.transactionDate)
      ? data.transactionDate
      : getJakartaTodayString();

    await db.insert(transactions).values({
      userId,
      accountId: savingsAcc.id,
      toAccountId: destAcc.id,
      categoryId: null,
      type: 'transfer',
      name: `Tarik Tabungan: ${savingsAcc.name} → ${destAcc.name}`,
      amount,
      transactionDate: txDate,
      note: data.note?.trim() || `Penarikan dana tabungan ke ${destAcc.name}`,
    });

    if (data.goalId) {
      const targetGoal = await db.query.savingsGoals.findFirst({
        where: (g, { and: aFn, eq: eFn }) => aFn(eFn(g.id, data.goalId!), eFn(g.userId, userId)),
      });
      if (targetGoal) {
        await db.update(savingsGoals)
          .set({ currentAmount: Math.max(0, targetGoal.currentAmount - amount), updatedAt: new Date() })
          .where(eq(savingsGoals.id, targetGoal.id));
      }
    } else {
      await syncPrimaryGoalWithSavingsWallet(userId);
    }

    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error) {
    console.error('withdrawFromSavings error:', error);
    return { success: false, error: 'Gagal menarik dana tabungan.' };
  }
}

/**
 * Allocate unallocated balance from the linked savings wallet into a specific goal
 * (for multi-goal users sharing one savings wallet without double-counting).
 */
export async function allocateSavingsToGoal(data: { goalId: string; amount: number }) {
  try {
    const userId = await getUserId();
    const amount = Math.round(Number(data.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Nominal alokasi harus lebih dari 0.' };
    }

    const [accsRes, userGoals] = await Promise.all([
      getAccounts(),
      db.query.savingsGoals.findMany({
        where: (g, { eq: eFn }) => eFn(g.userId, userId),
      }),
    ]);

    const savingsWallet = accsRes.data.find(a => a.type === 'savings');
    if (!savingsWallet) {
      return { success: false, error: 'Dompet tabungan tidak ditemukan.' };
    }

    const targetGoal = userGoals.find(g => g.id === data.goalId);
    if (!targetGoal) {
      return { success: false, error: 'Target tabungan tidak ditemukan.' };
    }

    const totalAllocated = userGoals.reduce((s, g) => s + (g.currentAmount || 0), 0);
    const unallocated = Math.max(0, savingsWallet.balance - totalAllocated);
    if (amount > unallocated) {
      return { success: false, error: 'Nominal melebihi saldo dompet tabungan yang belum dialokasikan.' };
    }

    await db.update(savingsGoals)
      .set({ currentAmount: targetGoal.currentAmount + amount, updatedAt: new Date() })
      .where(and(eq(savingsGoals.id, targetGoal.id), eq(savingsGoals.userId, userId)));

    safeRevalidate('/savings');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('allocateSavingsToGoal error:', error);
    return { success: false, error: 'Gagal mengalokasikan dana tabungan.' };
  }
}
