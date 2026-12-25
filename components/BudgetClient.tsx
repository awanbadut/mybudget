'use client';

import { useState, useTransition } from 'react';
import { formatCurrency } from '@/lib/currency';
import { formatMonth } from '@/lib/dates';
import { upsertBudget, deleteBudget, applyBudgetRollover } from '@/actions/budgets';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { Plus, Pencil, Trash2, PieChart, CheckCircle2, AlertTriangle, AlertCircle, X, RotateCcw } from 'lucide-react';
import { CycleSelector, CycleOption } from '@/components/CycleSelector';
import { PaginationBar } from '@/components/PaginationBar';
import { cn } from '@/lib/utils';

interface Category {
  id: string;
  name: string;
  type: string;
  color: string | null;
}

interface Budget {
  id: string;
  categoryId: string;
  amount: number;
  spent: number;
  remaining: number;
  percentage: number;
  category: Category | null;
}

interface PrevSurplusItem {
  categoryId: string;
  categoryName: string;
  prevBudget: number;
  prevSpent: number;
  surplus: number;
}

interface BudgetClientProps {
  budgets: Budget[];
  categories: Category[];
  month: number;
  year: number;
  cycleLabel?: string;
  cycles?: CycleOption[];
  currentCycleOffset?: number;
  salaryDate?: number;
  isStudentMode?: boolean;
  prevCycleLabel?: string;
  prevCycleSurplus?: PrevSurplusItem[];
}

