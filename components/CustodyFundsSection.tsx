'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatCurrency, formatRupiahInput } from '@/lib/currency';
import { formatDateShort, getJakartaTodayString } from '@/lib/dates';
import { AccountWithBalance } from '@/actions/accounts';
import {
  createCustodyFund,
  recordCustodyReturn,
  deleteCustodyReturn,
  deleteCustodyFund,
} from '@/actions/custody';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import {
  ShieldCheck,
  Plus,
  CheckCircle2,
  Trash2,
  Wallet,
  Calendar,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CustodyReturnItem {
  id: string;
  amount: number;
  returnDate: string;
  note: string | null;
  account?: { id: string; name: string; type: string } | null;
}

export interface CustodyFundItem {
  id: string;
  ownerName: string;
  description: string | null;
  totalAmount: number;
  returnedAmount: number;
  status: string;
  dueDate: string | null;
  account?: { id: string; name: string; type: string } | null;
  returns: CustodyReturnItem[];
}

interface CustodyFundsSectionProps {
  custodyFunds: CustodyFundItem[];
  accounts: AccountWithBalance[];
}

export function CustodyFundsSection({ custodyFunds, accounts }: CustodyFundsSectionProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { showBalance, formatMasked } = useBalanceVisibility();
  const [isPending, startTransition] = useTransition();

  const operationalAccounts = accounts.filter((a) => a.type !== 'savings' && a.type !== 'custody');
  const bankAndSavingsAccounts = accounts.filter((a) => a.type !== 'custody');
  const defaultAcc =
    operationalAccounts.find((a) => a.isDefault) ||
    operationalAccounts[0] ||
    bankAndSavingsAccounts[0] ||
    accounts[0];

  // Add Custody Fund modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [description, setDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [targetAccountId, setTargetAccountId] = useState(defaultAcc?.id || '');
  const [creditToWallet, setCreditToWallet] = useState(true);

  // Record Return modal state
  const [returnTarget, setReturnTarget] = useState<CustodyFundItem | null>(null);
  const [returnAmount, setReturnAmount] = useState('');
  const [returnDate, setReturnDate] = useState(getJakartaTodayString());
  const [returnAccountId, setReturnAccountId] = useState(defaultAcc?.id || '');
  const [returnNote, setReturnNote] = useState('');

  // Delete confirmation & expand history
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pendingDeleteReturnId, setPendingDeleteReturnId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const activeItems = custodyFunds.filter((c) => c.status !== 'returned');
  const totalHeldActive = activeItems.reduce(
    (s, c) => s + Math.max(0, c.totalAmount - c.returnedAmount),
    0
  );
  const totalReturned = custodyFunds.reduce((s, c) => s + c.returnedAmount, 0);

  function openAddModal() {
    setOwnerName('');
    setDescription('');
    setTotalAmount('');
    setDueDate('');
    setTargetAccountId(defaultAcc?.id || '');
    setCreditToWallet(true);
    setShowAddModal(true);
  }

  function openReturnModal(item: CustodyFundItem) {
    const remaining = Math.max(0, item.totalAmount - item.returnedAmount);
    setReturnTarget(item);
    setReturnAmount(String(remaining));
    setReturnDate(getJakartaTodayString());
    setReturnAccountId(item.account?.id || defaultAcc?.id || '');
    setReturnNote('');
  }

  function handleCreate() {
    const amount = parseInt(totalAmount.replace(/[^0-9]/g, ''), 10);
    if (!ownerName.trim() || !amount || amount <= 0) {
      toast({ title: 'Isi nama penitip dan nominal yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await createCustodyFund({
        ownerName: ownerName.trim(),
        description: description.trim() || null,
        totalAmount: amount,
        dueDate: dueDate || null,
        accountId: targetAccountId || null,
        creditToWallet,
      });

      if (res.success) {
        toast({
          title: 'Uang titipan dicatat ✓',
          description:
            creditToWallet && targetAccountId
              ? 'Saldo fisik dompet bertambah tanpa mengubah pemasukan & saldo milikmu.'
              : 'Tercatat tanpa mengubah saldo dompet.',
        });
        setShowAddModal(false);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal mencatat uang titipan', variant: 'destructive' });
      }
    });
  }

  function handleRecordReturn() {
    if (!returnTarget) return;
    const amount = parseInt(returnAmount.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      toast({ title: 'Masukkan nominal pengembalian yang valid', variant: 'destructive' });
      return;
    }

    startTransition(async () => {
      const res = await recordCustodyReturn({
        custodyId: returnTarget.id,
        amount,
        returnDate: returnDate || getJakartaTodayString(),
        accountId: returnAccountId === 'none' ? null : returnAccountId || null,
        note: returnNote.trim() || null,
      });

      if (res.success) {
        toast({
          title: res.isFullyReturned
            ? 'Titipan Dikembalikan Penuh! ✓'
            : 'Pengembalian titipan dicatat ✓',
          description:
            returnAccountId && returnAccountId !== 'none'
              ? 'Saldo fisik dompet otomatis dikurangi tanpa memotong anggaran.'
              : undefined,
        });
        setReturnTarget(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal mencatat pengembalian', variant: 'destructive' });
      }
    });
  }

  function confirmDeleteReturn() {
    if (!pendingDeleteReturnId) return;
    const returnId = pendingDeleteReturnId;
    startTransition(async () => {
      const res = await deleteCustodyReturn(returnId);
      if (res.success) {
        toast({ title: 'Riwayat pengembalian dibatalkan ✓' });
        setPendingDeleteReturnId(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal menghapus pengembalian', variant: 'destructive' });
      }
    });
  }

  function handleDeleteFund() {
    if (!deleteId) return;
    startTransition(async () => {
      const res = await deleteCustodyFund(deleteId);
      if (res.success) {
        toast({ title: 'Catatan uang titipan dihapus ✓' });
        setDeleteId(null);
        router.refresh();
      } else {
        toast({ title: res.error || 'Gagal menghapus catatan titipan', variant: 'destructive' });
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Top Action + Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Titipan Aktif di Rekening</span>
          </div>
          <p className="font-extrabold text-lg sm:text-xl text-indigo-600 dark:text-indigo-400 tabular-nums">
            {formatMasked(totalHeldActive)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Sudah Dikembalikan</span>
          </div>
          <p className="font-extrabold text-lg sm:text-xl text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatMasked(totalReturned)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 flex items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <Users className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400" />
              <span>Penitip Aktif</span>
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
            <span>Catat Titipan</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {custodyFunds.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-8 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <p className="font-semibold text-sm text-zinc-900 dark:text-white">
            Belum Ada Catatan Uang Titipan
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            Catat uang orang lain atau kas acara yang dititipkan di rekeningmu. Saldo fisik rekening tetap sesuai, namun terpisah dari uang milikmu sendiri.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 px-4 py-2 rounded-xl transition-all shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Uang Titipan Pertama</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {custodyFunds.map((item) => {
            const remaining = Math.max(0, item.totalAmount - item.returnedAmount);
            const pct =
              item.totalAmount > 0
                ? Math.min(100, Math.round((item.returnedAmount / item.totalAmount) * 100))
                : 0;
            const isReturned = item.status === 'returned' || remaining === 0;
            const isExpanded = expandedId === item.id;

            return (
              <div
                key={item.id}
                className={cn(
                  'bg-white dark:bg-zinc-900 rounded-2xl border p-4 sm:p-5 transition-colors space-y-3',
                  isReturned
                    ? 'border-zinc-200/70 dark:border-zinc-800/70 opacity-85'
                    : 'border-zinc-200/90 dark:border-zinc-800 shadow-[0_1px_4px_rgba(0,0,0,0.03)]'
                )}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-sm sm:text-base text-zinc-900 dark:text-white truncate">
                        {item.ownerName}
                      </h3>
                      {isReturned ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          Selesai
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          Aktif
                        </span>
                      )}
                      {item.account?.name && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[10px] font-semibold">
                          <Wallet className="w-3 h-3" />
                          {item.account.name}
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.description}</p>
                    )}
                    {item.dueDate && (
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>Target pengembalian: {formatDateShort(item.dueDate)}</span>
                      </p>
                    )}
                  </div>

                  <div className="text-right flex-shrink-0">
                    <span className="text-[10px] text-zinc-400 dark:text-zinc-500 block">
                      {isReturned ? 'Total Titipan' : 'Sisa Titipan'}
                    </span>
                    <p
                      className={cn(
                        'font-extrabold text-sm sm:text-base tabular-nums',
                        isReturned
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-indigo-600 dark:text-indigo-400'
                      )}
                    >
                      {formatMasked(isReturned ? item.totalAmount : remaining)}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span>
                      Dikembalikan: {formatMasked(item.returnedAmount)} / {formatMasked(item.totalAmount)}
                    </span>
                    <span className="font-bold text-zinc-700 dark:text-zinc-300">{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        isReturned ? 'bg-emerald-500' : 'bg-indigo-500'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Actions Row */}
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    {!isReturned && (
                      <button
                        type="button"
                        onClick={() => openReturnModal(item)}
                        disabled={isPending}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold shadow-sm active:scale-95 transition-all touch-manipulation"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Kembalikan / Cairkan</span>
                      </button>
                    )}

                    {item.returns.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-[11px] font-semibold transition-colors touch-manipulation"
                      >
                        <span>Riwayat ({item.returns.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteId(item.id)}
                    disabled={isPending}
                    className="p-2 rounded-xl text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors touch-manipulation"
                    title="Hapus catatan uang titipan"
                    aria-label={`Hapus uang titipan ${item.ownerName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Expandable Return History */}
                {isExpanded && item.returns.length > 0 && (
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5">
                    {item.returns.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                              {showBalance ? `-${formatCurrency(r.amount)}` : '••••••'}
                            </span>
                            <span className="text-zinc-400">·</span>
                            <span className="text-zinc-500 dark:text-zinc-400">
                              {formatDateShort(r.returnDate)}
                            </span>
                            {r.account?.name && (
                              <span className="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                                dari {r.account.name}
                              </span>
                            )}
                          </div>
                          {r.note && (
                            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                              {r.note}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteReturnId(r.id)}
                          disabled={isPending}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          title="Batalkan pengembalian ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Catat Uang Titipan Baru */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Catat Uang Titipan</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 text-xs pt-1">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nama Penitip / Sumber</label>
              <input
                type="text"
                placeholder="Cth: Andi / Kas Acara Kampus / Ibu"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Titipan (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="500.000"
                value={formatRupiahInput(totalAmount)}
                onChange={(e) => setTotalAmount(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-base text-zinc-900 dark:text-white tabular-nums outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Keterangan (Opsional)</label>
              <input
                type="text"
                placeholder="Cth: Titip dana patungan bukber"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Target Kembali (Opsional)</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Masuk ke Rekening / Dompet</label>
                <select
                  value={targetAccountId}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none"
                >
                  {bankAndSavingsAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 cursor-pointer">
              <input
                type="checkbox"
                checked={creditToWallet}
                onChange={(e) => setCreditToWallet(e.target.checked)}
                className="mt-0.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-[11px] text-indigo-900 dark:text-indigo-200 leading-relaxed">
                <strong>Tambahkan ke saldo fisik rekening ini</strong> — saldo tampil di rekening tetap murni milikmu, sedangkan dana titipannya tampil di kartu <strong>Kantong Titipan</strong>.
              </span>
            </label>
          </div>

          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="flex-1 sm:flex-initial px-4 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-semibold text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={isPending}
              className="flex-1 sm:flex-initial px-4 py-2 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-xl font-semibold text-xs shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Titipan'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Kembalikan / Cairkan Uang Titipan */}
      <Dialog open={Boolean(returnTarget)} onOpenChange={(open) => !open && setReturnTarget(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Kembalikan Titipan · {returnTarget?.ownerName}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 text-xs pt-1">
            {returnTarget && (
              <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 flex items-center justify-between">
                <span className="text-indigo-800 dark:text-indigo-200 font-medium">Sisa titipan saat ini</span>
                <span className="font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {formatMasked(Math.max(0, returnTarget.totalAmount - returnTarget.returnedAmount))}
                </span>
              </div>
            )}

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nominal Dikembalikan / Dipakai (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formatRupiahInput(returnAmount)}
                onChange={(e) => setReturnAmount(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-base text-zinc-900 dark:text-white tabular-nums outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tanggal</label>
                <input
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-zinc-700 dark:text-zinc-300">Ambil dari Rekening</label>
                <select
                  value={returnAccountId}
                  onChange={(e) => setReturnAccountId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none"
                >
                  {accounts
                    .filter((acc) => acc.type !== 'custody' || acc.id === returnTarget?.account?.id)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  <option value="none">Tanpa potong saldo dompet</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Catatan (Opsional)</label>
              <input
                type="text"
                placeholder="Cth: Transfer balik ke BCA Andi / Bayar konsumsi"
                value={returnNote}
                onChange={(e) => setReturnNote(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white outline-none"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setReturnTarget(null)}
              className="flex-1 sm:flex-initial px-4 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-semibold text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleRecordReturn}
              disabled={isPending}
              className="flex-1 sm:flex-initial px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold text-xs shadow-sm disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Pengembalian'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Konfirmasi Hapus */}
      <Dialog open={Boolean(deleteId)} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              Hapus Catatan Titipan
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Catatan titipan beserta mutasi saldo terkait (jika ada) akan dihapus permanen agar saldo dompet kembali bersih.
          </p>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteId(null)}
              className="flex-1 sm:flex-initial px-3.5 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-semibold text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleDeleteFund}
              disabled={isPending}
              className="flex-1 sm:flex-initial px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-semibold text-xs shadow-sm"
            >
              {isPending ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDeleteReturnId)}
        onOpenChange={(o) => !o && setPendingDeleteReturnId(null)}
        title="Batalkan pengembalian titipan?"
        description="Riwayat pengembalian ini akan dihapus dan saldo titipan serta rekening terkait akan dikembalikan seperti semula."
        confirmLabel="Ya, Batalkan"
        destructive
        pending={isPending}
        onConfirm={confirmDeleteReturn}
      />
    </div>
  );
}
