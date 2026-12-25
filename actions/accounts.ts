'use server';

import { db } from '@/db';
import { accounts, transactions, users, categories } from '@/db/schema';
import { AccountSchema, TransferSchema } from '@/lib/validation';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { syncPrimaryGoalWithSavingsWallet } from '@/lib/savings-sync';
import { getJakartaNow } from '@/lib/dates';
import { eq, and, sql, or, ne, isNull } from 'drizzle-orm';

// Internal-only table check (not exported as a public Server Action)
let tablesEnsured = false;
async function ensureAccountsTableInternal() {
  if (tablesEnsured) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS accounts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        type VARCHAR(50) NOT NULL DEFAULT 'bank',
        account_number VARCHAR(100),
        initial_balance BIGINT NOT NULL DEFAULT 0,
        color VARCHAR(50) DEFAULT '#2563eb',
        icon VARCHAR(50) DEFAULT 'Wallet',
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);

    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS accounts_user_id_idx ON accounts(user_id)
    `);

    await db.execute(sql`
      DO $$ 
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'transactions' AND column_name = 'account_id'
        ) THEN
          ALTER TABLE transactions ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'transactions' AND column_name = 'to_account_id'
        ) THEN
          ALTER TABLE transactions ADD COLUMN to_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;
        END IF;

        IF EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'transactions' AND column_name = 'category_id' AND is_nullable = 'NO'
        ) THEN
          ALTER TABLE transactions ALTER COLUMN category_id DROP NOT NULL;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'savings_transactions' AND column_name = 'account_id'
        ) THEN
          ALTER TABLE savings_transactions ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'savings_transactions' AND column_name = 'transaction_id'
        ) THEN
          ALTER TABLE savings_transactions ADD COLUMN transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL;
        END IF;
      END $$;
    `);
    tablesEnsured = true;
  } catch (error) {
    console.error('ensureAccountsTable error:', error);
    // Prevent hammered repeated DDL attempts in the same process
    tablesEnsured = true;
  }
}

export interface AccountWithBalance {
  id: string;
  name: string;
  type: string;
  accountNumber: string | null;
  initialBalance: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  color: string | null;
  icon: string | null;
  isDefault: boolean;
  interestRate: number;
  taxRate: number;
  interestPayoutFrequency: string;
  interestPayoutDay: number;
  monthlyAdminFee: number;
  adminFeeDay: number;
  lastAdminFeeMonth: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const seedingUsers = new Map<string, Promise<void>>();
const seedingCustodyUsers = new Map<string, Promise<void>>();
const adminFeeCheckedAt = new Map<string, number>();

async function processDueBankAdminFees(userId: string, userAccounts: Array<typeof accounts.$inferSelect>) {
  const dueCandidates = userAccounts.filter(
    (a) => a.type !== 'cash' && a.type !== 'custody' && (a.monthlyAdminFee || 0) > 0
  );
  if (dueCandidates.length === 0) return;

  const now = getJakartaNow();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const currentYm = `${year}-${String(month).padStart(2, '0')}`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const todayDay = now.getDate();

  // Throttle in-memory checks per user to avoid redundant queries within 15s when nothing is due
  const lastCheck = adminFeeCheckedAt.get(userId) || 0;
  const hasDueNow = dueCandidates.some((acc) => {
    if (acc.lastAdminFeeMonth === currentYm) return false;
    const rawDay = acc.adminFeeDay ?? 0;
    const effectiveDay = rawDay === 0 ? daysInMonth : Math.min(rawDay, daysInMonth);
    return todayDay >= effectiveDay;
  });
  if (!hasDueNow || Date.now() - lastCheck < 15000) return;
  adminFeeCheckedAt.set(userId, Date.now());

  let touchedSavings = false;

  for (const acc of dueCandidates) {
    if (acc.lastAdminFeeMonth === currentYm) continue;
    const rawDay = acc.adminFeeDay ?? 0;
    const effectiveDay = rawDay === 0 ? daysInMonth : Math.min(rawDay, daysInMonth);
    if (todayDay < effectiveDay) continue;

    // Atomic claim so concurrent requests can never post duplicate admin fee for the same month
    const claimed = await db
      .update(accounts)
      .set({ lastAdminFeeMonth: currentYm, updatedAt: new Date() })
      .where(
        and(
          eq(accounts.id, acc.id),
          eq(accounts.userId, userId),
          or(isNull(accounts.lastAdminFeeMonth), ne(accounts.lastAdminFeeMonth, currentYm))
        )
      )
      .returning({ id: accounts.id });

    if (claimed.length === 0) continue;
    acc.lastAdminFeeMonth = currentYm;

    const feeName = `Biaya Admin Bank: ${acc.name}`;
    const feeDate = `${currentYm}-${String(effectiveDay).padStart(2, '0')}`;

    // Extra safety check: ensure no existing admin fee tx for this bank in currentYm
    const existingTx = await db.query.transactions.findFirst({
      where: (t, { and: aFn, eq: eFn, gte, lte }) =>
        aFn(
          eFn(t.userId, userId),
          eFn(t.accountId, acc.id),
          eFn(t.name, feeName),
          gte(t.transactionDate, `${currentYm}-01`),
          lte(t.transactionDate, `${currentYm}-${String(daysInMonth).padStart(2, '0')}`)
        ),
      columns: { id: true },
    });

    if (!existingTx) {
      await db.insert(transactions).values({
        userId,
        accountId: acc.id,
        toAccountId: null,
        categoryId: null,
        type: 'expense',
        name: feeName,
        amount: acc.monthlyAdminFee,
        transactionDate: feeDate,
        note: `Potongan otomatis biaya admin bulanan ${acc.name}`,
      });
      if (acc.type === 'savings') touchedSavings = true;
    }
  }

  if (touchedSavings) {
    await syncPrimaryGoalWithSavingsWallet(userId);
  }
}

export async function getAccounts(): Promise<{ success: boolean; data: AccountWithBalance[] }> {
  try {
    const userId = await getUserId();

    let userAccounts = await db.query.accounts.findMany({
      where: (a, { eq: eqFn }) => eqFn(a.userId, userId),
      orderBy: (a, { desc, asc }) => [desc(a.isDefault), asc(a.name)],
    });

    // Auto-seed default accounts if user has none (serialized per user to prevent duplicate race)
    if (userAccounts.length === 0) {
      let seedPromise = seedingUsers.get(userId);
      if (!seedPromise) {
        seedPromise = (async () => {
          const recheck = await db.query.accounts.findMany({
            where: (a, { eq: eqFn }) => eqFn(a.userId, userId),
          });
          if (recheck.length > 0) return;

          const defaults = [
            { name: 'Kas Tunai', type: 'cash', initialBalance: 0, color: '#16a34a', icon: 'Coins', isDefault: true },
            { name: 'BCA', type: 'bank', initialBalance: 0, color: '#2563eb', icon: 'Building2', isDefault: false },
            { name: 'GoPay', type: 'ewallet', initialBalance: 0, color: '#0284c7', icon: 'Smartphone', isDefault: false },
            { name: 'Kantong Titipan', type: 'custody', initialBalance: 0, color: '#4f46e5', icon: 'ShieldCheck', isDefault: false },
          ];
          await db.insert(accounts).values(defaults.map(def => ({ userId, ...def })));
        })().finally(() => {
          seedingUsers.delete(userId);
        });
        seedingUsers.set(userId, seedPromise);
      }
      await seedPromise;

      userAccounts = await db.query.accounts.findMany({
        where: (a, { eq: eqFn }) => eqFn(a.userId, userId),
        orderBy: (a, { desc, asc }) => [desc(a.isDefault), asc(a.name)],
      });
    } else if (!userAccounts.some(a => a.type === 'custody')) {
      // Auto-provision dedicated Kantong Titipan pocket for existing users so it appears on Dashboard
      let custodyPromise = seedingCustodyUsers.get(userId);
      if (!custodyPromise) {
        custodyPromise = (async () => {
          const existingCustody = await db.query.accounts.findFirst({
            where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.userId, userId), eFn(a.type, 'custody')),
            columns: { id: true },
          });
          if (existingCustody) return;

          await db.insert(accounts).values({
            userId,
            name: 'Kantong Titipan',
            type: 'custody',
            initialBalance: 0,
            color: '#4f46e5',
            icon: 'ShieldCheck',
            isDefault: false,
          });
        })().finally(() => {
          seedingCustodyUsers.delete(userId);
        });
        seedingCustodyUsers.set(userId, custodyPromise);
      }
      await custodyPromise;

      userAccounts = await db.query.accounts.findMany({
        where: (a, { eq: eqFn }) => eqFn(a.userId, userId),
        orderBy: (a, { desc, asc }) => [desc(a.isDefault), asc(a.name)],
      });
    }

    await processDueBankAdminFees(userId, userAccounts);

    // Aggregate income/expense/transfer per account directly in PostgreSQL
    // instead of streaming every user transaction row into Node.js memory.
    const aggResult: any = await db.execute(sql`
      SELECT
        acc_id,
        COALESCE(SUM(inc), 0)::text AS total_income,
        COALESCE(SUM(exp), 0)::text AS total_expense
      FROM (
        SELECT
          account_id AS acc_id,
          CASE WHEN type = 'income' THEN amount ELSE 0 END AS inc,
          CASE WHEN type IN ('expense', 'transfer') THEN amount ELSE 0 END AS exp
        FROM transactions
        WHERE user_id = ${userId} AND account_id IS NOT NULL
        UNION ALL
        SELECT
          to_account_id AS acc_id,
          amount AS inc,
          0 AS exp
        FROM transactions
        WHERE user_id = ${userId} AND type = 'transfer' AND to_account_id IS NOT NULL
      ) agg
      GROUP BY acc_id
    `);

    const aggRows: Array<{ acc_id: string; total_income: string; total_expense: string }> =
      aggResult?.rows || (Array.isArray(aggResult) ? aggResult : []);
    const totalsByAccount = new Map<string, { totalIncome: number; totalExpense: number }>();
    for (const row of aggRows) {
      totalsByAccount.set(String(row.acc_id), {
        totalIncome: Number(row.total_income) || 0,
        totalExpense: Number(row.total_expense) || 0,
      });
    }

    const result: AccountWithBalance[] = userAccounts.map((acc) => {
      const totals = totalsByAccount.get(acc.id);
      const totalIncome = totals?.totalIncome || 0;
      const totalExpense = totals?.totalExpense || 0;
      const balance = acc.initialBalance + totalIncome - totalExpense;

      return {
        ...acc,
        balance,
        totalIncome,
        totalExpense,
      };
    });

    return { success: true, data: result };
  } catch (error) {
    console.error('getAccounts error:', error);
    return { success: false, data: [] };
  }
}

export async function createAccount(data: unknown) {
  try {
    const validated = AccountSchema.parse(data);
    const userId = await getUserId();

    const isNonOperational = validated.type === 'custody' || validated.type === 'savings';
    const isNonBank = validated.type === 'cash' || validated.type === 'custody';
    const safeIsDefault = isNonOperational ? false : validated.isDefault;

    if (safeIsDefault) {
      await db.update(accounts)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(accounts.userId, userId));
    }

    const [created] = await db.insert(accounts).values({
      userId,
      ...validated,
      isDefault: safeIsDefault,
      interestRate: isNonBank ? 0 : validated.interestRate,
      monthlyAdminFee: isNonBank ? 0 : validated.monthlyAdminFee,
    }).returning();

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/debts');
    safeRevalidate('/reports');
    safeRevalidate('/admin');

    return { success: true, data: created };
  } catch (error: any) {
    console.error('createAccount error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data tidak valid.' };
    }
    return { success: false, error: 'Gagal membuat dompet / rekening baru.' };
  }
}

export async function updateAccount(id: string, data: unknown) {
  try {
    const validated = AccountSchema.parse(data);
    const userId = await getUserId();

    const existing = await db.query.accounts.findFirst({
      where: (a, { and: andFn, eq: eqFn }) => andFn(eqFn(a.id, id), eqFn(a.userId, userId)),
    });
    if (!existing) {
      return { success: false, error: 'Dompet tidak ditemukan.' };
    }

    // Prevent leaving user with 0 default accounts or setting non-operational pocket as default
    const isNonOperational = validated.type === 'custody' || validated.type === 'savings';
    const isNonBank = validated.type === 'cash' || validated.type === 'custody';
    let nextIsDefault = isNonOperational ? false : validated.isDefault;
    if (existing.isDefault && !nextIsDefault && !isNonOperational) {
      const otherDefault = await db.query.accounts.findFirst({
        where: (a, { and: andFn, eq: eqFn, ne: neFn }) =>
          andFn(eqFn(a.userId, userId), neFn(a.id, id), eqFn(a.isDefault, true)),
      });
      if (!otherDefault) {
        nextIsDefault = true;
      }
    }

    if (nextIsDefault) {
      await db.update(accounts)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(accounts.userId, userId));
    }

    await db.update(accounts)
      .set({
        ...validated,
        isDefault: nextIsDefault,
        interestRate: isNonBank ? 0 : validated.interestRate,
        monthlyAdminFee: isNonBank ? 0 : validated.monthlyAdminFee,
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));

    if (existing.type === 'savings' || validated.type === 'savings') {
      await syncPrimaryGoalWithSavingsWallet(userId);
    }

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/debts');
    safeRevalidate('/reports');
    safeRevalidate('/admin');

    return { success: true };
  } catch (error: any) {
    console.error('updateAccount error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data tidak valid.' };
    }
    return { success: false, error: 'Gagal memperbarui dompet / rekening.' };
  }
}

export async function deleteAccount(id: string) {
  try {
    const userId = await getUserId();

    const acc = await db.query.accounts.findFirst({
      where: (a, { and: andFn, eq: eqFn }) => andFn(eqFn(a.id, id), eqFn(a.userId, userId)),
    });

    if (!acc) {
      return { success: false, error: 'Dompet tidak ditemukan.' };
    }

    if (acc.isDefault) {
      return { success: false, error: 'Dompet default utama tidak dapat dihapus. Jadikan dompet lain default terlebih dahulu.' };
    }

    // Prevent deleting wallets with existing transactions/transfers (prevents orphaned transfers becoming fake savings)
    const linkedTx = await db.query.transactions.findFirst({
      where: (t, { and: andFn, eq: eqFn, or: orFn }) =>
        andFn(eqFn(t.userId, userId), orFn(eqFn(t.accountId, id), eqFn(t.toAccountId, id))),
      columns: { id: true },
    });
    if (linkedTx) {
      return {
        success: false,
        error: 'Dompet ini masih memiliki riwayat transaksi atau transfer. Pindahkan atau hapus transaksinya terlebih dahulu sebelum menghapus dompet.',
      };
    }

    try {
      const linkedCustody = await db.query.custodyFunds.findFirst({
        where: (c, { and: aFn, eq: eFn, ne: neFn }) =>
          aFn(eFn(c.userId, userId), eFn(c.accountId, id), neFn(c.status, 'returned')),
        columns: { id: true },
      });
      if (linkedCustody) {
        return {
          success: false,
          error: 'Dompet ini masih menampung Uang Titipan aktif. Selesaikan atau hapus catatan titipannya terlebih dahulu.',
        };
      }
      const linkedReceivable = await db.query.receivables.findFirst({
        where: (r, { and: aFn, eq: eFn, ne: neFn }) =>
          aFn(eFn(r.userId, userId), eFn(r.accountId, id), neFn(r.status, 'paid')),
        columns: { id: true },
      });
      if (linkedReceivable) {
        return {
          success: false,
          error: 'Dompet ini masih terhubung ke catatan Piutang aktif.',
        };
      }
    } catch {
      // Ignore if tables do not exist
    }

    await db.delete(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/debts');
    safeRevalidate('/reports');
    safeRevalidate('/admin');

    return { success: true };
  } catch (error) {
    console.error('deleteAccount error:', error);
    return { success: false, error: 'Gagal menghapus dompet.' };
  }
}

export async function transferBetweenAccounts(data: unknown) {
  try {
    const validated = TransferSchema.parse(data);
    const userId = await getUserId();

    if (validated.fromAccountId === validated.toAccountId) {
      return { success: false, error: 'Dompet asal dan dompet tujuan tidak boleh sama.' };
    }

    const [fromAcc, toAcc] = await Promise.all([
      db.query.accounts.findFirst({
        where: (a, { and: andFn, eq: eqFn }) => andFn(eqFn(a.id, validated.fromAccountId), eqFn(a.userId, userId)),
      }),
      db.query.accounts.findFirst({
        where: (a, { and: andFn, eq: eqFn }) => andFn(eqFn(a.id, validated.toAccountId), eqFn(a.userId, userId)),
      }),
    ]);

    if (!fromAcc || !toAcc) {
      return { success: false, error: 'Dompet asal atau dompet tujuan tidak ditemukan.' };
    }
    if (fromAcc.type === 'custody' || toAcc.type === 'custody') {
      return {
        success: false,
        error: 'Dana Kantong Titipan dikelola melalui menu Utang & Piutang → Tab Titipan agar catatan penitip tetap akurat.',
      };
    }

    // Determine intuitive transaction name
    let defaultTxName = `Transfer: ${fromAcc.name} → ${toAcc.name}`;
    if (fromAcc.type === 'bank' && toAcc.type === 'cash') {
      defaultTxName = `Tarik Tunai: ${fromAcc.name} → Tunai`;
    } else if (fromAcc.type === 'cash' && toAcc.type === 'bank') {
      defaultTxName = `Setor Tunai: Tunai → ${toAcc.name}`;
    }

    const txName = validated.name?.trim() || defaultTxName;

    // Insert inter-wallet transfer transaction
    const [tx] = await db.insert(transactions).values({
      userId,
      type: 'transfer',
      name: txName,
      amount: validated.amount,
      accountId: validated.fromAccountId,
      toAccountId: validated.toAccountId,
      transactionDate: validated.transactionDate,
      note: validated.note || txName,
    }).returning();

    // If either source or destination is a savings wallet, auto-sync primary savings goal
    if (fromAcc.type === 'savings' || toAcc.type === 'savings') {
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

    return { success: true, data: tx };
  } catch (error: any) {
    console.error('transferBetweenAccounts error:', error);
    if (error?.name === 'ZodError') {
      return { success: false, error: error.errors?.[0]?.message || 'Data transfer tidak valid.' };
    }
    return { success: false, error: 'Gagal melakukan transfer saldo.' };
  }
}
