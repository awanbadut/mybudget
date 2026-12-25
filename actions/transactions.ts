'use server';

import { db } from '@/db';
import {
  transactions,
  savingsTransactions,
  savingsGoals,
  debtInstallments,
  debts,
  custodyFunds,
  custodyReturns,
  receivables,
  receivablePayments,
  accounts,
} from '@/db/schema';
import { TransactionSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { syncPrimaryGoalWithSavingsWallet } from '@/lib/savings-sync';
import { getJakartaNow } from '@/lib/dates';
import { eq, and, sql } from 'drizzle-orm';

async function validateOwnership(
  userId: string,
  ids: { categoryId?: string | null; accountId?: string | null; toAccountId?: string | null }
): Promise<string | null> {
  if (ids.categoryId) {
    const cat = await db.query.categories.findFirst({
      where: (c, { and: a, eq: e }) => a(e(c.id, ids.categoryId!), e(c.userId, userId)),
      columns: { id: true },
    });
    if (!cat) return 'Kategori tidak valid atau bukan milik akun ini.';
  }
  if (ids.accountId) {
    const acc = await db.query.accounts.findFirst({
      where: (a, { and: aFn, eq: e }) => aFn(e(a.id, ids.accountId!), e(a.userId, userId)),
      columns: { id: true, type: true },
    });
    if (!acc) return 'Dompet asal tidak valid atau bukan milik akun ini.';
    if (acc.type === 'custody') {
      return 'Kantong Titipan hanya dapat diubah melalui menu Utang & Piutang → Tab Titipan.';
    }
  }
  if (ids.toAccountId) {
    const toAcc = await db.query.accounts.findFirst({
      where: (a, { and: aFn, eq: e }) => aFn(e(a.id, ids.toAccountId!), e(a.userId, userId)),
      columns: { id: true, type: true },
    });
    if (!toAcc) return 'Dompet tujuan tidak valid atau bukan milik akun ini.';
    if (toAcc.type === 'custody') {
      return 'Kantong Titipan hanya dapat diubah melalui menu Utang & Piutang → Tab Titipan.';
    }
  }
  return null;
}

export async function createTransaction(data: unknown) {
  try {
    const validated = TransactionSchema.parse(data);
    const userId = await getUserId();

    let accountId = validated.accountId || null;
    const normalizedToAccountId = validated.type === 'transfer' ? (validated.toAccountId || null) : null;

    if (validated.type === 'transfer') {
      const isAdjustment = validated.name.startsWith('Penyesuaian Saldo');
      if (!isAdjustment && (!accountId || !normalizedToAccountId)) {
        return { success: false, error: 'Pilih dompet asal dan dompet tujuan untuk transfer.' };
      }
      if (accountId && normalizedToAccountId && accountId === normalizedToAccountId) {
        return { success: false, error: 'Dompet asal dan dompet tujuan tidak boleh sama.' };
      }
    }

    if (!accountId && !normalizedToAccountId) {
      const userAccs = await db.query.accounts.findMany({
        where: (a, { eq: eqFn }) => eqFn(a.userId, userId),
        orderBy: (a, { desc, asc }) => [desc(a.isDefault), asc(a.name)],
      });
      const defaultAcc =
        userAccs.find(a => a.type !== 'custody' && a.type !== 'savings' && a.isDefault) ||
        userAccs.find(a => a.type !== 'custody' && a.type !== 'savings') ||
        null;
      accountId = defaultAcc?.id || null;
    }

    const ownerErr = await validateOwnership(userId, {
      categoryId: validated.categoryId,
      accountId,
      toAccountId: normalizedToAccountId,
    });
    if (ownerErr) return { success: false, error: ownerErr };

    const [created] = await db.insert(transactions).values({
      userId,
      ...validated,
      accountId,
      toAccountId: normalizedToAccountId,
    }).returning();

    await syncPrimaryGoalWithSavingsWallet(userId);

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/debts');
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true, data: created };
  } catch (error: any) {
    console.error('createTransaction error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data tidak valid.' };
    }
    return { success: false, error: 'Gagal menyimpan transaksi. Coba lagi.' };
  }
}

