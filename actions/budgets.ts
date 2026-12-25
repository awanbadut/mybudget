'use server';

import { db } from '@/db';
import { budgets } from '@/db/schema';
import { BudgetSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { eq, and } from 'drizzle-orm';

export async function createBudget(data: unknown) {
  try {
    const validated = BudgetSchema.parse(data);
    const userId = await getUserId();
    const cat = await db.query.categories.findFirst({
      where: (c, { and: a, eq: e }) => a(e(c.id, validated.categoryId), e(c.userId, userId)),
      columns: { id: true },
    });
    if (!cat) {
      return { success: false, error: 'Kategori tidak valid atau bukan milik akun ini.' };
    }
    await db.insert(budgets).values({ userId, ...validated });
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('createBudget error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function updateBudget(id: string, data: unknown) {
  try {
    const validated = BudgetSchema.parse(data);
    const userId = await getUserId();
    await db.update(budgets)
      .set({ amount: validated.amount, updatedAt: new Date() })
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)));
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('updateBudget error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function deleteBudget(id: string) {
  try {
    const userId = await getUserId();
    await db.delete(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)));
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('deleteBudget error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function upsertBudget(data: unknown) {
  try {
    const validated = BudgetSchema.parse(data);
    const userId = await getUserId();

    const cat = await db.query.categories.findFirst({
      where: (c, { and: a, eq: e }) => a(e(c.id, validated.categoryId), e(c.userId, userId)),
      columns: { id: true },
    });
    if (!cat) {
      return { success: false, error: 'Kategori tidak valid atau bukan milik akun ini.' };
    }

    // Check if budget exists
    const existing = await db.query.budgets.findFirst({
      where: (b, { and: andFn, eq: eqFn }) => andFn(
        eqFn(b.userId, userId),
        eqFn(b.categoryId, validated.categoryId),
        eqFn(b.month, validated.month),
        eqFn(b.year, validated.year)
      ),
    });

    if (existing) {
      await db.update(budgets)
        .set({ amount: validated.amount, updatedAt: new Date() })
        .where(eq(budgets.id, existing.id));
    } else {
      await db.insert(budgets).values({ userId, ...validated });
    }
    safeRevalidate('/budget');
    safeRevalidate('/transactions');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('upsertBudget error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function applyBudgetRollover(data: {
  targetMonth: number;
  targetYear: number;
  items: Array<{ categoryId: string; surplusAmount: number }>;
}) {
  try {
    const userId = await getUserId();
    const { targetMonth, targetYear, items } = data;
    if (
      !Number.isInteger(targetMonth) ||
      targetMonth < 1 ||
      targetMonth > 12 ||
      !Number.isInteger(targetYear) ||
      targetYear < 2020 ||
      targetYear > 2100
    ) {
      return { success: false, error: 'Periode anggaran tujuan tidak valid.' };
    }

    const validItems = (items || [])
      .slice(0, 100)
      .filter(
        (i) => i && typeof i.categoryId === 'string' && Number.isFinite(i.surplusAmount) && i.surplusAmount > 0
      );
    if (validItems.length === 0) {
      return { success: false, error: 'Pilih minimal 1 kategori untuk rollover.' };
    }

    const userCats = await db.query.categories.findMany({
      where: (c, { eq: eqFn }) => eqFn(c.userId, userId),
      columns: { id: true },
    });
    const ownedCatIds = new Set(userCats.map((c) => c.id));

    let appliedCount = 0;
    let totalAdded = 0;

    for (const item of validItems) {
      if (!ownedCatIds.has(item.categoryId)) continue;
      const addAmt = Math.round(item.surplusAmount);
      if (addAmt <= 0) continue;

      const existing = await db.query.budgets.findFirst({
        where: (b, { and: andFn, eq: eqFn }) =>
          andFn(
            eqFn(b.userId, userId),
            eqFn(b.categoryId, item.categoryId),
            eqFn(b.month, targetMonth),
            eqFn(b.year, targetYear)
          ),
      });

      if (existing) {
        await db
          .update(budgets)
          .set({ amount: existing.amount + addAmt, updatedAt: new Date() })
          .where(eq(budgets.id, existing.id));
      } else {
        await db.insert(budgets).values({
          userId,
          categoryId: item.categoryId,
          month: targetMonth,
          year: targetYear,
          amount: addAmt,
        });
      }
      appliedCount++;
      totalAdded += addAmt;
    }

    safeRevalidate('/budget');
    safeRevalidate('/transactions');
    safeRevalidate('/reports');
    safeRevalidate('/');
    return { success: true, appliedCount, totalAdded };
  } catch (error) {
    console.error('applyBudgetRollover error:', error);
    return { success: false, error: 'Gagal menerapkan rollover anggaran.' };
  }
}
