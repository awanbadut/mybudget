import {
  pgTable,
  uuid,
  varchar,
  bigint,
  integer,
  boolean,
  doublePrecision,
  date,
  text,
  timestamp,
  unique,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }).notNull(),
  username: varchar('username', { length: 100 }),
  email: varchar('email', { length: 255 }),
  passwordHash: varchar('password_hash', { length: 255 }),
  role: varchar('role', { length: 20 }).notNull().default('user'), // 'user' | 'admin'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const settings = pgTable('settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  salary: bigint('salary', { mode: 'number' }).notNull().default(0),
  salaryDate: integer('salary_date').notNull().default(25),
  rentBudget: bigint('rent_budget', { mode: 'number' }).notNull().default(0),
  foodBudget: bigint('food_budget', { mode: 'number' }).notNull().default(0),
  entertainmentBudget: bigint('entertainment_budget', { mode: 'number' }).notNull().default(0),
  toiletries_budget: bigint('toiletries_budget', { mode: 'number' }).notNull().default(0),
  transportBudget: bigint('transport_budget', { mode: 'number' }).notNull().default(0),
  startWorkDate: date('start_work_date'),
  salaryProrateEnabled: boolean('salary_prorate_enabled').notNull().default(false),
  salaryProrateMethod: varchar('salary_prorate_method', { length: 50 }).notNull().default('calendar_days'),
  smartInputEnabled: boolean('smart_input_enabled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  type: varchar('type', { length: 20 }).notNull(), // 'income' | 'expense'
  color: varchar('color', { length: 50 }),
  icon: varchar('icon', { length: 50 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  type: varchar('type', { length: 50 }).notNull().default('bank'), // 'bank' | 'ewallet' | 'cash' | 'other'
  accountNumber: varchar('account_number', { length: 100 }),
  initialBalance: bigint('initial_balance', { mode: 'number' }).notNull().default(0),
  color: varchar('color', { length: 50 }).default('#2563eb'),
  icon: varchar('icon', { length: 50 }).default('Wallet'),
  isDefault: boolean('is_default').notNull().default(false),
  interestRate: doublePrecision('interest_rate').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(20),
  interestPayoutFrequency: varchar('interest_payout_frequency', { length: 20 }).notNull().default('monthly'), // 'monthly' | 'daily'
  interestPayoutDay: integer('interest_payout_day').notNull().default(1), // 0 = end of month, 1..31
  monthlyAdminFee: bigint('monthly_admin_fee', { mode: 'number' }).notNull().default(0),
  adminFeeDay: integer('admin_fee_day').notNull().default(0), // 0 = end of month, 1..31
  lastAdminFeeMonth: varchar('last_admin_fee_month', { length: 7 }), // 'YYYY-MM'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('accounts_user_id_idx').on(table.userId),
}));

export const transactions = pgTable('transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  toAccountId: uuid('to_account_id').references(() => accounts.id, { onDelete: 'set null' }),
  type: varchar('type', { length: 20 }).notNull(), // 'income' | 'expense' | 'transfer'
  name: varchar('name', { length: 255 }).notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  transactionDate: date('transaction_date').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('transactions_user_id_idx').on(table.userId),
  dateIdx: index('transactions_date_idx').on(table.transactionDate),
  userDateIdx: index('transactions_user_date_idx').on(table.userId, table.transactionDate),
  categoryIdx: index('transactions_category_idx').on(table.categoryId),
  accountIdx: index('transactions_account_idx').on(table.accountId),
}));

export const budgets = pgTable('budgets', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: uuid('category_id').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  month: integer('month').notNull(),
  year: integer('year').notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  uniqueConstraint: unique().on(table.userId, table.categoryId, table.month, table.year),
  userYearMonthIdx: index('budgets_user_year_month_idx').on(table.userId, table.year, table.month),
}));

export const debts = pgTable('debts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  totalAmount: bigint('total_amount', { mode: 'number' }),
  status: varchar('status', { length: 20 }).notNull().default('active'), // 'active' | 'paid'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('debts_user_id_idx').on(table.userId),
}));