export async function updateTransaction(id: string, data: unknown) {
  try {
    const validated = TransactionSchema.parse(data);
    const userId = await getUserId();

    const existing = await db.query.transactions.findFirst({
      where: (t, { and: a, eq: e }) => a(e(t.id, id), e(t.userId, userId)),
    });
    if (!existing) {
      return { success: false, error: 'Transaksi tidak ditemukan.' };
    }

    const normalizedToAccountId = validated.type === 'transfer' ? (validated.toAccountId || null) : null;
    const normalizedAccountId = validated.accountId ?? null;
    // Clear stale categoryId when converting an expense/income into a plain transfer
    const normalizedCategoryId = validated.type === 'transfer'
      ? (validated.categoryId === undefined ? null : validated.categoryId)
      : (validated.categoryId ?? null);

    if (validated.type === 'transfer' && normalizedAccountId && normalizedToAccountId && normalizedAccountId === normalizedToAccountId) {
      return { success: false, error: 'Dompet asal dan dompet tujuan tidak boleh sama.' };
    }

    const ownerErr = await validateOwnership(userId, {
      categoryId: normalizedCategoryId,
      accountId: normalizedAccountId,
      toAccountId: normalizedToAccountId,
    });
    if (ownerErr) return { success: false, error: ownerErr };

    const [updated] = await db.update(transactions)
      .set({
        ...validated,
        categoryId: normalizedCategoryId,
        accountId: normalizedAccountId,
        toAccountId: normalizedToAccountId,
        updatedAt: new Date(),
      })
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning();

    // Sync linked savings_transactions & savings_goals.currentAmount if amount/date changed
    const linkedSavTx = await db.query.savingsTransactions.findFirst({
      where: (st, { eq: e }) => e(st.transactionId, id),
    });
    if (linkedSavTx) {
      const goal = await db.query.savingsGoals.findFirst({
        where: (g, { and: a, eq: e }) => a(e(g.id, linkedSavTx.savingsGoalId), e(g.userId, userId)),
      });
      if (goal) {
        const diff = validated.amount - linkedSavTx.amount;
        await db.update(savingsTransactions)
          .set({
            amount: validated.amount,
            transactionDate: validated.transactionDate,
            accountId: normalizedAccountId,
          })
          .where(eq(savingsTransactions.id, linkedSavTx.id));
        if (diff !== 0) {
          await db.update(savingsGoals)
            .set({
              currentAmount: Math.max(0, goal.currentAmount + diff),
              updatedAt: new Date(),
            })
            .where(eq(savingsGoals.id, goal.id));
        }
        safeRevalidate('/savings');
      }
    }

    if (!linkedSavTx) {
      await syncPrimaryGoalWithSavingsWallet(userId);
    }

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/debts');
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true, data: updated };
  } catch (error: any) {
    console.error('updateTransaction error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data tidak valid.' };
    }
    return { success: false, error: 'Gagal memperbarui transaksi. Coba lagi.' };
  }
}

