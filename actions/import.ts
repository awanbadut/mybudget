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
} from '@/db/schema';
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
    const accMap: Record<string, string> = {};
    for (const impAcc of parsed.accounts || []) {
      const existing = userAccounts.find(
        a => a.name.toLowerCase() === impAcc.name.toLowerCase()
      );
      if (existing) {
        accMap[impAcc.id] = existing.id;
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
        }).returning();
        accMap[impAcc.id] = newAcc.id;
        userAccounts.push(newAcc);
      }
    }
    const defaultAccountId = userAccounts.find(a => a.isDefault)?.id || userAccounts[0]?.id || null;

    // 3. Deduplicate & restore transactions (including categoryId === null transfers/non-budget!)
    const existingTxs = await db.query.transactions.findMany({
      where: (t, { eq: e }) => e(t.userId, userId),
      columns: { name: true, amount: true, type: true, transactionDate: true, note: true },
    });
    const txFingerprints = new Set(
      existingTxs.map(t => `${t.transactionDate}|${t.type}|${t.amount}|${t.name}|${t.note || ''}`)
    );

    for (const tx of parsed.transactions || []) {
      const fp = `${tx.transactionDate}|${tx.type}|${tx.amount}|${tx.name}|${tx.note || ''}`;
      if (txFingerprints.has(fp)) continue;

      const mappedCatId = tx.categoryId ? (catMap[tx.categoryId] ?? null) : null;
      const mappedAccId = tx.accountId ? (accMap[tx.accountId] ?? defaultAccountId) : (tx.type === 'transfer' ? null : defaultAccountId);
      const mappedToAccId = tx.type === 'transfer' && tx.toAccountId ? (accMap[tx.toAccountId] ?? null) : null;

      try {
        await db.insert(transactions).values({
          userId,
          categoryId: mappedCatId,
          accountId: mappedAccId,
          toAccountId: mappedToAccId,
          type: tx.type,
          name: tx.name,
          amount: tx.amount,
          transactionDate: tx.transactionDate,
          note: tx.note ?? null,
        });
        txFingerprints.add(fp);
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
        });
      } catch {
        // Skip
      }
    }

    safeRevalidate('/');
    safeRevalidate('/transactions');
    safeRevalidate('/savings');
    safeRevalidate('/budget');
    safeRevalidate('/debts');
    safeRevalidate('/reports');
    safeRevalidate('/settings');

    return { success: true, imported };
  } catch (error: any) {
    console.error('importData error:', error);
    return { success: false, error: 'Format file tidak valid atau data rusak.' };
  }
}