export const debtInstallments = pgTable('debt_installments', {
  id: uuid('id').primaryKey().defaultRandom(),
  debtId: uuid('debt_id').notNull().references(() => debts.id, { onDelete: 'cascade' }),
  installmentNumber: integer('installment_number').notNull(),
  dueDate: date('due_date').notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('pending'), // 'pending' | 'paid'
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  debtStatusIdx: index('debt_installments_debt_status_idx').on(table.debtId, table.status),
}));

export const savingsGoals = pgTable('savings_goals', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  targetAmount: bigint('target_amount', { mode: 'number' }).notNull(),
  currentAmount: bigint('current_amount', { mode: 'number' }).notNull().default(0),
  deadline: date('deadline'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('savings_goals_user_id_idx').on(table.userId),
}));

export const savingsTransactions = pgTable('savings_transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  savingsGoalId: uuid('savings_goal_id').notNull().references(() => savingsGoals.id, { onDelete: 'cascade' }),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  transactionDate: date('transaction_date').notNull(),
  note: text('note'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  transactionId: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  goalIdIdx: index('savings_transactions_goal_id_idx').on(table.savingsGoalId),
}));

export const recurringTransactions = pgTable('recurring_transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: uuid('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
  type: varchar('type', { length: 20 }).notNull().default('expense'), // 'expense' | 'income'
  name: varchar('name', { length: 255 }).notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  dueDay: integer('due_day').notNull().default(1), // 1-31
  isActive: boolean('is_active').notNull().default(true),
  note: text('note'),
  lastPostedMonth: integer('last_posted_month'),
  lastPostedYear: integer('last_posted_year'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userActiveIdx: index('recurring_transactions_user_active_idx').on(table.userId, table.isActive),
}));

export const receivables = pgTable('receivables', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  borrowerName: varchar('borrower_name', { length: 255 }).notNull(),
  description: text('description'),
  totalAmount: bigint('total_amount', { mode: 'number' }).notNull(),
  paidAmount: bigint('paid_amount', { mode: 'number' }).notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('active'), // 'active' | 'paid'
  dueDate: date('due_date'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  lendTransactionId: uuid('lend_transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('receivables_user_id_idx').on(table.userId),
  userStatusIdx: index('receivables_user_status_idx').on(table.userId, table.status),
}));

export const receivablePayments = pgTable('receivable_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  receivableId: uuid('receivable_id').notNull().references(() => receivables.id, { onDelete: 'cascade' }),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  paymentDate: date('payment_date').notNull(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  transactionId: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  receivableIdIdx: index('receivable_payments_receivable_id_idx').on(table.receivableId),
}));

export const custodyFunds = pgTable('custody_funds', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ownerName: varchar('owner_name', { length: 255 }).notNull(),
  description: text('description'),
  totalAmount: bigint('total_amount', { mode: 'number' }).notNull(),
  returnedAmount: bigint('returned_amount', { mode: 'number' }).notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('active'), // 'active' | 'returned'
  dueDate: date('due_date'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  depositTransactionId: uuid('deposit_transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('custody_funds_user_id_idx').on(table.userId),
  userStatusIdx: index('custody_funds_user_status_idx').on(table.userId, table.status),
}));

export const custodyReturns = pgTable('custody_returns', {
  id: uuid('id').primaryKey().defaultRandom(),
  custodyId: uuid('custody_id').notNull().references(() => custodyFunds.id, { onDelete: 'cascade' }),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  returnDate: date('return_date').notNull(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  transactionId: uuid('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  custodyIdIdx: index('custody_returns_custody_id_idx').on(table.custodyId),
}));

// Relations
export const accountsRelations = relations(accounts, ({ one, many }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
  transactions: many(transactions),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  settings: one(settings),
  categories: many(categories),
  transactions: many(transactions),
  budgets: many(budgets),
  debts: many(debts),
  savingsGoals: many(savingsGoals),
  recurringTransactions: many(recurringTransactions),
  accounts: many(accounts),
  receivables: many(receivables),
  custodyFunds: many(custodyFunds),
}));