export async function deleteTransaction(id: string) {
  try {
    const userId = await getUserId();

    const existing = await db.query.transactions.findFirst({
      where: (t, { and: a, eq: e }) => a(e(t.id, id), e(t.userId, userId)),
    });
    if (!existing) {
      return { success: false, error: 'Transaksi tidak ditemukan.' };
    }

    // 1. If linked to a savings deposit, remove the savings_transactions entry & revert goal progress
    const linkedSavTx = await db.query.savingsTransactions.findFirst({
      where: (st, { eq: e }) => e(st.transactionId, id),
    });
    if (linkedSavTx) {
      const goal = await db.query.savingsGoals.findFirst({
        where: (g, { and: a, eq: e }) => a(e(g.id, linkedSavTx.savingsGoalId), e(g.userId, userId)),
      });
      if (goal) {
        await db.delete(savingsTransactions).where(eq(savingsTransactions.id, linkedSavTx.id));
        await db.update(savingsGoals)
          .set({
            currentAmount: Math.max(0, goal.currentAmount - linkedSavTx.amount),
            updatedAt: new Date(),
          })
          .where(eq(savingsGoals.id, goal.id));
        safeRevalidate('/savings');
      }
    }

    // 2. If linked to a debt installment payment, revert the installment back to pending
    if (existing.note && existing.note.startsWith('InstallmentRef:')) {
      const installmentId = existing.note.replace('InstallmentRef:', '').trim();
      if (installmentId) {
        const inst = await db.query.debtInstallments.findFirst({
          where: (di, { eq: e }) => e(di.id, installmentId),
          with: { debt: true },
        });
        if (inst && inst.debt?.userId === userId) {
          await db.update(debtInstallments)
            .set({ status: 'pending', paidAt: null, updatedAt: new Date() })
            .where(eq(debtInstallments.id, inst.id));
          await db.update(debts)
            .set({ status: 'active', updatedAt: new Date() })
            .where(eq(debts.id, inst.debtId));
          safeRevalidate('/debts');
        }
      }
    }

    // 3. If linked to custody_funds or custody_returns, keep custody ledger consistent
    try {
      const linkedCustodyDeposit = await db.query.custodyFunds.findFirst({
        where: (c, { and: a, eq: e }) => a(e(c.depositTransactionId, id), e(c.userId, userId)),
        columns: { id: true, ownerName: true },
      });
      if (linkedCustodyDeposit) {
        return {
          success: false,
          error: `Transaksi ini terhubung ke Uang Titipan "${linkedCustodyDeposit.ownerName}". Hapus lewat menu Utang & Piutang → Tab Titipan.`,
        };
      }
      const linkedCustodyReturn = await db.query.custodyReturns.findFirst({
        where: (r, { eq: e }) => e(r.transactionId, id),
        with: { custody: true },
      });
      if (linkedCustodyReturn && linkedCustodyReturn.custody?.userId === userId) {
        await db.delete(custodyReturns).where(eq(custodyReturns.id, linkedCustodyReturn.id));
        await db
          .update(custodyFunds)
          .set({
            returnedAmount: sql`GREATEST(0, ${custodyFunds.returnedAmount} - ${linkedCustodyReturn.amount})`,
            status: sql`CASE WHEN GREATEST(0, ${custodyFunds.returnedAmount} - ${linkedCustodyReturn.amount}) >= ${custodyFunds.totalAmount} THEN 'returned' ELSE 'active' END`,
            updatedAt: new Date(),
          })
          .where(eq(custodyFunds.id, linkedCustodyReturn.custody.id));
        safeRevalidate('/debts');
      }
    } catch {
      // Ignore if custody tables do not exist
    }

    // 4. If linked to receivables or receivable_payments, keep receivable ledger consistent
    try {
      const linkedRecLend = await db.query.receivables.findFirst({
        where: (r, { and: a, eq: e }) => a(e(r.lendTransactionId, id), e(r.userId, userId)),
        columns: { id: true, borrowerName: true },
      });
      if (linkedRecLend) {
        return {
          success: false,
          error: `Transaksi ini terhubung ke Piutang "${linkedRecLend.borrowerName}". Hapus lewat menu Utang & Piutang → Tab Piutang.`,
        };
      }
      const linkedRecPayment = await db.query.receivablePayments.findFirst({
        where: (p, { eq: e }) => e(p.transactionId, id),
        with: { receivable: true },
      });
      if (linkedRecPayment && linkedRecPayment.receivable?.userId === userId) {
        await db.delete(receivablePayments).where(eq(receivablePayments.id, linkedRecPayment.id));
        await db
          .update(receivables)
          .set({
            paidAmount: sql`GREATEST(0, ${receivables.paidAmount} - ${linkedRecPayment.amount})`,
            status: sql`CASE WHEN GREATEST(0, ${receivables.paidAmount} - ${linkedRecPayment.amount}) >= ${receivables.totalAmount} THEN 'paid' ELSE 'active' END`,
            updatedAt: new Date(),
          })
          .where(eq(receivables.id, linkedRecPayment.receivable.id));
        safeRevalidate('/debts');
      }
    } catch {
      // Ignore if receivable tables do not exist
    }

    // 5. If deleting a current-month bank admin fee before its scheduled auto-deduct day, clear lastAdminFeeMonth
    if (existing.accountId && existing.name.startsWith('Biaya Admin Bank:')) {
      const now = getJakartaNow();
      const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      if (existing.transactionDate.startsWith(currentYm)) {
        const acc = await db.query.accounts.findFirst({
          where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, existing.accountId!), eFn(a.userId, userId)),
          columns: { id: true, adminFeeDay: true, lastAdminFeeMonth: true },
        });
        if (acc && acc.lastAdminFeeMonth === currentYm) {
          const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
          const effDay = (acc.adminFeeDay ?? 0) === 0 ? daysInMonth : Math.min(acc.adminFeeDay ?? 0, daysInMonth);
          if (now.getDate() < effDay) {
            await db
              .update(accounts)
              .set({ lastAdminFeeMonth: null, updatedAt: new Date() })
              .where(eq(accounts.id, acc.id));
          }
        }
      }
    }

    await db.delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));

    await syncPrimaryGoalWithSavingsWallet(userId);

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/debts');
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    return { success: true };
  } catch (error: any) {
    console.error('deleteTransaction error:', error);
    return { success: false, error: 'Gagal menghapus transaksi. Coba lagi.' };
  }
}
