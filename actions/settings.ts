'use server';

import { db } from '@/db';
import { settings, users } from '@/db/schema';
import { SettingsSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { getSession, signToken } from '@/lib/auth';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';


export async function updateSettings(data: unknown) {
  try {
    const validated = SettingsSchema.parse(data);
    const userId = await getUserId();
    const { name, ...settingsData } = validated;

    await db.update(users)
      .set({ name, updatedAt: new Date() })
      .where(eq(users.id, userId));

    const existingSettings = await db.query.settings.findFirst({
      where: (s, { eq: eqFn }) => eqFn(s.userId, userId),
      columns: { id: true },
    });
    if (existingSettings) {
      await db.update(settings)
        .set({ ...settingsData, updatedAt: new Date() })
        .where(eq(settings.userId, userId));
    } else {
      await db.insert(settings).values({ userId, ...settingsData });
    }

    // Refresh auth token cookie if user's display name changed
    try {
      const session = await getSession();
      if (session && session.userId === userId && session.name !== name) {
        const refreshedToken = await signToken({
          ...session,
          name,
        });
        const cookieStore = await cookies();
        cookieStore.set('auth_token', refreshedToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: session.impersonatorAdminId ? 60 * 60 * 24 : 60 * 60 * 24 * 30,
          path: '/',
        });
      }
    } catch {
      // Non-fatal cookie refresh error
    }

    safeRevalidate('/');
    safeRevalidate('/settings');
    safeRevalidate('/transactions');
    safeRevalidate('/budget');
    safeRevalidate('/reports');
    return { success: true };
  } catch (error: any) {
    console.error('updateSettings error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data pengaturan tidak valid.' };
    }
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}

export async function toggleSmartInputSetting(enabled: boolean) {
  try {
    const userId = await getUserId();
    const boolVal = Boolean(enabled);

    const existing = await db.query.settings.findFirst({
      where: (s, { eq: eqFn }) => eqFn(s.userId, userId),
      columns: { id: true },
    });

    if (existing) {
      await db
        .update(settings)
        .set({ smartInputEnabled: boolVal, updatedAt: new Date() })
        .where(eq(settings.userId, userId));
    } else {
      await db.insert(settings).values({
        userId,
        smartInputEnabled: boolVal,
      });
    }

    safeRevalidate('/settings');
    safeRevalidate('/transactions');
    return { success: true, enabled: boolVal };
  } catch (error) {
    console.error('toggleSmartInputSetting error:', error);
    return { success: false, error: 'Gagal menyimpan preferensi fitur.' };
  }
}

export async function getExportData() {
  try {
    const userId = await getUserId();

    const [
      userSettings,
      userCategories,
      userAccounts,
      userTransactions,
      userBudgets,
      userDebts,
      userSavingsGoals,
      userRecurring,
      userReceivables,
      userCustody,
    ] = await Promise.all([
      db.query.settings.findFirst({ where: (s, { eq: eqFn }) => eqFn(s.userId, userId) }),
      db.query.categories.findMany({ where: (c, { eq: eqFn }) => eqFn(c.userId, userId) }),
      db.query.accounts.findMany({ where: (a, { eq: eqFn }) => eqFn(a.userId, userId) }),
      db.query.transactions.findMany({ where: (t, { eq: eqFn }) => eqFn(t.userId, userId) }),
      db.query.budgets.findMany({ where: (b, { eq: eqFn }) => eqFn(b.userId, userId) }),
      db.query.debts.findMany({
        where: (d, { eq: eqFn }) => eqFn(d.userId, userId),
        with: { installments: true },
      }),
      db.query.savingsGoals.findMany({
        where: (g, { eq: eqFn }) => eqFn(g.userId, userId),
        with: { transactions: true },
      }),
      db.query.recurringTransactions
        .findMany({ where: (r, { eq: eqFn }) => eqFn(r.userId, userId) })
        .catch(() => []),
      db.query.receivables
        .findMany({ where: (r, { eq: eqFn }) => eqFn(r.userId, userId), with: { payments: true } })
        .catch(() => []),
      db.query.custodyFunds
        .findMany({ where: (c, { eq: eqFn }) => eqFn(c.userId, userId), with: { returns: true } })
        .catch(() => []),
    ]);

    const allInstallments = userDebts.flatMap(d => d.installments);
    const allSavingsTransactions = userSavingsGoals.flatMap(g => g.transactions);
    const allReceivablePayments = userReceivables.flatMap((r: any) => r.payments || []);
    const allCustodyReturns = userCustody.flatMap((c: any) => c.returns || []);

    return {
      success: true,
      data: {
        version: '2.1',
        exportedAt: new Date().toISOString(),
        settings: userSettings,
        categories: userCategories,
        accounts: userAccounts,
        transactions: userTransactions,
        budgets: userBudgets,
        debts: userDebts.map(({ installments, ...d }) => d),
        debtInstallments: allInstallments,
        savingsGoals: userSavingsGoals.map(({ transactions, ...g }) => g),
        savingsTransactions: allSavingsTransactions,
        recurringTransactions: userRecurring,
        receivables: userReceivables.map(({ payments, ...r }: any) => r),
        receivablePayments: allReceivablePayments,
        custodyFunds: userCustody.map(({ returns, ...c }: any) => c),
        custodyReturns: allCustodyReturns,
      },
    };
  } catch (error) {
    console.error('getExportData error:', error);
    return { success: false, error: 'Terjadi kesalahan. Silakan coba lagi.' };
  }
}
