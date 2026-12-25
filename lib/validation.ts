import { z } from 'zod';

export const AccountSchema = z.object({
  name: z.string().min(1, 'Nama dompet harus diisi').max(255),
  type: z.enum(['bank', 'ewallet', 'cash', 'savings', 'custody', 'other']).default('bank'),
  accountNumber: z.string().max(100).optional().nullable(),
  initialBalance: z.number().int().default(0),
  color: z.string().max(50).default('#2563eb'),
  icon: z.string().max(50).default('Wallet'),
  isDefault: z.boolean().default(false),
  interestRate: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).max(100).default(20),
  interestPayoutFrequency: z.enum(['monthly', 'daily']).default('monthly'),
  interestPayoutDay: z.number().int().min(0).max(31).default(1),
  monthlyAdminFee: z.number().int().min(0).default(0),
  adminFeeDay: z.number().int().min(0).max(31).default(0),
});

export const TransferSchema = z.object({
  name: z.string().max(255).optional().nullable(),
  fromAccountId: z.string().uuid('Pilih dompet asal'),
  toAccountId: z.string().uuid('Pilih dompet tujuan'),
  amount: z.number().int().positive('Nominal transfer harus lebih dari 0'),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid'),
  note: z.string().max(1000).optional().nullable(),
});

export const TransactionSchema = z.object({
  type: z.enum(['income', 'expense', 'transfer']),
  name: z.string().min(1, 'Nama harus diisi').max(255),
  categoryId: z.string().uuid('Kategori tidak valid').optional().nullable(),
  accountId: z.string().uuid('Dompet tidak valid').optional().nullable(),
  toAccountId: z.string().uuid('Dompet tujuan tidak valid').optional().nullable(),
  amount: z.number().int().positive('Nominal harus lebih dari 0'),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid'),
  note: z.string().max(1000).optional().nullable(),
});

export const BudgetSchema = z.object({
  categoryId: z.string().uuid(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2020).max(2100),
  amount: z.number().int().min(0),
});

export const DebtSchema = z.object({
  name: z.string().min(1).max(255),
  totalAmount: z.number().int().positive().optional().nullable(),
  status: z.enum(['active', 'paid']),
});

export const InstallmentSchema = z.object({
  debtId: z.string().uuid(),
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().int().positive(),
  status: z.enum(['pending', 'paid']),
});

export const SavingsGoalSchema = z.object({
  name: z.string().min(1).max(255),
  targetAmount: z.number().int().positive(),
  currentAmount: z.number().int().min(0).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  accountId: z.string().uuid().optional().nullable(),
});

export const SavingsTransactionSchema = z.object({
  savingsGoalId: z.string().uuid(),
  amount: z.number().int().positive('Nominal harus lebih dari 0'),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid'),
  note: z.string().max(1000).optional().nullable(),
  deductFromCash: z.boolean().default(true),
  accountId: z.string().uuid().optional().nullable(),
});

export const SettingsSchema = z.object({
  name: z.string().min(1).max(255),
  salary: z.number().int().min(0),
  salaryDate: z.number().int().min(1).max(31),
  rentBudget: z.number().int().min(0),
  foodBudget: z.number().int().min(0),
  entertainmentBudget: z.number().int().min(0),
  toiletries_budget: z.number().int().min(0),
  transportBudget: z.number().int().min(0),
  startWorkDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  salaryProrateEnabled: z.boolean(),
  salaryProrateMethod: z.enum(['calendar_days', 'working_days']),
  smartInputEnabled: z.boolean().optional(),
});

export const UpdateInstallmentSchema = z.object({
  amount: z.number().int().positive('Nominal harus lebih dari 0').optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid').optional(),
  status: z.enum(['pending', 'paid']).optional(),
});