export const recurringTransactionsRelations = relations(recurringTransactions, ({ one }) => ({
  user: one(users, { fields: [recurringTransactions.userId], references: [users.id] }),
  category: one(categories, { fields: [recurringTransactions.categoryId], references: [categories.id] }),
}));

export const settingsRelations = relations(settings, ({ one }) => ({
  user: one(users, { fields: [settings.userId], references: [users.id] }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  user: one(users, { fields: [categories.userId], references: [users.id] }),
  transactions: many(transactions),
  budgets: many(budgets),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, { fields: [transactions.userId], references: [users.id] }),
  category: one(categories, { fields: [transactions.categoryId], references: [categories.id] }),
  account: one(accounts, { fields: [transactions.accountId], references: [accounts.id], relationName: 'fromAccount' }),
  toAccount: one(accounts, { fields: [transactions.toAccountId], references: [accounts.id], relationName: 'toAccount' }),
}));

export const budgetsRelations = relations(budgets, ({ one }) => ({
  user: one(users, { fields: [budgets.userId], references: [users.id] }),
  category: one(categories, { fields: [budgets.categoryId], references: [categories.id] }),
}));

export const debtsRelations = relations(debts, ({ one, many }) => ({
  user: one(users, { fields: [debts.userId], references: [users.id] }),
  installments: many(debtInstallments),
}));

export const debtInstallmentsRelations = relations(debtInstallments, ({ one }) => ({
  debt: one(debts, { fields: [debtInstallments.debtId], references: [debts.id] }),
}));

export const savingsGoalsRelations = relations(savingsGoals, ({ one, many }) => ({
  user: one(users, { fields: [savingsGoals.userId], references: [users.id] }),
  transactions: many(savingsTransactions),
}));

export const savingsTransactionsRelations = relations(savingsTransactions, ({ one }) => ({
  savingsGoal: one(savingsGoals, { fields: [savingsTransactions.savingsGoalId], references: [savingsGoals.id] }),
  account: one(accounts, { fields: [savingsTransactions.accountId], references: [accounts.id] }),
  transaction: one(transactions, { fields: [savingsTransactions.transactionId], references: [transactions.id] }),
}));

export const receivablesRelations = relations(receivables, ({ one, many }) => ({
  user: one(users, { fields: [receivables.userId], references: [users.id] }),
  account: one(accounts, { fields: [receivables.accountId], references: [accounts.id] }),
  lendTransaction: one(transactions, { fields: [receivables.lendTransactionId], references: [transactions.id] }),
  payments: many(receivablePayments),
}));

export const receivablePaymentsRelations = relations(receivablePayments, ({ one }) => ({
  receivable: one(receivables, { fields: [receivablePayments.receivableId], references: [receivables.id] }),
  account: one(accounts, { fields: [receivablePayments.accountId], references: [accounts.id] }),
  transaction: one(transactions, { fields: [receivablePayments.transactionId], references: [transactions.id] }),
}));

export const custodyFundsRelations = relations(custodyFunds, ({ one, many }) => ({
  user: one(users, { fields: [custodyFunds.userId], references: [users.id] }),
  account: one(accounts, { fields: [custodyFunds.accountId], references: [accounts.id] }),
  depositTransaction: one(transactions, { fields: [custodyFunds.depositTransactionId], references: [transactions.id] }),
  returns: many(custodyReturns),
}));

export const custodyReturnsRelations = relations(custodyReturns, ({ one }) => ({
  custody: one(custodyFunds, { fields: [custodyReturns.custodyId], references: [custodyFunds.id] }),
  account: one(accounts, { fields: [custodyReturns.accountId], references: [accounts.id] }),
  transaction: one(transactions, { fields: [custodyReturns.transactionId], references: [transactions.id] }),
}));
