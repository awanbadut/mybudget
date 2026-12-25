'use server';

import { db } from '@/db';
import {
  transactions,
  budgets,
  savingsGoals,
  savingsTransactions,
  debts,
  debtInstallments,
  categories,
  accounts,
  recurringTransactions,
  receivables,
  receivablePayments,
  custodyFunds,
  custodyReturns,
} from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getUserId, safeRevalidate } from '@/lib/server-utils';
import { ExportSchema } from '@/lib/validation';

export async function importData(jsonData: unknown) {
  try {
    const userId = await getUserId();
    const parsed = ExportSchema.parse(jsonData);

    let imported = 0;

    // 1. Map & restore categories
    const userCategories = await db.query.categories.findMany({
      where: (c, { eq: e }) => e(c.userId, userId),
    });
    const catMap: Record<string, string> = {};
    for (const impCat of parsed.categories || []) {
      const existing = userCategories.find(
        c => c.name.toLowerCase() === impCat.name.toLowerCase() && c.type === impCat.type
      );
      if (existing) {
        catMap[impCat.id] = existing.id;
      } else {
        const [newCat] = await db.insert(categories).values({
          userId,
          name: impCat.name,
          type: impCat.type,
          color: impCat.color ?? '#94a3b8',
          icon: impCat.icon ?? 'MoreHorizontal',
        }).returning();
        catMap[impCat.id] = newCat.id;
        userCategories.push(newCat);
      }
    }

    // 2. Map & restore accounts (supports v2.0 exports and gracefully falls back to default wallet for v1.0)
    const userAccounts = await db.query.accounts.findMany({
      where: (a, { eq: e }) => e(a.userId, userId),
      orderBy: (a, { desc, asc }) => [desc(a.isDefault), asc(a.name)],
    });
    const existingTxCount = (
      await db.query.transactions.findMany({
        where: (t, { eq: e }) => e(t.userId, userId),
        columns: { id: true },
        limit: 1,
      })
    ).length;

    const accMap: Record<string, string> = {};
    for (const impAcc of parsed.accounts || []) {
      const existing = userAccounts.find(
        a => a.name.toLowerCase() === impAcc.name.toLowerCase()
      );
      if (existing) {
        accMap[impAcc.id] = existing.id;
        // Restore initial balance & bank interest/admin metadata on empty freshly-seeded wallets
        if (existingTxCount === 0 && existing.initialBalance === 0) {
          await db
            .update(accounts)
            .set({
              initialBalance: impAcc.initialBalance || 0,
              interestRate: impAcc.interestRate ?? existing.interestRate ?? 0,
              taxRate: impAcc.taxRate ?? existing.taxRate ?? 20,
              interestPayoutFrequency: impAcc.interestPayoutFrequency ?? existing.interestPayoutFrequency ?? 'monthly',
              interestPayoutDay: impAcc.interestPayoutDay ?? existing.interestPayoutDay ?? 1,
              monthlyAdminFee: impAcc.monthlyAdminFee ?? existing.monthlyAdminFee ?? 0,
              adminFeeDay: impAcc.adminFeeDay ?? existing.adminFeeDay ?? 0,
              lastAdminFeeMonth: impAcc.lastAdminFeeMonth ?? existing.lastAdminFeeMonth ?? null,
              updatedAt: new Date(),
            })
            .where(eq(accounts.id, existing.id));
        }
      } else {
        const [newAcc] = await db.insert(accounts).values({
          userId,
          name: impAcc.name,
          type: impAcc.type || 'bank',
          accountNumber: impAcc.accountNumber ?? null,
          initialBalance: impAcc.initialBalance || 0,
          color: impAcc.color ?? '#2563eb',
          icon: impAcc.icon ?? 'Wallet',
          isDefault: userAccounts.length === 0 ? Boolean(impAcc.isDefault) : false,
          interestRate: impAcc.interestRate ?? 0,
          taxRate: impAcc.taxRate ?? 20,
          interestPayoutFrequency: impAcc.interestPayoutFrequency ?? 'monthly',
          interestPayoutDay: impAcc.interestPayoutDay ?? 1,
          monthlyAdminFee: impAcc.monthlyAdminFee ?? 0,
          adminFeeDay: impAcc.adminFeeDay ?? 0,
          lastAdminFeeMonth: impAcc.lastAdminFeeMonth ?? null,
        }).returning();
        accMap[impAcc.id] = newAcc.id;
        userAccounts.push(newAcc);
      }
    }
    const defaultAccountId =
      userAccounts.find(a => a.type !== 'custody' && a.type !== 'savings' && a.isDefault)?.id ||
      userAccounts.find(a => a.type !== 'custody' && a.type !== 'savings')?.id ||
      userAccounts[0]?.id ||
      null;

    // 3. Deduplicate & restore transactions (tracking oldId -> newId for relational links)
    const existingTxs = await db.query.transactions.findMany({
      where: (t, { eq: e }) => e(t.userId, userId),
      columns: { id: true, name: true, amount: true, type: true, transactionDate: true, note: true },
    });
    const txFpToId = new Map<string, string>(
      existingTxs.map(t => [`${t.transactionDate}|${t.type}|${t.amount}|${t.name}|${t.note || ''}`, t.id])
    );
    const txMap: Record<string, string> = {};

    for (const tx of parsed.transactions || []) {
      const fp = `${tx.transactionDate}|${tx.type}|${tx.amount}|${tx.name}|${tx.note || ''}`;
      const existingId = txFpToId.get(fp);
      if (existingId) {
        if (tx.id) txMap[tx.id] = existingId;
        continue;
      }

      const mappedCatId = tx.categoryId ? (catMap[tx.categoryId] ?? null) : null;
      const mappedAccId = tx.accountId
        ? (accMap[tx.accountId] ?? defaultAccountId)
        : (tx.type === 'transfer' ? null : defaultAccountId);
      const mappedToAccId = tx.type === 'transfer' && tx.toAccountId ? (accMap[tx.toAccountId] ?? null) : null;

      try {
        const [insertedTx] = await db.insert(transactions).values({
          userId,
          categoryId: mappedCatId,
          accountId: mappedAccId,
          toAccountId: mappedToAccId,
          type: tx.type,
          name: tx.name,
          amount: tx.amount,
          transactionDate: tx.transactionDate,
          note: tx.note ?? null,
        }).returning({ id: transactions.id });
        if (insertedTx) {
          txFpToId.set(fp, insertedTx.id);
          if (tx.id) txMap[tx.id] = insertedTx.id;
        }
        imported++;
      } catch {
        // Skip invalid row
      }
    }

    // 4. Restore budgets (skip existing month/year/category duplicates)
    const existingBudgets = await db.query.budgets.findMany({
      where: (b, { eq: e }) => e(b.userId, userId),
    });
    const budgetKeys = new Set(existingBudgets.map(b => `${b.categoryId}|${b.year}|${b.month}`));
    for (const b of parsed.budgets || []) {
      const mappedCatId = catMap[b.categoryId];
      if (!mappedCatId) continue;
      const bKey = `${mappedCatId}|${b.year}|${b.month}`;
      if (budgetKeys.has(bKey)) continue;
      try {
        await db.insert(budgets).values({
          userId,
          categoryId: mappedCatId,
          month: b.month,
          year: b.year,
          amount: b.amount,
        });
        budgetKeys.add(bKey);
      } catch {
        // Skip unique conflict
      }
    }

    // 5. Restore savings goals & history (deduplicated by goal name)
    const existingGoals = await db.query.savingsGoals.findMany({
      where: (g, { eq: e }) => e(g.userId, userId),
    });
    const goalMap: Record<string, string> = {};
    for (const goal of parsed.savingsGoals || []) {
      const existing = existingGoals.find(g => g.name.toLowerCase() === goal.name.toLowerCase());
      if (existing) {
        goalMap[goal.id] = existing.id;
      } else {
        try {
          const [newGoal] = await db.insert(savingsGoals).values({
            userId,
            name: goal.name,
            targetAmount: goal.targetAmount,
            currentAmount: goal.currentAmount || 0,
            deadline: goal.deadline ?? null,
          }).returning();
          goalMap[goal.id] = newGoal.id;
          existingGoals.push(newGoal);
        } catch {
          // Skip
        }
      }
    }

    // Import savings transactions only for newly-mapped goals without duplicate fingerprint
    for (const st of parsed.savingsTransactions || []) {
      const mappedGoalId = goalMap[st.savingsGoalId];
      if (!mappedGoalId) continue;
      const existingSt = await db.query.savingsTransactions.findFirst({
        where: (row, { and: a, eq: e }) =>
          a(
            e(row.savingsGoalId, mappedGoalId),
            e(row.amount, st.amount),
            e(row.transactionDate, st.transactionDate)
          ),
      });
      if (existingSt) continue;
      try {
        await db.insert(savingsTransactions).values({
          savingsGoalId: mappedGoalId,
          amount: st.amount,
          transactionDate: st.transactionDate,
          note: st.note ?? null,
          accountId: st.accountId ? (accMap[st.accountId] ?? null) : null,
          transactionId: st.transactionId ? (txMap[st.transactionId] ?? null) : null,
        });
      } catch {
        // Skip
      }
    }

    // 6. Restore debts & installments (deduplicated by debt name)
    const existingDebts = await db.query.debts.findMany({
      where: (d, { eq: e }) => e(d.userId, userId),
    });
    const debtMap: Record<string, string> = {};
    for (const d of parsed.debts || []) {
      const existing = existingDebts.find(row => row.name.toLowerCase() === d.name.toLowerCase());
      if (existing) {
        debtMap[d.id] = existing.id;
      } else {
        try {
          const [newDebt] = await db.insert(debts).values({
            userId,
            name: d.name,
            totalAmount: d.totalAmount ?? null,
            status: d.status || 'active',
          }).returning();
          debtMap[d.id] = newDebt.id;
          existingDebts.push(newDebt);
        } catch {
          // Skip
        }
      }
    }
    for (const inst of parsed.debtInstallments || []) {
      const mappedDebtId = debtMap[inst.debtId];
      if (!mappedDebtId) continue;
      const existingInst = await db.query.debtInstallments.findFirst({
        where: (row, { and: a, eq: e }) =>
          a(e(row.debtId, mappedDebtId), e(row.installmentNumber, inst.installmentNumber)),
      });
      if (existingInst) continue;
      try {
        await db.insert(debtInstallments).values({
          debtId: mappedDebtId,
          installmentNumber: inst.installmentNumber,
          dueDate: inst.dueDate,
          amount: inst.amount,
          status: inst.status || 'pending',
          paidAt: inst.paidAt ? new Date(inst.paidAt) : null,
        });
      } catch {
        // Skip
      }
    }

    // 7. Restore recurring transactions
    try {
      const existingRec = await db.query.recurringTransactions.findMany({
        where: (r, { eq: e }) => e(r.userId, userId),
      });
      for (const rec of parsed.recurringTransactions || []) {
        const mappedCatId = catMap[rec.categoryId];
        if (!mappedCatId) continue;
        const dup = existingRec.find(
          (r) => r.name.toLowerCase() === rec.name.toLowerCase() && r.dueDay === rec.dueDay && r.amount === rec.amount
        );
        if (dup) continue;
        await db.insert(recurringTransactions).values({
          userId,
          categoryId: mappedCatId,
          type: rec.type || 'expense',
          name: rec.name,
          amount: rec.amount,
          dueDay: rec.dueDay,
          isActive: rec.isActive ?? true,
          note: rec.note ?? null,
          lastPostedMonth: rec.lastPostedMonth ?? null,
          lastPostedYear: rec.lastPostedYear ?? null,
        });
      }
    } catch {
      // Ignore if table absent
    }

    // 8. Restore receivables & payments
    try {
      const existingRcv = await db.query.receivables.findMany({
        where: (r, { eq: e }) => e(r.userId, userId),
      });
      const rcvMap: Record<string, string> = {};
      for (const r of parsed.receivables || []) {
        const dup = existingRcv.find(
          (row) => row.borrowerName.toLowerCase() === r.borrowerName.toLowerCase() && row.totalAmount === r.totalAmount
        );
        if (dup) {
          rcvMap[r.id] = dup.id;
        } else {
          const [created] = await db
            .insert(receivables)
            .values({
              userId,
              borrowerName: r.borrowerName,
              description: r.description ?? null,
              totalAmount: r.totalAmount,
              paidAmount: r.paidAmount || 0,
              status: r.status || 'active',
              dueDate: r.dueDate ?? null,
              accountId: r.accountId ? (accMap[r.accountId] ?? null) : null,
              lendTransactionId: r.lendTransactionId ? (txMap[r.lendTransactionId] ?? null) : null,
            })
            .returning();
          rcvMap[r.id] = created.id;
          existingRcv.push(created);
        }
      }
      for (const p of parsed.receivablePayments || []) {
        const mappedRcvId = rcvMap[p.receivableId];
        if (!mappedRcvId) continue;
        const dup = await db.query.receivablePayments.findFirst({
          where: (row, { and: a, eq: e }) =>
            a(e(row.receivableId, mappedRcvId), e(row.amount, p.amount), e(row.paymentDate, p.paymentDate)),
        });
        if (dup) continue;
        await db.insert(receivablePayments).values({
          receivableId: mappedRcvId,
          amount: p.amount,
          paymentDate: p.paymentDate,
          accountId: p.accountId ? (accMap[p.accountId] ?? null) : null,
          transactionId: p.transactionId ? (txMap[p.transactionId] ?? null) : null,
          note: p.note ?? null,
        });
      }
    } catch {
      // Ignore if tables absent
    }

    // 9. Restore custody funds & returns
    try {
      const existingCus = await db.query.custodyFunds.findMany({
        where: (c, { eq: e }) => e(c.userId, userId),
      });
      const cusMap: Record<string, string> = {};
      for (const c of parsed.custodyFunds || []) {
        const dup = existingCus.find(
          (row) => row.ownerName.toLowerCase() === c.ownerName.toLowerCase() && row.totalAmount === c.totalAmount
        );
        if (dup) {
          cusMap[c.id] = dup.id;
        } else {
          const [created] = await db
            .insert(custodyFunds)
            .values({
              userId,
              ownerName: c.ownerName,
              description: c.description ?? null,
              totalAmount: c.totalAmount,
              returnedAmount: c.returnedAmount || 0,
              status: c.status || 'active',
              dueDate: c.dueDate ?? null,
              accountId: c.accountId ? (accMap[c.accountId] ?? null) : null,
              depositTransactionId: c.depositTransactionId ? (txMap[c.depositTransactionId] ?? null) : null,
            })
            .returning();
          cusMap[c.id] = created.id;
          existingCus.push(created);
        }
      }
      for (const r of parsed.custodyReturns || []) {
        const mappedCusId = cusMap[r.custodyId];
        if (!mappedCusId) continue;
        const dup = await db.query.custodyReturns.findFirst({
          where: (row, { and: a, eq: e }) =>
            a(e(row.custodyId, mappedCusId), e(row.amount, r.amount), e(row.returnDate, r.returnDate)),
        });
        if (dup) continue;
        await db.insert(custodyReturns).values({
          custodyId: mappedCusId,
          amount: r.amount,
          returnDate: r.returnDate,
          accountId: r.accountId ? (accMap[r.accountId] ?? null) : null,
          transactionId: r.transactionId ? (txMap[r.transactionId] ?? null) : null,
          note: r.note ?? null,
        });
      }
    } catch {
      // Ignore if tables absent
    }

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/interest');
    safeRevalidate('/budget');
    safeRevalidate('/debts');
    safeRevalidate('/reports');
    safeRevalidate('/settings');
    safeRevalidate('/admin');

    return { success: true, imported };
  } catch (error: any) {
    console.error('importData error:', error);
    return { success: false, error: 'Format file tidak valid atau data rusak.' };
  }
}
