'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatCurrency, formatRupiahInput } from '@/lib/currency';
import { formatDateShort, getJakartaTodayString } from '@/lib/dates';
import { AccountWithBalance } from '@/actions/accounts';
import {
  createReceivable,
  recordReceivablePayment,
  deleteReceivablePayment,
  deleteReceivable,
} from '@/actions/receivables';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import {
  HandCoins,
  Plus,
  CheckCircle2,
  Trash2,
  Wallet,
  Calendar,
  ChevronDown,
  ChevronUp,
  ArrowDownLeft,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ReceivablePaymentItem {
  id: string;
  amount: number;
  paymentDate: string;
  note: string | null;
  account?: { id: string; name: string; type: string } | null;
}

export interface ReceivableItem {
  id: string;
  borrowerName: string;
  description: string | null;
  totalAmount: number;
  paidAmount: number;
  status: string;
  dueDate: string | null;
  account?: { id: string; name: string; type: string } | null;
  payments: ReceivablePaymentItem[];
}

interface ReceivablesSectionProps {
  receivables: ReceivableItem[];
  accounts: AccountWithBalance[];
}

export function ReceivablesSection({ receivables, accounts }: ReceivablesSectionProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [isPending, startTransition] = useTransition();

  const operationalAccounts = accounts.filter((a) => a.type !== 'savings' && a.type !== 'custody');
  const defaultAcc = operationalAccounts.find((a) => a.isDefault) || operationalAccounts[0];

  // Add Receivable modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [borrowerName, setBorrowerName] = useState('');
  const [description, setDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [sourceAccountId, setSourceAccountId] = useState(defaultAcc?.id || '');
  const [deductFromWallet, setDeductFromWallet] = useState(true);

  // Record Payment modal state
  const [payTarget, setPayTarget] = useState<ReceivableItem | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getJakartaTodayString());
  const [payAccountId, setPayAccountId] = useState(defaultAcc?.id || '');
  const [payNote, setPayNote] = useState('');

  // Delete confirmation & expand history
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pendingDeletePaymentId, setPendingDeletePaymentId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const activeItems = receivables.filter((r) => r.status !== 'paid');
  const totalOutstanding = activeItems.reduce((s, r) => s + Math.max(0, r.totalAmount - r.paidAmount), 0);
  const totalCollected = receivables.reduce((s, r) => s + r.paidAmount, 0);

  function openAddModal() {
    setBorrowerName('');
    setDescription('');
    setTotalAmount('');
    setDueDate('');
    setSourceAccountId(defaultAcc?.id || '');
    setDeductFromWallet(true);
    setShowAddModal(true);
  }

  function openPayModal(item: ReceivableItem) {
    const remaining = Math.max(0, item.totalAmount - item.paidAmount);
    setPayTarget(item);
    setPayAmount(String(remaining));
    setPayDate(getJakartaTodayString());
    setPayAccountId(defaultAcc?.id || '');
    setPayNote('');
  }

  function handleCreate() {
    const amount = parseInt(totalAmount.replace(/[^0-9]/g, ''), 10);
    if (!borrowerName.trim() || !amount || amount <= 0) {
      toast({ title: 'Isi nama peminjam dan nominal yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await createReceivable({
        borrowerName: borrowerName.trim(),
        description: description.trim() || null,
        totalAmount: amount,
        dueDate: dueDate || null,
        accountId: deductFromWallet ? sourceAccountId || null : null,
        deductFromWallet,
      });

      if (res.success) {
        toast({
          title: 'Piutang / Talangan dicatat ✓',
          description: deductFromWallet
            ? 'Saldo dompet asal otomatis diperbarui.'
            : 'Tercatat tanpa memotong saldo dompet.',
        });
        setShowAddModal(false);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal mencatat piutang', variant: 'destructive' });
      }
    });
  }

  function handleRecordPayment() {
    if (!payTarget) return;
    const amount = parseInt(payAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      toast({ title: 'Masukkan nominal pembayaran yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await recordReceivablePayment({
        receivableId: payTarget.id,
        amount,
        paymentDate: payDate || getJakartaTodayString(),
        accountId: payAccountId === 'none' ? null : payAccountId || null,
        note: payNote.trim() || null,
      });

      if (res.success) {
        toast({
          title: res.isFullyPaid ? 'Piutang Lunas Sepenuhnya! ✓' : 'Pembayaran piutang dicatat ✓',
          description:
            payAccountId && payAccountId !== 'none'
              ? 'Dana masuk otomatis tercatat ke dompet penerima.'
              : undefined,
        });
        setPayTarget(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal mencatat pembayaran', variant: 'destructive' });
      }
    });
  }

  function confirmDeletePayment() {
    if (!pendingDeletePaymentId) return;
    const paymentId = pendingDeletePaymentId;
    startTransition(async () => {
      const res = await deleteReceivablePayment(paymentId);
      if (res.success) {
        toast({ title: 'Riwayat pembayaran dibatalkan ✓' });
        setPendingDeletePaymentId(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal menghapus pembayaran', variant: 'destructive' });
      }
    });
  }

  function handleDeleteReceivable() {
    if (!deleteId) return;
    startTransition(async () => {
      const res = await deleteReceivable(deleteId);
      if (res.success) {
        toast({ title: 'Catatan piutang dihapus ✓' });
        setDeleteId(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal menghapus piutang', variant: 'destructive' });
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Top Action + Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            <HandCoins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Belum Kembali (Aktif)</span>
          </div>
          <p className="font-extrabold text-lg sm:text-xl text-zinc-900 dark:text-white tabular-nums">
            {formatMasked(totalOutstanding)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Sudah Diterima Kembali</span>
          </div>
          <p className="font-extrabold text-lg sm:text-xl text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatMasked(totalCollected)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 flex items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Piutang Aktif</span>
            </div>
            <p className="font-extrabold text-lg sm:text-xl text-zinc-900 dark:text-white tabular-nums">
              {activeItems.length} orang
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 px-3.5 py-2.5 rounded-xl text-xs font-semibold shadow-sm active:scale-95 transition-all touch-manipulation flex-shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Piutang</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {receivables.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <HandCoins className="w-5 h-5" />
          </div>
          <p className="font-semibold text-sm text-zinc-900 dark:text-white">
            Belum Ada Catatan Piutang / Talangan
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
            Catat uang yang dipinjam teman atau talangan makan bareng. Saat dibayar balik, saldo dompet penerima otomatis bertambah.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 px-4 py-2 rounded-xl transition-all shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Piutang / Talangan Pertama</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {receivables.map((item) => {
            const remaining = Math.max(0, item.totalAmount - item.paidAmount);
            const pct = item.totalAmount > 0 ? Math.min(100, Math.round((item.paidAmount / item.totalAmount) * 100)) : 0;
            const isPaid = item.status === 'paid' || remaining === 0;
            const isExpanded = expandedId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 transition-colors"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 font-bold text-sm',
                        isPaid
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                      )}
                    >
                      {isPaid ? <CheckCircle2 className="w-4 h-4" /> : item.borrowerName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-sm text-zinc-900 dark:text-white truncate">
                          {item.borrowerName}
                        </h3>
                        <span
                          className={cn(
                            'text-[10px] font-bold px-2 py-0.5 rounded-full',
                            isPaid
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          )}
                        >
                          {isPaid ? 'Lunas' : 'Belum Lunas'}
                        </span>
                      </div>
                      {item.description && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{item.description}</p>
                      )}
                      <div className="flex items-center gap-2.5 flex-wrap mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                        {item.account?.name && (
                          <span className="inline-flex items-center gap-1">
                            <Wallet className="w-3 h-3" />
                            Dari {item.account.name}
                          </span>
                        )}
                        {item.dueDate && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            Target: {formatDateShort(item.dueDate)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() => openPayModal(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm active:scale-95 transition-all touch-manipulation"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        <span>Terima Bayar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteId(item.id)}
                      className="p-1.5 rounded-xl text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Hapus catatan piutang"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar & Numbers */}
                <div className="space-y-1.5">
                  <div className="w-full h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        isPaid ? 'bg-emerald-500' : 'bg-amber-500'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      Kembali:{' '}
                      <strong className="text-zinc-900 dark:text-white tabular-nums">
                        {formatMasked(item.paidAmount)}
                      </strong>{' '}
                      / {formatMasked(item.totalAmount)} ({pct}%)
                    </span>
                    <span
                      className={cn(
                        'font-bold tabular-nums',
                        isPaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      )}
                    >
                      {isPaid ? 'Sudah Lunas ✓' : `Sisa: ${formatMasked(remaining)}`}
                    </span>
                  </div>
                </div>

                {/* Expandable Payment History */}
                {item.payments.length > 0 && (
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>Riwayat Pembayaran ({item.payments.length})</span>
                    </button>

                    {isExpanded && (
                      <div className="mt-2 space-y-1.5">
                        {item.payments.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {showBalance ? `+${formatCurrency(p.amount)}` : '••••••'}
                              </p>
                              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate">
                                {formatDateShort(p.paymentDate)}
                                {p.account?.name ? ` · Masuk ke ${p.account.name}` : ''}
                                {p.note ? ` · ${p.note}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => setPendingDeletePaymentId(p.id)}
                              className="p-1 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                              title="Batalkan pembayaran ini"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Catat Piutang / Talangan Baru */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">Catat Piutang / Talangan</DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5 text-xs pt-1">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nama Teman / Peminjam</label>
              <input
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                placeholder="Contoh: Budi, Rina, Patungan Kantor"
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900/20 dark:focus:ring-white/20"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal (Rp)</label>
              <input
                value={formatRupiahInput(totalAmount)}
                onChange={(e) => setTotalAmount(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                placeholder="85.000"
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-bold tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900/20 dark:focus:ring-white/20"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Keperluan / Catatan (Opsional)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Talangin makan siang bareng"
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900/20 dark:focus:ring-white/20"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Target Tanggal Kembali (Opsional)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-900/20 dark:focus:ring-white/20"
              />
            </div>

            {accounts.length > 0 && (
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/70 dark:border-zinc-700 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deductFromWallet}
                    onChange={(e) => setDeductFromWallet(e.target.checked)}
                    className="rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                  />
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                    Potong saldo dompet sekarang
                  </span>
                </label>

                {deductFromWallet && (
                  <div className="flex flex-wrap gap-1.5">
                    {operationalAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setSourceAccountId(acc.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all',
                          sourceAccountId === acc.id
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700'
                        )}
                      >
                        {acc.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleCreate}
              className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Piutang'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Terima Pembayaran / Pelunasan */}
      <Dialog open={!!payTarget} onOpenChange={(o) => { if (!o) setPayTarget(null); }}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">
              Terima Bayar dari {payTarget?.borrowerName}
            </DialogTitle>
          </DialogHeader>
          {payTarget && (
            <div className="space-y-3.5 text-xs pt-1">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 flex justify-between items-center">
                <span className="text-emerald-800 dark:text-emerald-300 font-medium">Sisa piutang</span>
                <strong className="text-emerald-700 dark:text-emerald-300 tabular-nums text-sm">
                  {formatMasked(Math.max(0, payTarget.totalAmount - payTarget.paidAmount))}
                </strong>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Diterima (Rp)</label>
                <input
                  value={formatRupiahInput(payAmount)}
                  onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-bold tabular-nums text-zinc-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal Diterima</label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm text-zinc-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Masuk ke Dompet</label>
                <div className="flex flex-wrap gap-1.5">
                  {operationalAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setPayAccountId(acc.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all',
                        payAccountId === acc.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      )}
                    >
                      {acc.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPayAccountId('none')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all',
                      payAccountId === 'none'
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    )}
                  >
                    Tanpa Tambah Kas
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Catatan (Opsional)</label>
                <input
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Contoh: Transfer via QRIS"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm text-zinc-900 dark:text-white focus:outline-none"
                />
              </div>
            </div>
          )}
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setPayTarget(null)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleRecordPayment}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Konfirmasi Terima'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Konfirmasi Hapus Piutang */}
      <Dialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
        <DialogContent className="max-w-xs bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base">Hapus Catatan Piutang?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Catatan piutang ini beserta transaksi talangan &amp; pelunasan yang tertaut akan dihapus dan saldo dompet akan disesuaikan kembali.
          </p>
          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setDeleteId(null)}
              className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleDeleteReceivable}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDeletePaymentId)}
        onOpenChange={(o) => !o && setPendingDeletePaymentId(null)}
        title="Batalkan pembayaran piutang?"
        description="Riwayat pembayaran ini akan dihapus dan saldo dompet penerima akan disesuaikan kembali."
        confirmLabel="Ya, Batalkan"
        destructive
        pending={isPending}
        onConfirm={confirmDeletePayment}
      />
    </div>
  );
}
