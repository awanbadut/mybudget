'use server';

import { db } from '@/db';
import { receivables, receivablePayments, transactions } from '@/db/schema';
import { safeRevalidate, getUserId } from '@/lib/server-utils';
import { syncPrimaryGoalWithSavingsWallet } from '@/lib/savings-sync';
import { getJakartaTodayString } from '@/lib/dates';
import { eq, and, sql } from 'drizzle-orm';
import { z } from 'zod';

const CreateReceivableSchema = z.object({
  borrowerName: z.string().trim().min(1, 'Nama peminjam wajib diisi').max(255),
  description: z.string().trim().max(500).optional().nullable(),
  totalAmount: z.number().int().positive('Nominal harus lebih dari 0'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  accountId: z.string().uuid().optional().nullable().or(z.literal('')),
  deductFromWallet: z.boolean().optional().default(true),
});

const RecordPaymentSchema = z.object({
  receivableId: z.string().uuid('ID piutang tidak valid'),
  amount: z.number().int().positive('Nominal pembayaran harus lebih dari 0'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  accountId: z.string().uuid().optional().nullable().or(z.literal('')),
  note: z.string().trim().max(300).optional().nullable(),
});

let receivablesTablesReady = false;
async function ensureReceivablesTables() {
  if (receivablesTablesReady) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS receivables (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        borrower_name VARCHAR(255) NOT NULL,
        description TEXT,
        total_amount BIGINT NOT NULL,
        paid_amount BIGINT NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        due_date DATE,
        account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
        lend_transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS receivables_user_id_idx ON receivables(user_id);
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS receivables_user_status_idx ON receivables(user_id, status);
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS receivable_payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        receivable_id UUID NOT NULL REFERENCES receivables(id) ON DELETE CASCADE,
        amount BIGINT NOT NULL,
        payment_date DATE NOT NULL,
        account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
        transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
        note TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS receivable_payments_receivable_id_idx ON receivable_payments(receivable_id);
    `);
    receivablesTablesReady = true;
  } catch (err) {
    console.error('ensureReceivablesTables error:', err);
  }
}

export async function getReceivables() {
  try {
    await ensureReceivablesTables();
    const userId = await getUserId();
    const rows = await db.query.receivables.findMany({
      where: (r, { eq: eqFn }) => eqFn(r.userId, userId),
      with: {
        account: { columns: { id: true, name: true, type: true } },
        payments: {
          with: {
            account: { columns: { id: true, name: true, type: true } },
          },
          orderBy: (p, { desc }) => [desc(p.paymentDate), desc(p.createdAt)],
        },
      },
      orderBy: (r, { asc, desc }) => [asc(r.status), desc(r.createdAt)],
    });
    return { success: true, data: rows };
  } catch (error) {
    console.error('getReceivables error:', error);
    return { success: false, data: [] };
  }
}

export async function createReceivable(data: unknown) {
  try {
    await ensureReceivablesTables();
    const parsed = CreateReceivableSchema.parse(data);
    const userId = await getUserId();

    const accountId = parsed.accountId || null;
    if (accountId) {
      const acc = await db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId), eFn(a.userId, userId)),
        columns: { id: true, type: true },
      });
      if (!acc) {
        return { success: false, error: 'Dompet tidak valid atau bukan milik akun ini.' };
      }
      if (acc.type === 'custody') {
        return { success: false, error: 'Kantong Titipan tidak dapat digunakan untuk talangan/piutang pribadi.' };
      }
    }

    let lendTransactionId: string | null = null;
    if (parsed.deductFromWallet && accountId) {
      const today = getJakartaTodayString();
      const [tx] = await db
        .insert(transactions)
        .values({
          userId,
          accountId,
          toAccountId: null,
          categoryId: null,
          type: 'expense',
          name: `Talangan / Piutang: ${parsed.borrowerName}`,
          amount: parsed.totalAmount,
          transactionDate: today,
          note: parsed.description || 'Pencatatan talangan / piutang keluar',
        })
        .returning({ id: transactions.id });
      lendTransactionId = tx?.id || null;
    }

    await db.insert(receivables).values({
      userId,
      borrowerName: parsed.borrowerName,
      description: parsed.description || null,
      totalAmount: parsed.totalAmount,
      paidAmount: 0,
      status: 'active',
      dueDate: parsed.dueDate || null,
      accountId,
      lendTransactionId,
    });

    await syncPrimaryGoalWithSavingsWallet(userId);
    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true };
  } catch (error: any) {
    console.error('createReceivable error:', error);
    return { success: false, error: error?.issues?.[0]?.message || 'Gagal mencatat piutang.' };
  }
}

export async function recordReceivablePayment(data: unknown) {
  try {
    await ensureReceivablesTables();
    const parsed = RecordPaymentSchema.parse(data);
    const userId = await getUserId();

    const target = await db.query.receivables.findFirst({
      where: (r, { and: aFn, eq: eFn }) => aFn(eFn(r.id, parsed.receivableId), eFn(r.userId, userId)),
    });
    if (!target) {
      return { success: false, error: 'Data piutang tidak ditemukan.' };
    }

    const remaining = Math.max(0, target.totalAmount - target.paidAmount);
    if (target.status === 'paid' || remaining <= 0) {
      return { success: false, error: 'Piutang ini sudah lunas sepenuhnya.' };
    }
    if (parsed.amount > remaining) {
      return {
        success: false,
        error: `Nominal melebihi sisa piutang (maks. Rp ${remaining.toLocaleString('id-ID')}).`,
      };
    }

    const accountId = parsed.accountId || null;
    if (accountId) {
      const acc = await db.query.accounts.findFirst({
        where: (a, { and: aFn, eq: eFn }) => aFn(eFn(a.id, accountId), eFn(a.userId, userId)),
        columns: { id: true, type: true },
      });
      if (!acc) {
        return { success: false, error: 'Dompet penerima tidak valid.' };
      }
      if (acc.type === 'custody') {
        return { success: false, error: 'Pelunasan piutang pribadi tidak bisa masuk ke Kantong Titipan.' };
      }
    }

    const paymentDate = parsed.paymentDate || getJakartaTodayString();
    let transactionId: string | null = null;
    if (accountId) {
      const [tx] = await db
        .insert(transactions)
        .values({
          userId,
          accountId,
          toAccountId: null,
          categoryId: null,
          type: 'income',
          name: `Pelunasan Piutang: ${target.borrowerName}`,
          amount: parsed.amount,
          transactionDate: paymentDate,
          note: parsed.note || target.description || 'Pengembalian uang talangan / piutang',
        })
        .returning({ id: transactions.id });
      transactionId = tx?.id || null;
    }

    await db.insert(receivablePayments).values({
      receivableId: target.id,
      amount: parsed.amount,
      paymentDate,
      accountId,
      transactionId,
      note: parsed.note || null,
    });

    const [updatedRec] = await db
      .update(receivables)
      .set({
        paidAmount: sql`${receivables.paidAmount} + ${parsed.amount}`,
        status: sql`CASE WHEN ${receivables.paidAmount} + ${parsed.amount} >= ${receivables.totalAmount} THEN 'paid' ELSE 'active' END`,
        updatedAt: new Date(),
      })
      .where(and(eq(receivables.id, target.id), eq(receivables.userId, userId)))
      .returning({ status: receivables.status });

    const newStatus = updatedRec?.status || (target.paidAmount + parsed.amount >= target.totalAmount ? 'paid' : 'active');
    await syncPrimaryGoalWithSavingsWallet(userId);

    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true, isFullyPaid: newStatus === 'paid' };
  } catch (error: any) {
    console.error('recordReceivablePayment error:', error);
    return { success: false, error: error?.issues?.[0]?.message || 'Gagal mencatat pelunasan.' };
  }
}

export async function deleteReceivablePayment(paymentId: string) {
  try {
    await ensureReceivablesTables();
    const userId = await getUserId();

    const payment = await db.query.receivablePayments.findFirst({
      where: (p, { eq: eFn }) => eFn(p.id, paymentId),
      with: { receivable: true },
    });
    if (!payment || !payment.receivable || payment.receivable.userId !== userId) {
      return { success: false, error: 'Data pembayaran tidak ditemukan.' };
    }

    await db.delete(receivablePayments).where(eq(receivablePayments.id, paymentId));

    if (payment.transactionId) {
      await db
        .delete(transactions)
        .where(and(eq(transactions.id, payment.transactionId), eq(transactions.userId, userId)));
    }

    const newPaid = Math.max(0, payment.receivable.paidAmount - payment.amount);
    const newStatus = newPaid >= payment.receivable.totalAmount ? 'paid' : 'active';

    await db
      .update(receivables)
      .set({
        paidAmount: newPaid,
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(receivables.id, payment.receivable.id), eq(receivables.userId, userId)));

    await syncPrimaryGoalWithSavingsWallet(userId);
    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('deleteReceivablePayment error:', error);
    return { success: false, error: 'Gagal menghapus riwayat pembayaran.' };
  }
}

export async function deleteReceivable(id: string) {
  try {
    await ensureReceivablesTables();
    const userId = await getUserId();

    const target = await db.query.receivables.findFirst({
      where: (r, { and: aFn, eq: eFn }) => aFn(eFn(r.id, id), eFn(r.userId, userId)),
      with: { payments: true },
    });
    if (!target) {
      return { success: false, error: 'Data piutang tidak ditemukan.' };
    }

    // Delete linked payment transactions first
    for (const p of target.payments || []) {
      if (p.transactionId) {
        await db
          .delete(transactions)
          .where(and(eq(transactions.id, p.transactionId), eq(transactions.userId, userId)));
      }
    }

    await db.delete(receivablePayments).where(eq(receivablePayments.receivableId, target.id));
    await db.delete(receivables).where(and(eq(receivables.id, target.id), eq(receivables.userId, userId)));

    if (target.lendTransactionId) {
      await db
        .delete(transactions)
        .where(and(eq(transactions.id, target.lendTransactionId), eq(transactions.userId, userId)));
    }

    await syncPrimaryGoalWithSavingsWallet(userId);
    safeRevalidate('/debts');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/reports');
    safeRevalidate('/admin');
    safeRevalidate('/');
    return { success: true };
  } catch (error) {
    console.error('deleteReceivable error:', error);
    return { success: false, error: 'Gagal menghapus catatan piutang.' };
  }
}
