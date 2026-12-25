'use client';

import { useState, useTransition } from 'react';
import { formatCurrency, formatRupiahInput } from '@/lib/currency';
import { formatDateShort } from '@/lib/dates';
import {
  createDebt, updateDebt, deleteDebt,
  markInstallmentPaid, markInstallmentUnpaid,
  createInstallment, updateInstallment, deleteInstallment
} from '@/actions/debts';
import { AccountWithBalance } from '@/actions/accounts';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { CheckSquare, Square, Plus, CreditCard, Pencil, Trash2, Wallet, HandCoins, ShieldCheck } from 'lucide-react';
import { PaginationBar } from '@/components/PaginationBar';
import { ReceivablesSection, ReceivableItem } from '@/components/ReceivablesSection';
import { CustodyFundsSection, CustodyFundItem } from '@/components/CustodyFundsSection';
import { cn } from '@/lib/utils';

interface Installment {
  id: string;
  installmentNumber: number;
  dueDate: string;
  amount: number;
  status: string;
  paidAt: Date | null;
}

interface Debt {
  id: string;
  name: string;
  totalAmount: number | null;
  status: string;
  installments: Installment[];
}

export function DebtTrackerClient({
  debts,
  accounts = [],
  receivables = [],
  custodyFunds = [],
  initialTab = 'debts',
}: {
  debts: Debt[];
  accounts?: AccountWithBalance[];
  receivables?: ReceivableItem[];
  custodyFunds?: CustodyFundItem[];
  initialTab?: 'debts' | 'receivables' | 'custody';
}) {
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<'debts' | 'receivables' | 'custody'>(initialTab);
  const activeReceivablesCount = receivables.filter((r) => r.status !== 'paid').length;
  const activeCustodyCount = custodyFunds.filter((c) => c.status !== 'returned').length;
  const activeDebtsCount = debts.filter((d) => d.installments.some((i) => i.status === 'pending')).length;

  const totalPendingDebt = debts
    .flatMap((d) => d.installments)
    .filter((i) => i.status === 'pending')
    .reduce((s, i) => s + i.amount, 0);
  const totalActiveReceivable = receivables
    .filter((r) => r.status !== 'paid')
    .reduce((s, r) => s + Math.max(0, r.totalAmount - r.paidAmount), 0);
  const totalActiveCustody = custodyFunds
    .filter((c) => c.status !== 'returned')
    .reduce((s, c) => s + Math.max(0, c.totalAmount - c.returnedAmount), 0);
  const netObligation = totalActiveReceivable - totalPendingDebt;
  const payableAccounts = accounts.filter(a => a.type !== 'custody' && a.type !== 'savings');
  const defaultAcc = payableAccounts.find(a => a.isDefault) || payableAccounts[0];
  const [selectedAccountId, setSelectedAccountId] = useState<string>(defaultAcc?.id || 'none');
  const [showAddInstallment, setShowAddInstallment] = useState<string | null>(null);
  const [editInstallment, setEditInstallment] = useState<Installment | null>(null);
  const [deleteInstallmentId, setDeleteInstallmentId] = useState<string | null>(null);

  // Debt CRUD state
  const [showDebtModal, setShowDebtModal] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [deleteDebtId, setDeleteDebtId] = useState<string | null>(null);
  const [debtName, setDebtName] = useState('');
  const [debtTotal, setDebtTotal] = useState('');

  // Form state
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState('');
  const [pageByDebt, setPageByDebt] = useState<Record<string, number>>({});
  const [instPageSize, setInstPageSize] = useState(10);

  function getStats(debt: Debt) {
    const total = debt.installments.reduce((s, i) => s + i.amount, 0);
    const paid = debt.installments.filter(i => i.status === 'paid').reduce((s, i) => s + i.amount, 0);
    const paidCount = debt.installments.filter(i => i.status === 'paid').length;
    const remaining = total - paid;
    return { total, paid, paidCount, remaining, totalCount: debt.installments.length };
  }

  async function handleSaveDebt() {
    if (!debtName.trim()) {
      toast({ title: 'Nama pinjaman / cicilan harus diisi', variant: 'destructive' });
      return;
    }
    const parsedTotal = parseInt(debtTotal.replace(/[^0-9]/g, ''), 10) || null;
    startTransition(async () => {
      const result = editingDebt
        ? await updateDebt(editingDebt.id, {
            name: debtName.trim(),
            totalAmount: parsedTotal,
            status: (editingDebt.status as 'active' | 'paid') || 'active',
          })
        : await createDebt({
            name: debtName.trim(),
            totalAmount: parsedTotal,
            status: 'active',
          });
      if (result.success) {
        toast({ title: editingDebt ? 'Data utang diperbarui ✓' : 'Fasilitas utang ditambahkan ✓' });
        setShowDebtModal(false);
        setEditingDebt(null);
        setDebtName('');
        setDebtTotal('');
      } else {
        toast({ title: result.error || 'Gagal menyimpan utang', variant: 'destructive' });
      }
    });
  }

  async function handleDeleteDebt() {
    if (!deleteDebtId) return;
    startTransition(async () => {
      const result = await deleteDebt(deleteDebtId);
      if (result.success) {
        toast({ title: 'Fasilitas utang dihapus ✓' });
        setDeleteDebtId(null);
      } else {
        toast({ title: result.error || 'Gagal menghapus utang', variant: 'destructive' });
      }
    });
  }

  async function handleMarkPaid(id: string, currentStatus: string) {
    startTransition(async () => {
      const accIdToUse = selectedAccountId !== 'none' ? selectedAccountId : null;
      const result = currentStatus === 'paid'
        ? await markInstallmentUnpaid(id)
        : await markInstallmentPaid(id, accIdToUse);
      if (result.success) {
        const accName = accounts.find(a => a.id === accIdToUse)?.name;
        toast({
          title: currentStatus === 'paid' ? 'Cicilan dibatalkan & saldo dikembalikan' : 'Cicilan ditandai lunas! ✓',
          description: currentStatus !== 'paid' && accName ? `Otomatis memotong saldo ${accName}` : undefined,
        });
      } else {
        toast({ title: result.error || 'Gagal memperbarui status cicilan', variant: 'destructive' });
      }
    });
  }

  async function handleAddInstallment(debtId: string) {
    const amount = parseInt(formAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0 || !formDate) {
      toast({ title: 'Nominal (> 0) dan tanggal jatuh tempo wajib diisi', variant: 'destructive' });
      return;
    }
    const debt = debts.find(d => d.id === debtId);
    if (!debt) return;
    const nextNumber = Math.max(0, ...debt.installments.map(i => i.installmentNumber)) + 1;
    startTransition(async () => {
      const result = await createInstallment({
        debtId,
        installmentNumber: nextNumber,
        dueDate: formDate,
        amount,
        status: 'pending',
      });
      if (result.success) {
        toast({ title: 'Cicilan ditambahkan ✓' });
        setShowAddInstallment(null); setFormAmount(''); setFormDate('');
      } else {
        toast({ title: result.error || 'Gagal menambah cicilan', variant: 'destructive' });
      }
    });
  }

  async function handleUpdateInstallment() {
    if (!editInstallment) return;
    const amount = parseInt(formAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      toast({ title: 'Nominal angsuran harus lebih dari 0', variant: 'destructive' });
      return;
    }
    startTransition(async () => {
      const result = await updateInstallment(editInstallment.id, {
        amount,
        dueDate: formDate || editInstallment.dueDate,
      });
      if (result.success) {
        toast({ title: 'Cicilan diperbarui ✓' });
        setEditInstallment(null); setFormAmount(''); setFormDate('');
      } else {
        toast({ title: result.error || 'Gagal memperbarui cicilan', variant: 'destructive' });
      }
    });
  }

  async function handleDeleteInstallment() {
    if (!deleteInstallmentId) return;
    startTransition(async () => {
      const result = await deleteInstallment(deleteInstallmentId);
      if (result.success) {
        toast({ title: 'Cicilan dihapus ✓' });
        setDeleteInstallmentId(null);
      } else {
        toast({ title: result.error || 'Gagal menghapus cicilan', variant: 'destructive' });
      }
    });
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-extrabold text-xl sm:text-2xl text-zinc-900 dark:text-white tracking-tight leading-tight">
            Utang &amp; Piutang
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Kelola cicilan kewajiban serta uang talangan / piutang teman terhubung saldo dompet
          </p>
        </div>

        {activeTab === 'debts' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingDebt(null);
                setDebtName('');
                setDebtTotal('');
                setShowDebtModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 px-3.5 py-2.5 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-[0.98] touch-manipulation"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Utang</span>
            </button>

            {payableAccounts.length > 0 && (
              <div className="flex items-center gap-2 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl p-2 shadow-sm">
                <div className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center flex-shrink-0">
                  <Wallet className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 block leading-none">
                    Sumber Bayar Cicilan:
                  </span>
                  <div className="flex items-center gap-1 flex-wrap mt-1">
                    {payableAccounts.map(acc => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setSelectedAccountId(acc.id)}
                        className={cn(
                          'px-2 py-0.5 rounded-lg text-[11px] font-bold transition-all touch-manipulation',
                          selectedAccountId === acc.id
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                        )}
                      >
                        {acc.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedAccountId('none')}
                      className={cn(
                        'px-2 py-0.5 rounded-lg text-[11px] font-bold transition-all touch-manipulation',
                        selectedAccountId === 'none'
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      )}
                    >
                      Tanpa Potong Kas
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Signature Obsidian Utang vs Piutang Hero Card */}
      <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.12)] dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.55)]">
        <div className="hero-obsidian px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300">
              Posisi Bersih (Piutang − Utang)
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border',
                netObligation >= 0
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                  : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
              )}
            >
              {totalPendingDebt === 0 && totalActiveReceivable === 0
                ? 'Bersih'
                : netObligation >= 0
                ? 'Piutang Lebih Besar'
                : 'Kewajiban Aktif'}
            </span>
          </div>
          <p className="font-extrabold text-[clamp(1.75rem,6vw,2.65rem)] text-white tracking-[-0.03em] tabular-nums leading-none">
            {showBalance
              ? `${netObligation < 0 ? '-' : netObligation > 0 ? '+' : ''}${formatCurrency(Math.abs(netObligation))}`
              : '••••••'}
          </p>
        </div>

        <div className="p-3.5 sm:px-6 sm:py-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('debts')}
            className="text-left p-2.5 sm:p-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors min-w-0"
          >
            <span className="text-[10px] sm:text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">Sisa Utang</span>
            <span className="font-extrabold text-xs sm:text-base text-rose-600 dark:text-rose-400 tabular-nums truncate block">
              {formatMasked(totalPendingDebt)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('receivables')}
            className="text-left p-2.5 sm:p-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors min-w-0"
          >
            <span className="text-[10px] sm:text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">Piutang Aktif</span>
            <span className="font-extrabold text-xs sm:text-base text-amber-600 dark:text-amber-400 tabular-nums truncate block">
              {formatMasked(totalActiveReceivable)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('custody')}
            className="text-left p-2.5 sm:p-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors min-w-0"
          >
            <span className="text-[10px] sm:text-[10.5px] text-zinc-500 dark:text-zinc-400 block truncate">Uang Titipan</span>
            <span className="font-extrabold text-xs sm:text-base text-indigo-600 dark:text-indigo-400 tabular-nums truncate block">
              {formatMasked(totalActiveCustody)}
            </span>
          </button>
        </div>
      </div>

      {/* 3-Tab Switcher: Utang & Cicilan vs Piutang & Talangan vs Uang Titipan */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100/90 dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setActiveTab('debts')}
          className={cn(
            'py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-[13px] font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all active:scale-[0.98] touch-manipulation min-w-0',
            activeTab === 'debts'
              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
          )}
        >
          <CreditCard className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
          <span className="truncate">Utang</span>
          {activeDebtsCount > 0 && (
            <span className={cn(
              'text-[10px] px-1.5 py-0.5 rounded-full tabular-nums',
              activeTab === 'debts' ? 'bg-white/20 dark:bg-zinc-900/15' : 'bg-zinc-200 dark:bg-zinc-800'
            )}>
              {activeDebtsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('receivables')}
          className={cn(
            'py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-[13px] font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all active:scale-[0.98] touch-manipulation min-w-0',
            activeTab === 'receivables'
              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
          )}
        >
          <HandCoins className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
          <span className="truncate">Piutang</span>
          {activeReceivablesCount > 0 && (
            <span className={cn(
              'text-[10px] px-1.5 py-0.5 rounded-full tabular-nums',
              activeTab === 'receivables'
                ? 'bg-amber-400 text-zinc-950'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
            )}>
              {activeReceivablesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('custody')}
          className={cn(
            'py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-[13px] font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-all active:scale-[0.98] touch-manipulation min-w-0',
            activeTab === 'custody'
              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
          )}
        >
          <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
          <span className="truncate">Titipan</span>
          {activeCustodyCount > 0 && (
            <span className={cn(
              'text-[10px] px-1.5 py-0.5 rounded-full tabular-nums',
              activeTab === 'custody'
                ? 'bg-indigo-400 text-zinc-950'
                : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
            )}>
              {activeCustodyCount}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'custody' ? (
        <CustodyFundsSection custodyFunds={custodyFunds} accounts={accounts} />
      ) : activeTab === 'receivables' ? (
        <ReceivablesSection receivables={receivables} accounts={accounts} />
      ) : debts.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-2.5 transition-colors">
          <CreditCard className="w-8 h-8 text-zinc-400 dark:text-zinc-500 mx-auto" />
          <p className="font-semibold text-sm text-zinc-900 dark:text-white">Tidak Ada Fasilitas Utang Aktif</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Semua kewajiban telah terlunasi atau belum ada cicilan tercatat.</p>
          <button
            type="button"
            onClick={() => {
              setEditingDebt(null);
              setDebtName('');
              setDebtTotal('');
              setShowDebtModal(true);
            }}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 px-4 py-2 rounded-xl transition-all shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Catatan Utang / Cicilan</span>
          </button>
        </div>
      ) : (
        debts.map(debt => {
          const stats = getStats(debt);
          const progress = stats.total > 0 ? Math.round((stats.paid / stats.total) * 100) : 0;
          const isAllPaid = stats.paidCount === stats.totalCount && stats.totalCount > 0;

          return (
            <div key={debt.id} className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.02)] overflow-hidden space-y-4 transition-colors">
              {/* Debt Header */}
              <div className="p-5 sm:p-6 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-800/30">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-lg text-zinc-900 dark:text-white">{debt.name}</h2>
                      {isAllPaid && (
                        <span className="text-xs font-medium bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full">
                          Lunas
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {stats.paidCount} dari {stats.totalCount} angsuran diselesaikan
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDebt(debt);
                        setDebtName(debt.name);
                        setDebtTotal(debt.totalAmount ? String(debt.totalAmount) : '');
                        setShowDebtModal(true);
                      }}
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                      title="Edit Utang"
                      aria-label={`Edit utang ${debt.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteDebtId(debt.id)}
                      className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                      title="Hapus Utang"
                      aria-label={`Hapus utang ${debt.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => { setShowAddInstallment(debt.id); setFormAmount(''); setFormDate(''); }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 px-3.5 py-1.5 rounded-xl transition-all shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Angsuran</span>
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-zinc-200/70 dark:bg-zinc-700 h-2.5 rounded-full overflow-hidden mb-1.5">
                  <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${progress}%` }} />
                </div>
                <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-3">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">{progress}% Terbayar</span>
                  <span>
                    {(() => {
                      const nextPending = debt.installments.find(i => i.status === 'pending');
                      return nextPending
                        ? `Jatuh tempo berikutnya: ${formatDateShort(nextPending.dueDate)}`
                        : isAllPaid
                        ? 'Semua angsuran lunas'
                        : 'Belum ada jadwal angsuran';
                    })()}
                  </span>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5 pt-2 border-t border-zinc-200/60 dark:border-zinc-800">
                  <div className="bg-white dark:bg-zinc-800/80 border border-zinc-200/60 dark:border-zinc-700 rounded-xl p-2.5 sm:p-3 text-center min-w-0">
                    <p className="text-[10.5px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 font-medium truncate">Total Pinjaman</p>
                    <p className="font-semibold text-xs sm:text-base text-zinc-900 dark:text-white tabular-nums mt-0.5 truncate">{formatMasked(stats.total || debt.totalAmount || 0)}</p>
                  </div>
                  <div className="bg-white dark:bg-zinc-800/80 border border-zinc-200/60 dark:border-zinc-700 rounded-xl p-2.5 sm:p-3 text-center min-w-0">
                    <p className="text-[10.5px] sm:text-[11px] text-emerald-600 dark:text-emerald-400 font-medium truncate">Sudah Bayar</p>
                    <p className="font-semibold text-xs sm:text-base text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 truncate">{formatMasked(stats.paid)}</p>
                  </div>
                  <div className="bg-white dark:bg-zinc-800/80 border border-zinc-200/60 dark:border-zinc-700 rounded-xl p-2.5 sm:p-3 text-center min-w-0">
                    <p className="text-[10.5px] sm:text-[11px] text-rose-600 dark:text-rose-400 font-medium truncate">Sisa Utang</p>
                    <p className="font-semibold text-xs sm:text-base text-rose-600 dark:text-rose-400 tabular-nums mt-0.5 truncate">{formatMasked(stats.remaining)}</p>
                  </div>
                </div>
              </div>

              {/* Installments List (Paginated per 10 items) */}
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 px-4 pb-2">
                {debt.installments
                  .slice(
                    (Math.min(pageByDebt[debt.id] || 1, Math.max(1, Math.ceil(debt.installments.length / instPageSize))) - 1) * instPageSize,
                    Math.min(pageByDebt[debt.id] || 1, Math.max(1, Math.ceil(debt.installments.length / instPageSize))) * instPageSize
                  )
                  .map(installment => (
                  <div key={installment.id} className="flex items-center gap-3 py-3">
                    <button
                      onClick={() => handleMarkPaid(installment.id, installment.status)}
                      disabled={isPending}
                      className="flex-shrink-0 text-zinc-400 hover:text-zinc-900 transition-colors"
                      title={installment.status === 'paid' ? 'Tandai belum bayar' : 'Tandai lunas'}
                    >
                      {installment.status === 'paid' ? (
                        <CheckSquare className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <Square className="w-5 h-5 text-zinc-300" />
                      )}
                    </button>

                    <div className="flex-1 min-w-0">
                      <p className={cn(
                        'text-xs font-semibold',
                        installment.status === 'paid' ? 'text-zinc-400 dark:text-zinc-500 line-through' : 'text-zinc-900 dark:text-white'
                      )}>
                        Angsuran #{installment.installmentNumber}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Jatuh tempo: {formatDateShort(installment.dueDate)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className={cn(
                        'font-sans text-xs sm:text-sm font-semibold tabular-nums',
                        installment.status === 'paid' ? 'text-zinc-400 dark:text-zinc-500 line-through' : 'text-zinc-900 dark:text-white'
                      )}>
                        {formatMasked(installment.amount)}
                      </span>
                      {installment.status === 'pending' && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => { setEditInstallment(installment); setFormAmount(String(installment.amount)); setFormDate(installment.dueDate); }}
                            className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteInstallmentId(installment.id)}
                            className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <PaginationBar
                currentPage={pageByDebt[debt.id] || 1}
                totalItems={debt.installments.length}
                pageSize={instPageSize}
                onPageChange={p => setPageByDebt(prev => ({ ...prev, [debt.id]: p }))}
                onPageSizeChange={setInstPageSize}
                pageSizeOptions={[10, 20, 50]}
                itemLabel="angsuran"
              />
            </div>
          );
        })
      )}

      {/* Add Installment Dialog */}
      <Dialog open={!!showAddInstallment} onOpenChange={(open) => { if (!open) setShowAddInstallment(null); }}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Tambah Jadwal Angsuran
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-2">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Angsuran (Rp)</label>
              <input
                placeholder="0"
                value={formatRupiahInput(formAmount)}
                onChange={e => setFormAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 tabular-nums touch-manipulation"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal Jatuh Tempo</label>
              <input
                type="date"
                value={formDate}
                onChange={e => setFormDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 touch-manipulation"
              />
            </div>
          </div>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setShowAddInstallment(null)}
              className="px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs touch-manipulation"
            >
              Batal
            </button>
            <button
              onClick={() => showAddInstallment && handleAddInstallment(showAddInstallment)}
              disabled={isPending}
              className="px-4 py-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-semibold shadow-sm transition-all touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Angsuran'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Installment Dialog */}
      <Dialog open={!!editInstallment} onOpenChange={(open) => { if (!open) setEditInstallment(null); }}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Ubah Jadwal Angsuran
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-2">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Angsuran (Rp)</label>
              <input
                value={formatRupiahInput(formAmount)}
                onChange={e => setFormAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 tabular-nums touch-manipulation"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal Jatuh Tempo</label>
              <input
                type="date"
                value={formDate}
                onChange={e => setFormDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 touch-manipulation"
              />
            </div>
          </div>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setEditInstallment(null)}
              className="px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs touch-manipulation"
            >
              Batal
            </button>
            <button
              onClick={handleUpdateInstallment}
              disabled={isPending}
              className="px-4 py-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-semibold shadow-sm transition-all touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Debt Dialog */}
      <Dialog open={showDebtModal} onOpenChange={(open) => { if (!open) { setShowDebtModal(false); setEditingDebt(null); } }}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              {editingDebt ? 'Ubah Data Utang / Cicilan' : 'Tambah Utang / Cicilan Baru'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-2">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nama Utang / Cicilan</label>
              <input
                placeholder="Contoh: Cicilan Laptop, PayLater, Pinjaman Teman"
                value={debtName}
                onChange={e => setDebtName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Total Pinjaman (Rp, opsional)</label>
              <input
                placeholder="0"
                value={debtTotal ? Number(debtTotal.replace(/[^0-9]/g, '')).toLocaleString('id-ID') : ''}
                onChange={e => setDebtTotal(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation"
              />
            </div>
          </div>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => { setShowDebtModal(false); setEditingDebt(null); }}
              className="px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs touch-manipulation"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSaveDebt}
              disabled={isPending}
              className="px-4 py-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-semibold shadow-sm transition-all touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Debt Confirmation */}
      <Dialog open={!!deleteDebtId} onOpenChange={(open) => { if (!open) setDeleteDebtId(null); }}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Hapus Fasilitas Utang
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Seluruh jadwal angsuran dan transaksi pembayaran cicilan terkait akan ikut dihapus dan saldo dompet akan disesuaikan.
          </p>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteDebtId(null)}
              className="px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleDeleteDebt}
              disabled={isPending}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm"
            >
              {isPending ? 'Menghapus...' : 'Hapus'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteInstallmentId} onOpenChange={(open) => { if (!open) setDeleteInstallmentId(null); }}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Hapus Angsuran
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Apakah kamu yakin ingin menghapus jadwal angsuran ini?</p>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setDeleteInstallmentId(null)}
              className="px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
            >
              Batal
            </button>
            <button
              onClick={handleDeleteInstallment}
              disabled={isPending}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm"
            >
              {isPending ? 'Menghapus...' : 'Hapus'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
