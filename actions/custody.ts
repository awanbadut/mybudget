'use server';

import { db } from '@/db';
import { accounts, custodyFunds, custodyReturns, transactions } from '@/db/schema';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { syncPrimaryGoalWithSavingsWallet } from '@/lib/savings-sync';
import { getJakartaTodayString } from '@/lib/dates';
import { eq, and, sql } from 'drizzle-orm';
import { z } from 'zod';

const CreateCustodyFundSchema = z.object({
  ownerName: z.string().trim().min(1, 'Nama penitip wajib diisi').max(255),
  description: z.string().trim().max(500).optional().nullable(),
  totalAmount: z.number().int().positive('Nominal harus lebih dari 0'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  accountId: z.string().uuid().optional().nullable().or(z.literal('')),
  creditToWallet: z.boolean().optional().default(true),
});

const RecordCustodyReturnSchema = z.object({
  custodyId: z.string().uuid('ID titipan tidak valid'),
  amount: z.number().int().positive('Nominal pengembalian harus lebih dari 0'),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  accountId: z.string().uuid().optional().nullable().or(z.literal('')),
  note: z.string().trim().max(300).optional().nullable(),
});

let custodyTablesReady = false;
async function ensureCustodyTables() {
  if (custodyTablesReady) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS custody_funds (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        owner_name VARCHAR(255) NOT NULL,
        description TEXT,
        total_amount BIGINT NOT NULL,
        returned_amount BIGINT NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        due_date DATE,
        account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
        deposit_transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS custody_funds_user_id_idx ON custody_funds(user_id);
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS custody_funds_user_status_idx ON custody_funds(user_id, status);
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS custody_returns (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        custody_id UUID NOT NULL REFERENCES custody_funds(id) ON DELETE CASCADE,
        amount BIGINT NOT NULL,
        return_date DATE NOT NULL,
        account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
        transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
        note TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS custody_returns_custody_id_idx ON custody_returns(custody_id);
    `);
    custodyTablesReady = true;
  } catch (err) {
    console.error('ensureCustodyTables error:', err);
  }
}

export async function getCustodyFunds() {
  try {
    await ensureCustodyTables();
    const userId = await getUserId();
    const rows = await db.query.custodyFunds.findMany({
      where: (c, { eq: eqFn }) => eqFn(c.userId, userId),
      with: {
        account: { columns: { id: true, name: true, type: true } },
        returns: {
          with: {
            account: { columns: { id: true, name: true, type: true } },
          },
          orderBy: (r, { desc }) => [desc(r.returnDate), desc(r.createdAt)],
        },
      },
      orderBy: (c, { asc, desc }) => [asc(c.status), desc(c.createdAt)],
    });
    return { success: true, data: rows };
  } catch (error) {
    console.error('getCustodyFunds error:', error);
    return { success: false, data: [] };
  }
}

async function ensureDefaultCustodyAccountInternal(userId: string): Promise<string> {
  const existing = await db.query.accounts.findFirst({
    where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.userId, userId), eFn(a.type, 'custody')),
    columns: { id: true },
  });
  if (existing) return existing.id;

  const [created] = await db
    .insert(accounts)
    .values({
      userId,
      name: 'Kantong Titipan',
      type: 'custody',
      initialBalance: 0,
      color: '#4f46e5',
      icon: 'ShieldCheck',
      isDefault: false,
    })
    .returning({ id: accounts.id });
  return created.id;
}

export async function createCustodyFund(data: unknown) {
  try {
    await ensureCustodyTables();
    const parsed = CreateCustodyFundSchema.parse(data);
    const userId = await getUserId();

    let accountId = parsed.accountId || null;
    let targetAccountType: string | null = null;

    if (!accountId && parsed.creditToWallet) {
      accountId = await ensureDefaultCustodyAccountInternal(userId);
      targetAccountType = 'custody';
    } else if (accountId) {
      const acc = await db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId!), eFn(a.userId, userId)),
        columns: { id: true, type: true },
      });
      if (!acc) {
        return { success: false, error: 'Dompet tidak valid atau bukan milik akun ini.' };
      }
      targetAccountType = acc.type;
    }

    let depositTransactionId: string | null = null;
    if (parsed.creditToWallet && accountId) {
      const today = getJakartaTodayString();
      const noteText = parsed.description
        ? `[Titipan] ${parsed.description}`
        : `[Titipan] Dana titipan dari ${parsed.ownerName}`;

      // Recorded as one-way transfer into toAccountId so wallet physical balance increases
      // without polluting personal income or budget cashflow reports.
      const [tx] = await db
        .insert(transactions)
        .values({
          userId,
          accountId: null,
          toAccountId: accountId,
          categoryId: null,
          type: 'transfer',
          name: `Terima Titipan: ${parsed.ownerName}`,
          amount: parsed.totalAmount,
          transactionDate: today,
          note: noteText,
        })
        .returning({ id: transactions.id });
      depositTransactionId = tx?.id || null;

      if (targetAccountType === 'savings') {
        await syncPrimaryGoalWithSavingsWallet(userId);
      }
    }

    await db.insert(custodyFunds).values({
      userId,
      ownerName: parsed.ownerName,
      description: parsed.description || null,
      totalAmount: parsed.totalAmount,
      returnedAmount: 0,
      status: 'active',
      dueDate: parsed.dueDate || null,
      accountId,
      depositTransactionId,
    });

    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true };
  } catch (error: any) {
    console.error('createCustodyFund error:', error);
    return { success: false, error: error?.issues?.[0]?.message || 'Gagal mencatat uang titipan.' };
  }
}

export async function recordCustodyReturn(data: unknown) {
  try {
    await ensureCustodyTables();
    const parsed = RecordCustodyReturnSchema.parse(data);
    const userId = await getUserId();

    const target = await db.query.custodyFunds.findFirst({
      where: (c, { and: aFn, eq: eFn }) => aFn(eFn(c.id, parsed.custodyId), eFn(c.userId, userId)),
      with: { account: { columns: { id: true, type: true, name: true } } },
    });
    if (!target) {
      return { success: false, error: 'Data uang titipan tidak ditemukan.' };
    }

    const remaining = Math.max(0, target.totalAmount - target.returnedAmount);
    if (target.status === 'returned' || remaining <= 0) {
      return { success: false, error: 'Uang titipan ini sudah dikembalikan sepenuhnya.' };
    }
    if (parsed.amount > remaining) {
      return {
        success: false,
        error: `Nominal melebihi sisa titipan aktif (maks. Rp ${remaining.toLocaleString('id-ID')}).`,
      };
    }

    const accountId = parsed.accountId || null;
    let sourceAccountType: string | null = null;
    if (accountId) {
      const acc = await db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId), eFn(a.userId, userId)),
        columns: { id: true, type: true },
      });
      if (!acc) {
        return { success: false, error: 'Dompet asal pengembalian tidak valid.' };
      }
      sourceAccountType = acc.type;

      // Prevent cross-pocket mismatch between dedicated custody pocket and operational wallets
      const targetInCustody = target.account?.type === 'custody';
      if (targetInCustody && sourceAccountType !== 'custody') {
        return {
          success: false,
          error: `Titipan ini tersimpan di ${target.account?.name || 'Kantong Titipan'}. Pilih kantong tersebut sebagai sumber pengembalian agar saldo tetap sinkron.`,
        };
      }
      if (!targetInCustody && sourceAccountType === 'custody') {
        return {
          success: false,
          error: `Titipan ini tersimpan di ${target.account?.name || 'rekening bank'}. Pilih rekening bank/operasional sebagai sumber pengembalian.`,
        };
      }
    }

    const returnDate = parsed.returnDate || getJakartaTodayString();
    let transactionId: string | null = null;
    if (accountId) {
      const noteText = parsed.note
        ? `[Titipan] ${parsed.note}`
        : target.description
        ? `[Titipan] Pengembalian: ${target.description}`
        : `[Titipan] Pengembalian titipan ke ${target.ownerName}`;

      // Recorded as one-way transfer out of accountId so physical wallet balance decreases
      // without polluting personal expense or budget categories.
      const [tx] = await db
        .insert(transactions)
        .values({
          userId,
          accountId,
          toAccountId: null,
          categoryId: null,
          type: 'transfer',
          name: `Kembalikan Titipan: ${target.ownerName}`,
          amount: parsed.amount,
          transactionDate: returnDate,
          note: noteText,
        })
        .returning({ id: transactions.id });
      transactionId = tx?.id || null;

      if (sourceAccountType === 'savings') {
        await syncPrimaryGoalWithSavingsWallet(userId);
      }
    }

    await db.insert(custodyReturns).values({
      custodyId: target.id,
      amount: parsed.amount,
      returnDate,
      accountId,
      transactionId,
      note: parsed.note || null,
    });

    const [updatedFund] = await db
      .update(custodyFunds)
      .set({
        returnedAmount: sql`${custodyFunds.returnedAmount} + ${parsed.amount}`,
        status: sql`CASE WHEN ${custodyFunds.returnedAmount} + ${parsed.amount} >= ${custodyFunds.totalAmount} THEN 'returned' ELSE 'active' END`,
        updatedAt: new Date(),
      })
      .where(and(eq(custodyFunds.id, target.id), eq(custodyFunds.userId, userId)))
      .returning({ status: custodyFunds.status });

    const newStatus = updatedFund?.status || (target.returnedAmount + parsed.amount >= target.totalAmount ? 'returned' : 'active');

    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/reports');
    safeRevalidate('/');
    return { success: true, isFullyReturned: newStatus === 'returned' };
  } catch (error: any) {
    console.error('recordCustodyReturn error:', error);
    return { success: false, error: error?.issues?.[0]?.message || 'Gagal mencatat pengembalian titipan.' };
  }
}

export async function deleteCustodyReturn(returnId: string) {
  try {
    await ensureCustodyTables();
    const userId = await getUserId();

    const ret = await db.query.custodyReturns.findFirst({
      where: (r, { eq: eFn }) => eFn(r.id, returnId),
      with: {
        custody: true,
        account: { columns: { type: true } },
      },
    });
    if (!ret || !ret.custody || ret.custody.userId !== userId) {
      return { success: false, error: 'Data pengembalian tidak ditemukan.' };
    }

    await db.delete(custodyReturns).where(eq(custodyReturns.id, returnId));

    if (ret.transactionId) {
      await db
        .delete(transactions)
        .where(and(eq(transactions.id, ret.transactionId), eq(transactions.userId, userId)));
      if (ret.account?.type === 'savings') {
        await syncPrimaryGoalWithSavingsWallet(userId);
      }
    }

    const newReturned = Math.max(0, ret.custody.returnedAmount - ret.amount);
    const newStatus = newReturned >= ret.custody.totalAmount ? 'returned' : 'active';

    await db
      .update(custodyFunds)
      .set({
        returnedAmount: newReturned,
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(custodyFunds.id, ret.custody.id), eq(custodyFunds.userId, userId)));

    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('deleteCustodyReturn error:', error);
    return { success: false, error: 'Gagal membatalkan riwayat pengembalian.' };
  }
}

export async function deleteCustodyFund(id: string) {
  try {
    await ensureCustodyTables();
    const userId = await getUserId();

    const target = await db.query.custodyFunds.findFirst({
      where: (c, { and: aFn, eq: eFn }) => aFn(eFn(c.id, id), eFn(c.userId, userId)),
      with: {
        account: { columns: { type: true } },
        returns: {
          with: { account: { columns: { type: true } } },
        },
      },
    });
    if (!target) {
      return { success: false, error: 'Data uang titipan tidak ditemukan.' };
    }

    let touchedSavings = target.account?.type === 'savings';

    for (const r of target.returns || []) {
      if (r.transactionId) {
        await db
          .delete(transactions)
          .where(and(eq(transactions.id, r.transactionId), eq(transactions.userId, userId)));
        if (r.account?.type === 'savings') touchedSavings = true;
      }
    }

    await db.delete(custodyReturns).where(eq(custodyReturns.custodyId, target.id));
    await db.delete(custodyFunds).where(and(eq(custodyFunds.id, target.id), eq(custodyFunds.userId, userId)));

    if (target.depositTransactionId) {
      await db
        .delete(transactions)
        .where(and(eq(transactions.id, target.depositTransactionId), eq(transactions.userId, userId)));
    }

    if (touchedSavings) {
      await syncPrimaryGoalWithSavingsWallet(userId);
    }

    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('deleteCustodyFund error:', error);
    return { success: false, error: 'Gagal menghapus catatan uang titipan.' };
  }
}