export function BudgetClient({
  budgets,
  categories,
  month,
  year,
  cycleLabel,
  cycles = [],
  currentCycleOffset = 0,
  salaryDate = 25,
  isStudentMode = false,
  prevCycleLabel,
  prevCycleSurplus = [],
}: BudgetClientProps) {
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [showRollover, setShowRollover] = useState(false);
  const [selectedRolloverIds, setSelectedRolloverIds] = useState<string[]>(() =>
    prevCycleSurplus.map((p) => p.categoryId)
  );
  const [editBudget, setEditBudget] = useState<Budget | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [formCategory, setFormCategory] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(budgets.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const totalBudget = budgets.reduce((s, b) => s + b.amount, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const totalRemaining = totalBudget - totalSpent;
  const overallPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  const overCount = budgets.filter(b => b.remaining < 0 || b.percentage > 100).length;
  const warningCount = budgets.filter(b => !(b.remaining < 0 || b.percentage > 100) && b.percentage >= 70).length;
  const safeCount = budgets.filter(b => !(b.remaining < 0 || b.percentage > 100) && b.percentage < 70).length;

  // Categories not yet in budget
  const budgetedCategoryIds = new Set(budgets.map(b => b.categoryId));
  const availableCategories = categories.filter(c => !budgetedCategoryIds.has(c.id));

  function resetForm() {
    setFormCategory(''); setFormAmount(''); setEditBudget(null);
  }

  function openEdit(budget: Budget) {
    setEditBudget(budget);
    setFormCategory(budget.categoryId);
    setFormAmount(String(budget.amount));
    setShowForm(true);
  }

  async function handleSave() {
    const amount = parseInt(formAmount.replace(/[^0-9]/g, ''), 10);
    if (!formCategory || Number.isNaN(amount) || amount < 0) {
      toast({ title: 'Pilih kategori dan isi nominal anggaran yang valid', variant: 'destructive' });
      return;
    }
    startTransition(async () => {
      const result = await upsertBudget({ categoryId: formCategory, month, year, amount });
      if (result.success) {
        toast({ title: editBudget ? 'Budget diperbarui ✓' : 'Budget ditambahkan ✓' });
        setShowForm(false); resetForm();
      } else {
        toast({ title: result.error || 'Terjadi kesalahan', variant: 'destructive' });
      }
    });
  }

  async function handleDelete() {
    if (!deleteId) return;
    startTransition(async () => {
      const result = await deleteBudget(deleteId);
      if (result.success) {
        toast({ title: 'Budget dihapus ✓' });
        setDeleteId(null);
      } else {
        toast({ title: result.error || 'Gagal menghapus budget', variant: 'destructive' });
      }
    });
  }

  function openRolloverModal() {
    setSelectedRolloverIds(prevCycleSurplus.map((p) => p.categoryId));
    setShowRollover(true);
  }

  function toggleRolloverCategory(categoryId: string) {
    setSelectedRolloverIds((prev) =>
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId]
    );
  }

  function handleApplyRollover() {
    const chosen = prevCycleSurplus.filter((p) => selectedRolloverIds.includes(p.categoryId));
    if (chosen.length === 0) {
      toast({ title: 'Pilih minimal 1 kategori untuk rollover', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await applyBudgetRollover({
        targetMonth: month,
        targetYear: year,
        items: chosen.map((c) => ({ categoryId: c.categoryId, surplusAmount: c.surplus })),
      });
      if (res.success) {
        toast({
          title: `Rollover ${res.appliedCount} pos anggaran berhasil ✓`,
          description: `Total +${formatCurrency(res.totalAdded || 0)} ditambahkan ke anggaran siklus ini.`,
        });
        setShowRollover(false);
      } else {
        toast({ title: res.error || 'Gagal menerapkan rollover', variant: 'destructive' });
      }
    });
  }

  const selectedRolloverTotal = prevCycleSurplus
    .filter((p) => selectedRolloverIds.includes(p.categoryId))
    .reduce((sum, p) => sum + p.surplus, 0);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-extrabold text-xl sm:text-2xl text-zinc-900 dark:text-white tracking-tight leading-tight">
            Anggaran Bulanan
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Batas pengeluaran &amp; sisa uang pos budgeting siklus {cycleLabel || formatMonth(month, year)}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {prevCycleSurplus.length > 0 && currentCycleOffset === 0 && (
            <button
              type="button"
              onClick={openRolloverModal}
              className="inline-flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all active:scale-[0.98] touch-manipulation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Rollover Sisa</span>
            </button>
          )}

          <button
            onClick={() => { resetForm(); setShowForm(true); }}
            className="inline-flex items-center justify-center gap-2 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Anggaran</span>
          </button>
        </div>
      </div>

      {/* Cycle Selector */}
      {cycles.length > 0 && (
        <CycleSelector
          cycles={cycles}
          currentOffset={currentCycleOffset}
          salaryDate={salaryDate}
          isStudentMode={isStudentMode}
        />
      )}

      {/* Signature Obsidian Budget Hero Card */}
      <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.12)] dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.55)] transition-colors">
        <div className="hero-obsidian px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300 truncate">
              {totalRemaining >= 0 ? 'Sisa Pos Anggaran' : 'Melebihi Batas Anggaran'} · {cycleLabel || formatMonth(month, year)}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border flex-shrink-0 tabular-nums',
                overallPct < 75
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                  : overallPct <= 100
                  ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                  : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
              )}
            >
              {overallPct}% Terpakai
            </span>
          </div>

          <p className="font-extrabold text-[clamp(1.75rem,6vw,2.65rem)] text-white tracking-[-0.03em] tabular-nums leading-none">
            {showBalance
              ? `${totalRemaining < 0 ? '-' : ''}${formatCurrency(Math.abs(totalRemaining))}`
              : '••••••'}
          </p>

          <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                overallPct < 75 ? 'bg-emerald-400' : overallPct <= 95 ? 'bg-amber-400' : 'bg-rose-500'
              )}
              style={{ width: `${Math.min(overallPct, 100)}%` }}
            />
          </div>
        </div>

        <div className="p-3.5 sm:px-6 sm:py-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 block">Total Jatah</span>
              <span className="font-extrabold text-sm text-zinc-900 dark:text-white tabular-nums">
                {formatMasked(totalBudget)}
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800">
              <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 block">Terpakai Siklus Ini</span>
              <span className="font-extrabold text-sm text-rose-600 dark:text-rose-400 tabular-nums">
                {showBalance ? `-${formatCurrency(totalSpent)}` : '••••••'}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1 p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 flex items-center justify-between sm:flex-col sm:items-start">
              <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400">Status Pos</span>
              <span className="font-bold text-xs text-zinc-900 dark:text-white">
                {safeCount} Aman{warningCount > 0 ? ` · ${warningCount} Waspada` : ''}{overCount > 0 ? ` · ${overCount} Lewat` : ''}
              </span>
            </div>
          </div>

          {budgets.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-zinc-100 dark:border-zinc-800 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{safeCount} Pos Aman</span>
              </span>
              {warningCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{warningCount} Pos Hampir Habis</span>
                </span>
              )}
              {overCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800/60">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{overCount} Pos Overbudget</span>
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Budget list */}
      {budgets.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-2.5 transition-colors">
          <PieChart className="w-8 h-8 text-zinc-400 dark:text-zinc-500 mx-auto" />
          <p className="font-semibold text-sm text-zinc-900 dark:text-white">Belum Ada Anggaran Tercatat</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Atur alokasi anggaran per kategori belanja untuk mengontrol pengeluaran.</p>
          <button
            className="mt-2 text-xs font-semibold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 px-4 py-2 rounded-xl transition-all shadow-sm"
            onClick={() => { resetForm(); setShowForm(true); }}
          >
            + Tambah Anggaran
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.02)] overflow-hidden transition-colors">
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {budgets
            .slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize)
            .map(budget => {
            const pct = Math.min(budget.percentage, 100);
            const isDanger = budget.percentage > 90;
            const isWarning = budget.percentage >= 70 && budget.percentage <= 90;

            return (
              <div key={budget.id} className="p-4 sm:p-5 hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40 transition-colors space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm text-zinc-900 dark:text-white">
                    {budget.category?.name}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEdit(budget)}
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteId(budget.id)}
                      className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-zinc-900 dark:text-white tabular-nums font-semibold">{formatMasked(budget.spent)}</span>
                  <span className="text-zinc-400 dark:text-zinc-500 tabular-nums">/ {formatMasked(budget.amount)}</span>
                </div>

                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                  <div
                    className={cn('h-full rounded-full transition-all', isDanger ? 'bg-rose-500' : isWarning ? 'bg-amber-500' : 'bg-emerald-500')}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex justify-between items-center text-xs">
                  <span className={cn('font-medium', isDanger ? 'text-rose-600' : isWarning ? 'text-amber-600' : 'text-emerald-600')}>
                    {budget.percentage}% terpakai
                  </span>
                  <span className={cn(budget.remaining >= 0 ? 'text-zinc-500' : 'text-rose-600 font-medium')}>
                    {budget.remaining >= 0 ? `Sisa: ${formatMasked(budget.remaining)}` : `Lebih: ${formatMasked(Math.abs(budget.remaining))}`}
                  </span>
                </div>
              </div>
            );
          })}
          </div>

          <PaginationBar
            currentPage={safeCurrentPage}
            totalItems={budgets.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="pos anggaran"
          />
        </div>
      )}

      {/* Modernized Form Dialog (No Horizontal Scroll, No Native Select) */}
      <Dialog open={showForm} onOpenChange={(open) => { if (!open) { setShowForm(false); resetForm(); } }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-5 sm:p-6 overflow-x-hidden">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              {editBudget ? 'Ubah Alokasi Anggaran' : 'Tetapkan Anggaran Baru'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-xs pt-2">
            {/* Visual Category Pill Grid */}
            <div className="space-y-1.5">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300 block">
                Pilih Pos Kategori Belanja
              </label>
              {!editBudget && availableCategories.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 text-xs">
                  Semua kategori pengeluaran sudah memiliki anggaran di siklus ini. Kamu bisa mengedit anggaran yang sudah ada atau menambah kategori baru di Pengaturan.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {(editBudget ? categories : availableCategories).map(cat => {
                    const isSelected = formCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        disabled={!!editBudget}
                        onClick={() => setFormCategory(cat.id)}
                        className={cn(
                          'p-2.5 rounded-xl border text-left font-bold text-xs flex items-center gap-2 transition-all touch-manipulation',
                          isSelected
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                            : 'bg-zinc-50 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400',
                          editBudget && !isSelected && 'opacity-40 cursor-not-allowed'
                        )}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: cat.color || '#10b981' }}
                        />
                        <span className="truncate">{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Hero Currency Input + 2-Row Preset Grid */}
            <div className="space-y-2">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300 block">
                Nominal Jatah Anggaran (Rp)
              </label>
              <div className="relative flex items-center bg-zinc-50 dark:bg-zinc-800/90 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-zinc-900 dark:focus-within:ring-white">
                <span className="text-sm font-extrabold text-zinc-400 dark:text-zinc-500 mr-2 select-none">
                  Rp
                </span>
                <input
                  placeholder="0"
                  value={formAmount ? Number(formAmount.replace(/[^0-9]/g, '')).toLocaleString('id-ID') : ''}
                  onChange={e => setFormAmount(e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  className="w-full bg-transparent font-extrabold text-lg sm:text-xl text-zinc-900 dark:text-white focus:outline-none tabular-nums touch-manipulation"
                />
                {formAmount && (
                  <button
                    type="button"
                    onClick={() => setFormAmount('')}
                    className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    title="Reset nominal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                {[100000, 250000, 500000, 1000000, 1500000, 2000000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      const cur = parseInt(formAmount.replace(/[^0-9]/g, '') || '0', 10);
                      setFormAmount(String(cur + amt));
                    }}
                    className="py-1.5 px-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl text-[11px] font-bold transition-colors touch-manipulation text-center"
                  >
                    +{amt >= 1000000 ? `${amt / 1000000}jt` : `${amt / 1000}rb`}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter className="pt-3 flex gap-2">
            <button
              onClick={() => { setShowForm(false); resetForm(); }}
              className="flex-1 py-2.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs touch-manipulation"
            >
              Batal
            </button>
            <button
              onClick={handleSave}
              disabled={isPending || !formCategory || !formAmount}
              className="flex-1 py-2.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50 touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Anggaran'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rollover Surplus from Previous Cycle Modal */}
      <Dialog open={showRollover} onOpenChange={setShowRollover}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Rollover Sisa Anggaran</span>
            </DialogTitle>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Bawa sisa pos anggaran positif dari siklus <strong>{prevCycleLabel}</strong> untuk menambah jatah siklus aktif ini.
            </p>
          </DialogHeader>

          <div className="space-y-2 max-h-64 overflow-y-auto py-1">
            {prevCycleSurplus.map((item) => {
              const checked = selectedRolloverIds.includes(item.categoryId);
              return (
                <label
                  key={item.categoryId}
                  className={cn(
                    'flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-all select-none',
                    checked
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                      : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200/70 dark:border-zinc-800 opacity-65'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRolloverCategory(item.categoryId)}
                      className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-zinc-900 dark:text-white truncate">
                        {item.categoryName}
                      </p>
                      <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        Terpakai {formatMasked(item.prevSpent)} / {formatMasked(item.prevBudget)}
                      </p>
                    </div>
                  </div>
                  <span className="font-extrabold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums flex-shrink-0">
                    {showBalance ? `+${formatCurrency(item.surplus)}` : '••••••'}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/70 dark:border-zinc-700 text-xs">
            <span className="font-medium text-zinc-500 dark:text-zinc-400">Total ditambahkan ke siklus ini</span>
            <strong className="font-extrabold text-sm text-emerald-600 dark:text-emerald-400 tabular-nums">
              {showBalance ? `+${formatCurrency(selectedRolloverTotal)}` : '••••••'}
            </strong>
          </div>

          <DialogFooter className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setShowRollover(false)}
              className="flex-1 py-2.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleApplyRollover}
              disabled={isPending || selectedRolloverIds.length === 0}
              className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50"
            >
              {isPending ? 'Menerapkan...' : 'Terapkan Rollover'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteId} onOpenChange={(open) => { if (!open) setDeleteId(null); }}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Hapus Anggaran
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Apakah kamu yakin ingin menghapus alokasi anggaran ini?
          </p>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setDeleteId(null)}
              className="px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
            >
              Batal
            </button>
            <button
              onClick={handleDelete}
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