export const ExportSchema = z.object({
  version: z.string().max(20),
  exportedAt: z.string().max(50),
  settings: z.record(z.string(), z.any()).optional().nullable(),
  categories: z.array(z.object({
    id: z.string(),
    name: z.string().min(1).max(255),
    type: z.enum(['income', 'expense']),
    color: z.string().max(50).optional().nullable(),
    icon: z.string().max(50).optional().nullable(),
  })).max(500).default([]),
  accounts: z.array(z.object({
    id: z.string(),
    name: z.string().min(1).max(255),
    type: z.enum(['bank', 'ewallet', 'cash', 'savings', 'custody', 'other']).default('bank'),
    accountNumber: z.string().max(100).optional().nullable(),
    initialBalance: z.number().int().default(0),
    color: z.string().max(50).optional().nullable(),
    icon: z.string().max(50).optional().nullable(),
    isDefault: z.boolean().optional(),
    interestRate: z.number().min(0).max(100).optional(),
    taxRate: z.number().min(0).max(100).optional(),
    interestPayoutFrequency: z.enum(['monthly', 'daily']).optional(),
    interestPayoutDay: z.number().int().min(0).max(31).optional(),
    monthlyAdminFee: z.number().int().min(0).optional(),
    adminFeeDay: z.number().int().min(0).max(31).optional(),
    lastAdminFeeMonth: z.string().max(7).optional().nullable(),
  })).max(100).optional().default([]),
  transactions: z.array(z.object({
    id: z.string().optional(),
    categoryId: z.string().optional().nullable(),
    accountId: z.string().optional().nullable(),
    toAccountId: z.string().optional().nullable(),
    type: z.enum(['income', 'expense', 'transfer']),
    name: z.string().min(1).max(255),
    amount: z.number().int().positive(),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(1000).optional().nullable(),
  })).max(20000).default([]),
  budgets: z.array(z.object({
    categoryId: z.string(),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2020).max(2100),
    amount: z.number().int().min(0),
  })).max(5000).optional().default([]),
  debts: z.array(z.object({
    id: z.string(),
    name: z.string().min(1).max(255),
    totalAmount: z.number().int().positive().optional().nullable(),
    status: z.enum(['active', 'paid']).default('active'),
  })).max(500).optional().default([]),
  debtInstallments: z.array(z.object({
    id: z.string().optional(),
    debtId: z.string(),
    installmentNumber: z.number().int().positive(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount: z.number().int().positive(),
    status: z.enum(['pending', 'paid']).default('pending'),
    paidAt: z.string().optional().nullable(),
  })).max(5000).optional().default([]),
  savingsGoals: z.array(z.object({
    id: z.string(),
    name: z.string().min(1).max(255),
    targetAmount: z.number().int().positive(),
    currentAmount: z.number().int().min(0).default(0),
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  })).max(500).optional().default([]),
  savingsTransactions: z.array(z.object({
    savingsGoalId: z.string(),
    amount: z.number().int().positive(),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(1000).optional().nullable(),
    accountId: z.string().optional().nullable(),
    transactionId: z.string().optional().nullable(),
  })).max(10000).optional().default([]),
  recurringTransactions: z.array(z.object({
    categoryId: z.string(),
    type: z.enum(['income', 'expense']).default('expense'),
    name: z.string().min(1).max(255),
    amount: z.number().int().positive(),
    dueDay: z.number().int().min(1).max(31).default(1),
    isActive: z.boolean().default(true),
    note: z.string().max(1000).optional().nullable(),
    lastPostedMonth: z.number().int().min(1).max(12).optional().nullable(),
    lastPostedYear: z.number().int().min(2020).max(2100).optional().nullable(),
  })).max(500).optional().default([]),
  receivables: z.array(z.object({
    id: z.string(),
    borrowerName: z.string().min(1).max(255),
    description: z.string().max(1000).optional().nullable(),
    totalAmount: z.number().int().positive(),
    paidAmount: z.number().int().min(0).default(0),
    status: z.enum(['active', 'paid']).default('active'),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    accountId: z.string().optional().nullable(),
    lendTransactionId: z.string().optional().nullable(),
  })).max(1000).optional().default([]),
  receivablePayments: z.array(z.object({
    receivableId: z.string(),
    amount: z.number().int().positive(),
    paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    accountId: z.string().optional().nullable(),
    transactionId: z.string().optional().nullable(),
    note: z.string().max(1000).optional().nullable(),
  })).max(5000).optional().default([]),
  custodyFunds: z.array(z.object({
    id: z.string(),
    ownerName: z.string().min(1).max(255),
    description: z.string().max(1000).optional().nullable(),
    totalAmount: z.number().int().positive(),
    returnedAmount: z.number().int().min(0).default(0),
    status: z.enum(['active', 'returned']).default('active'),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    accountId: z.string().optional().nullable(),
    depositTransactionId: z.string().optional().nullable(),
  })).max(1000).optional().default([]),
  custodyReturns: z.array(z.object({
    custodyId: z.string(),
    amount: z.number().int().positive(),
    returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    accountId: z.string().optional().nullable(),
    transactionId: z.string().optional().nullable(),
    note: z.string().max(1000).optional().nullable(),
  })).max(5000).optional().default([]),
});
