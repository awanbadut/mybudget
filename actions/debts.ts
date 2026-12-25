'use server';

import { db } from '@/db';
import { debts, debtInstallments, transactions } from '@/db/schema';
import { DebtSchema, InstallmentSchema, UpdateInstallmentSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { syncPrimaryGoalWithSavingsWallet } from '@/lib/savings-sync';
import { getJakartaTodayString } from '@/lib/dates';
import { eq, and, inArray } from 'drizzle-orm';

export async function createDebt(data: unknown) {
  try {
    const validated = DebtSchema.parse(data);
    const userId = await getUserId();
    const [debt] = await db.insert(debts).values({ userId, ...validated }).returning();
    safeRevalidate('/debts');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true, data: debt };
  } catch (error: any) {
    console.error('createDebt error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data utang tidak valid.' };
    }
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function updateDebt(id: string, data: unknown) {
  try {
    const validated = DebtSchema.parse(data);
    const userId = await getUserId();
    const existing = await db.query.debts.findFirst({
      where: (d, { and: a, eq: e }) => a(e(d.id, id), e(d.userId, userId)),
      columns: { id: true },
    });
    if (!existing) {
      return { success: false, error: 'Data utang tidak ditemukan.' };
    }
    await db.update(debts)
      .set({ ...validated, updatedAt: new Date() })
      .where(and(eq(debts.id, id), eq(debts.userId, userId)));
    safeRevalidate('/debts');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error: any) {
    console.error('updateDebt error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data utang tidak valid.' };
    }
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function deleteDebt(id: string) {
  try {
    const userId = await getUserId();
    const existing = await db.query.debts.findFirst({
      where: (d, { and: a, eq: e }) => a(e(d.id, id), e(d.userId, userId)),
      with: { installments: true },
    });
    if (!existing) {
      return { success: false, error: 'Data utang tidak ditemukan.' };
    }

    // Clean up any cash-ledger expense rows created by paying installments of this debt
    const refNotes = (existing.installments || []).map(i => `InstallmentRef:${i.id}`);
    if (refNotes.length > 0) {
      await db.delete(transactions).where(
        and(eq(transactions.userId, userId), inArray(transactions.note, refNotes))
      );
    }

    await db.delete(debts)
      .where(and(eq(debts.id, id), eq(debts.userId, userId)));
    await syncPrimaryGoalWithSavingsWallet(userId);
    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/budget');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error) {
    console.error('deleteDebt error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function createInstallment(data: unknown) {
  try {
    const validated = InstallmentSchema.parse(data);
    const userId = await getUserId();

    // Ownership check (prevents IDOR)
    const parentDebt = await db.query.debts.findFirst({
      where: (d, { and: a, eq: e }) => a(e(d.id, validated.debtId), e(d.userId, userId)),
      columns: { id: true },
    });
    if (!parentDebt) {
      return { success: false, error: 'Data utang tidak ditemukan.' };
    }

    await db.insert(debtInstallments).values(validated);
    if (validated.status === 'pending') {
      await db.update(debts)
        .set({ status: 'active', updatedAt: new Date() })
        .where(and(eq(debts.id, validated.debtId), eq(debts.userId, userId)));
    }
    safeRevalidate('/debts');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error: any) {
    console.error('createInstallment error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data angsuran tidak valid.' };
    }
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function updateInstallment(id: string, data: unknown) {
  try {
    const validated = UpdateInstallmentSchema.parse(data);
    const userId = await getUserId();

    const inst = await db.query.debtInstallments.findFirst({
      where: (di, { eq: e }) => e(di.id, id),
      with: { debt: true },
    });
    if (!inst || inst.debt?.userId !== userId) {
      return { success: false, error: 'Data angsuran tidak ditemukan.' };
    }
    if (inst.status === 'paid') {
      return {
        success: false,
        error: 'Batalkan status lunas terlebih dahulu sebelum mengubah nominal atau jadwal cicilan.',
      };
    }

    const [updated] = await db.update(debtInstallments)
      .set({ ...validated, updatedAt: new Date() })
      .where(eq(debtInstallments.id, id))
      .returning();

    if (updated) {
      const allInst = await db.query.debtInstallments.findMany({
        where: (di, { eq: eqFn }) => eqFn(di.debtId, updated.debtId),
      });
      const hasPending = allInst.some(i => i.status === 'pending');
      const nextDebtStatus = allInst.length > 0 && !hasPending ? 'paid' : 'active';
      await db.update(debts)
        .set({ status: nextDebtStatus, updatedAt: new Date() })
        .where(and(eq(debts.id, updated.debtId), eq(debts.userId, userId)));
    }

    safeRevalidate('/debts');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error: any) {
    console.error('updateInstallment error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data angsuran tidak valid.' };
    }
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function deleteInstallment(id: string) {
  try {
    const userId = await getUserId();
    const inst = await db.query.debtInstallments.findFirst({
      where: (di, { eq: eqFn }) => eqFn(di.id, id),
      with: { debt: true },
    });
    if (!inst || inst.debt?.userId !== userId) {
      return { success: false, error: 'Data angsuran tidak ditemukan.' };
    }
    if (inst.status === 'paid') {
      return {
        success: false,
        error: 'Batalkan status lunas terlebih dahulu sebelum mengubah nominal atau jadwal cicilan.',
      };
    }

    // Remove linked cash-ledger transaction if this installment had been paid from a wallet
    await db.delete(transactions).where(
      and(eq(transactions.userId, userId), eq(transactions.note, `InstallmentRef:${inst.id}`))
    );

    await db.delete(debtInstallments).where(eq(debtInstallments.id, id));

    const remainingInst = await db.query.debtInstallments.findMany({
      where: (di, { eq: eqFn }) => eqFn(di.debtId, inst.debtId),
    });
    const hasPending = remainingInst.some(i => i.status === 'pending');
    // Only mark paid if at least 1 installment remains and all are paid
    const nextStatus = remainingInst.length > 0 && !hasPending ? 'paid' : 'active';
    await db.update(debts)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(and(eq(debts.id, inst.debtId), eq(debts.userId, userId)));
    await syncPrimaryGoalWithSavingsWallet(userId);

    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/budget');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error) {
    console.error('deleteInstallment error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function markInstallmentPaid(id: string, accountId?: string | null) {
  try {
    const userId = await getUserId();

    const inst = await db.query.debtInstallments.findFirst({
      where: (di, { eq: eqFn }) => eqFn(di.id, id),
      with: { debt: true },
    });
    if (!inst || inst.debt?.userId !== userId) {
      return { success: false, error: 'Data angsuran tidak ditemukan.' };
    }
    if (inst.status === 'paid') {
      return {
        success: false,
        error: 'Batalkan status lunas terlebih dahulu sebelum mengubah nominal atau jadwal cicilan.',
      };
    }

    // Idempotency guard: prevent duplicate expense deduction on double-click / repeat call
    if (inst.status === 'paid') {
      return { success: true };
    }

    if (accountId) {
      const acc = await db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId), eFn(a.userId, userId)),
        columns: { id: true, type: true },
      });
      if (!acc) {
        return { success: false, error: 'Dompet sumber pembayaran tidak valid.' };
      }
      if (acc.type === 'custody') {
        return { success: false, error: 'Kantong Titipan tidak dapat digunakan untuk membayar cicilan pribadi.' };
      }
    }

    // Atomic state transition prevents duplicate expense deduction on concurrent double-clicks
    const [updated] = await db.update(debtInstallments)
      .set({ status: 'paid', paidAt: new Date(), updatedAt: new Date() })
      .where(and(eq(debtInstallments.id, id), eq(debtInstallments.status, 'pending')))
      .returning();

    if (!updated) {
      return { success: true };
    }

    if (updated) {
      // Record expense transaction in selected wallet if accountId is provided
      if (accountId) {
        const userCats = await db.query.categories.findMany({
          where: (c, { and: andFn, eq: eqFn }) =>
            andFn(eqFn(c.userId, userId), eqFn(c.type, 'expense')),
        });
        // Match dedicated debt/bill category only; fall back to null (Non-Budget) rather than corrupting e.g. 'Makan'
        const debtCat = userCats.find(
          c =>
            c.name.toLowerCase().includes('cicil') ||
            c.name.toLowerCase().includes('utang') ||
            c.name.toLowerCase().includes('tagih')
        );

        await db.insert(transactions).values({
          userId,
          categoryId: debtCat?.id || null,
          accountId,
          type: 'expense',
          name: `Cicilan #${updated.installmentNumber}: ${inst.debt?.name || 'Utang'}`,
          amount: updated.amount,
          transactionDate: getJakartaTodayString(),
          note: `InstallmentRef:${updated.id}`,
        });
      }

      const allInst = await db.query.debtInstallments.findMany({
        where: (di, { eq: eqFn }) => eqFn(di.debtId, updated.debtId),
      });
      const hasPending = allInst.some(i => i.status === 'pending');
      if (!hasPending && allInst.length > 0) {
        await db.update(debts)
          .set({ status: 'paid', updatedAt: new Date() })
          .where(and(eq(debts.id, updated.debtId), eq(debts.userId, userId)));
      }
      await syncPrimaryGoalWithSavingsWallet(userId);
    }
    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/budget');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error) {
    console.error('markInstallmentPaid error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function markInstallmentUnpaid(id: string) {
  try {
    const userId = await getUserId();

    const inst = await db.query.debtInstallments.findFirst({
      where: (di, { eq: eqFn }) => eqFn(di.id, id),
      with: { debt: true },
    });
    if (!inst || inst.debt?.userId !== userId) {
      return { success: false, error: 'Data angsuran tidak ditemukan.' };
    }
    if (inst.status === 'paid') {
      return {
        success: false,
        error: 'Batalkan status lunas terlebih dahulu sebelum mengubah nominal atau jadwal cicilan.',
      };
    }

    const [updated] = await db.update(debtInstallments)
      .set({ status: 'pending', paidAt: null, updatedAt: new Date() })
      .where(eq(debtInstallments.id, id))
      .returning();

    if (updated) {
      // Remove linked expense transaction if it was recorded from a wallet
      await db
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.note, `InstallmentRef:${updated.id}`)
          )
        );

      await db.update(debts)
        .set({ status: 'active', updatedAt: new Date() })
        .where(and(eq(debts.id, updated.debtId), eq(debts.userId, userId)));
      await syncPrimaryGoalWithSavingsWallet(userId);
    }
    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/budget');
    safeRevalidate('/');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error) {
    console.error('markInstallmentUnpaid error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}
