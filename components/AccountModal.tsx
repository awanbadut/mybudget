'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createAccount, updateAccount, deleteAccount, AccountWithBalance } from '@/actions/accounts';
import { formatRupiahInput } from '@/lib/currency';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Building2, Smartphone, Coins, Trash2, PiggyBank, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface AccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: AccountWithBalance | null;
  onSuccess?: () => void;
}

const COLOR_OPTIONS = [
  { name: 'Blue', hex: '#2563eb' },
  { name: 'Emerald', hex: '#16a34a' },
  { name: 'Cyan', hex: '#0284c7' },
  { name: 'Violet', hex: '#7c3aed' },
  { name: 'Amber', hex: '#d97706' },
  { name: 'Rose', hex: '#e11d48' },
  { name: 'Zinc', hex: '#3f3f46' },
];

export function AccountModal({ open, onOpenChange, account, onSuccess }: AccountModalProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [name, setName] = useState(account?.name || '');
  const [type, setType] = useState<'bank' | 'ewallet' | 'cash' | 'savings' | 'custody' | 'other'>((account?.type as any) || 'bank');
  const [accountNumber, setAccountNumber] = useState(account?.accountNumber || '');
  const [initialBalance, setInitialBalance] = useState(account ? String(account.initialBalance) : '0');
  const [color, setColor] = useState(account?.color || '#2563eb');
  const [icon, setIcon] = useState(account?.icon || 'Building2');
  const [isDefault, setIsDefault] = useState(account?.isDefault || false);
  const [interestRate, setInterestRate] = useState(
    account?.interestRate !== undefined ? String(account.interestRate) : '0'
  );
  const [taxRate, setTaxRate] = useState(
    account?.taxRate !== undefined ? String(account.taxRate) : '20'
  );
  const [payoutFreq, setPayoutFreq] = useState<'monthly' | 'daily'>(
    (account?.interestPayoutFrequency as 'monthly' | 'daily') || 'monthly'
  );
  const [payoutDay, setPayoutDay] = useState(
    account?.interestPayoutDay !== undefined ? String(account.interestPayoutDay) : '1'
  );
  const [monthlyAdminFee, setMonthlyAdminFee] = useState(
    account?.monthlyAdminFee !== undefined ? String(account.monthlyAdminFee) : '0'
  );
  const [adminFeeDay, setAdminFeeDay] = useState(
    account?.adminFeeDay !== undefined ? String(account.adminFeeDay) : '0'
  );
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName(account?.name || '');
      setType((account?.type as any) || 'bank');
      setAccountNumber(account?.accountNumber || '');
      setInitialBalance(account ? String(account.initialBalance) : '0');
      setColor(account?.color || '#2563eb');
      setIcon(account?.icon || (account?.type === 'savings' ? 'PiggyBank' : account?.type === 'custody' ? 'ShieldCheck' : account?.type === 'ewallet' ? 'Smartphone' : account?.type === 'cash' ? 'Coins' : 'Building2'));
      setIsDefault(account?.isDefault || false);
      setInterestRate(account?.interestRate !== undefined ? String(account.interestRate) : '0');
      setTaxRate(account?.taxRate !== undefined ? String(account.taxRate) : '20');
      setPayoutFreq((account?.interestPayoutFrequency as 'monthly' | 'daily') || 'monthly');
      setPayoutDay(account?.interestPayoutDay !== undefined ? String(account.interestPayoutDay) : '1');
      setMonthlyAdminFee(account?.monthlyAdminFee !== undefined ? String(account.monthlyAdminFee) : '0');
      setAdminFeeDay(account?.adminFeeDay !== undefined ? String(account.adminFeeDay) : '0');
      setError('');
    }
  }, [open, account]);

  const isNegInitial = initialBalance.trim().startsWith('-');
  const rawAbsBalance = parseInt(initialBalance.replace(/[^0-9]/g, ''), 10) || 0;
  const numBalance = isNegInitial && rawAbsBalance > 0 ? -rawAbsBalance : rawAbsBalance;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Nama dompet/rekening harus diisi.');
      return;
    }

    const isInterestEligible = type === 'bank' || type === 'savings' || type === 'ewallet';
    const parsedInterest = isInterestEligible
      ? Math.min(100, Math.max(0, parseFloat(interestRate.replace(',', '.')) || 0))
      : 0;
    const parsedTax = isInterestEligible
      ? Math.min(100, Math.max(0, parseFloat(taxRate.replace(',', '.')) || 0))
      : 20;
    const parsedPayoutDay = Math.min(31, Math.max(0, parseInt(payoutDay, 10) || 0));
    const parsedAdminFee = isInterestEligible
      ? Math.max(0, parseInt(monthlyAdminFee.replace(/[^0-9]/g, ''), 10) || 0)
      : 0;
    const parsedAdminDay = Math.min(31, Math.max(0, parseInt(adminFeeDay, 10) || 0));
    const effectiveIsDefault = type === 'custody' || type === 'savings' ? false : isDefault;

    startTransition(async () => {
      if (account) {
        const res = await updateAccount(account.id, {
          name: name.trim(),
          type,
          accountNumber: accountNumber.trim() || null,
          initialBalance: numBalance,
          color,
          icon,
          isDefault: effectiveIsDefault,
          interestRate: parsedInterest,
          taxRate: parsedTax,
          interestPayoutFrequency: payoutFreq,
          interestPayoutDay: parsedPayoutDay,
          monthlyAdminFee: parsedAdminFee,
          adminFeeDay: parsedAdminDay,
        });

        if (res.success) {
          toast({ title: 'Dompet Diperbarui! ✓' });
          onOpenChange(false);
          if (onSuccess) onSuccess();
          else router.refresh();
        } else {
          setError(res.error || 'Gagal memperbarui dompet.');
        }
      } else {
        const res = await createAccount({
          name: name.trim(),
          type,
          accountNumber: accountNumber.trim() || null,
          initialBalance: numBalance,
          color,
          icon,
          isDefault: effectiveIsDefault,
          interestRate: parsedInterest,
          taxRate: parsedTax,
          interestPayoutFrequency: payoutFreq,
          interestPayoutDay: parsedPayoutDay,
          monthlyAdminFee: parsedAdminFee,
          adminFeeDay: parsedAdminDay,
        });

        if (res.success) {
          toast({ title: 'Dompet Baru Ditambahkan! ✓' });
          onOpenChange(false);
          if (onSuccess) onSuccess();
          else router.refresh();
        } else {
          setError(res.error || 'Gagal membuat dompet baru.');
        }
      }
    });
  }

  function handleDelete() {
    if (!account) return;
    setConfirmDeleteOpen(true);
  }

  function confirmDelete() {
    if (!account) return;

    startTransition(async () => {
      const res = await deleteAccount(account.id);
      setConfirmDeleteOpen(false);
      if (res.success) {
        toast({ title: 'Dompet Dihapus' });
        onOpenChange(false);
        if (onSuccess) onSuccess();
        else router.refresh();
      } else {
        setError(res.error || 'Gagal menghapus dompet.');
      }
    });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">
              {account ? 'Kelola Dompet / Rekening' : 'Tambah Dompet / Rekening'}
            </DialogTitle>
            {account && !account.isDefault && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={isPending}
                className="p-1.5 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                title="Hapus Dompet"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5 pt-2 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nama Dompet</label>
            <input
              type="text"
              placeholder="Contoh: BCA, Mandiri, GoPay, Dompet Saku"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white font-medium focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-zinc-700 dark:text-zinc-300">Tipe Dompet</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'bank', label: 'Bank Operasional', sub: 'Transaksi harian', iconComp: Building2, defaultIcon: 'Building2' },
                { id: 'savings', label: 'Dompet Tabungan', sub: 'Anti saldo dobel', iconComp: PiggyBank, defaultIcon: 'PiggyBank', defaultColor: '#16a34a' },
                { id: 'ewallet', label: 'E-Wallet', sub: 'GoPay, OVO, DANA', iconComp: Smartphone, defaultIcon: 'Smartphone' },
                { id: 'cash', label: 'Tunai / Cash', sub: 'Dompet fisik', iconComp: Coins, defaultIcon: 'Coins' },
                { id: 'custody', label: 'Kantong Titipan', sub: 'Uang orang lain', iconComp: ShieldCheck, defaultIcon: 'ShieldCheck', defaultColor: '#4f46e5' },
              ].map((item) => {
                const IconComp = item.iconComp;
                const isSelected = type === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setType(item.id as any);
                      setIcon(item.defaultIcon);
                      if (item.defaultColor) setColor(item.defaultColor);
                    }}
                    className={cn(
                      'flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all touch-manipulation',
                      item.id === 'custody' && 'col-span-2',
                      isSelected
                        ? item.id === 'savings'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : item.id === 'custody'
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                        : 'bg-white dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                    )}
                  >
                    <IconComp className="w-4 h-4 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-xs leading-tight truncate">{item.label}</p>
                      <p className={cn(
                        'text-[10px] truncate mt-0.5',
                        isSelected ? 'opacity-80' : 'text-zinc-400 dark:text-zinc-500'
                      )}>
                        {item.sub}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {type === 'savings' && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-[11px] font-medium leading-relaxed">
              ✓ <strong>Dompet Tabungan:</strong> Saldo di dompet ini otomatis diakui sebagai <strong>Tabungan</strong> di menu Tabungan dan tidak dihitung ganda (tidak dobel) dengan Kekayaan Bersih maupun kas harian.
            </div>
          )}

          {type === 'custody' && (
            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/70 text-indigo-800 dark:text-indigo-300 text-[11px] font-medium leading-relaxed">
              ✓ <strong>Kantong Titipan:</strong> Terpisah total dari <strong>Saldo Utama</strong>, tidak masuk hitungan Aman Belanja/hari, dan tidak dihitung sebagai aset pribadi di Kekayaan Bersih.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Saldo Awal (Rp)</label>
              <div className="relative flex items-center bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 focus-within:ring-1 focus-within:ring-zinc-900 dark:focus-within:ring-white">
                <span className="text-zinc-400 dark:text-zinc-500 font-bold mr-1.5 select-none">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={
                    initialBalance === '-'
                      ? '-'
                      : rawAbsBalance > 0 || initialBalance === '0'
                      ? `${isNegInitial && rawAbsBalance > 0 ? '-' : ''}${rawAbsBalance.toLocaleString('id-ID')}`
                      : ''
                  }
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    const neg = v.startsWith('-');
                    const digits = v.replace(/[^0-9]/g, '');
                    setInitialBalance(neg ? `-${digits}` : digits);
                  }}
                  className="w-full bg-transparent font-bold text-zinc-900 dark:text-white focus:outline-none tabular-nums touch-manipulation"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-zinc-700 dark:text-zinc-300">Nomor Rekening / Akun</label>
              <input
                type="text"
                placeholder="Opsional (mis: 123456789)"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
              />
            </div>
          </div>

          {(type === 'bank' || type === 'savings' || type === 'ewallet') && (
            <div className="space-y-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/70">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">Bunga (% / tahun)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="6.25"
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value.replace(/[^0-9.,]/g, ''))}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">Pajak Bunga (%)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="20"
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value.replace(/[^0-9.,]/g, ''))}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">Cair Bunga</label>
                  <select
                    value={payoutFreq}
                    onChange={(e) => setPayoutFreq(e.target.value as 'monthly' | 'daily')}
                    className="w-full px-2.5 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-[11px] font-semibold text-zinc-900 dark:text-white"
                  >
                    <option value="monthly">Tiap Bulan</option>
                    <option value="daily">Tiap Hari</option>
                  </select>
                </div>
                {payoutFreq === 'monthly' && (
                  <div className="space-y-1">
                    <label className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">Tgl Cair (0=Akhir Bln)</label>
                    <input
                      type="number"
                      min={0}
                      max={31}
                      value={payoutDay}
                      onChange={(e) => setPayoutDay(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-zinc-900 dark:text-white tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-zinc-200/60 dark:border-zinc-700/60">
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">Biaya Admin / Bln (Rp)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatRupiahInput(monthlyAdminFee)}
                    onChange={(e) => setMonthlyAdminFee(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-zinc-700 dark:text-zinc-300 text-[11px]">Tgl Potong (0=Akhir Bln)</label>
                  <input
                    type="number"
                    min={0}
                    max={31}
                    value={adminFeeDay}
                    onChange={(e) => setAdminFeeDay(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl font-bold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Color & Icon Picker */}
          <div className="space-y-1.5">
            <label className="font-semibold text-zinc-700 dark:text-zinc-300">Warna Aksen</label>
            <div className="flex items-center gap-2">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setColor(c.hex)}
                  aria-label={`Pilih warna ${c.name}`}
                  title={c.name}
                  className={`w-6 h-6 rounded-full transition-transform ${color === c.hex ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-white scale-110' : 'opacity-80 hover:opacity-100'}`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>

          {type !== 'custody' && type !== 'savings' && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="isDefaultAccount"
                checked={isDefault}
                disabled={Boolean(account?.isDefault)}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="w-4 h-4 rounded text-zinc-900 focus:ring-zinc-900 dark:focus:ring-white border-zinc-300 dark:border-zinc-700 disabled:opacity-60"
              />
              <label htmlFor="isDefaultAccount" className="font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                {account?.isDefault
                  ? 'Dompet Utama saat ini (pilih dompet lain sebagai default untuk memindahkan)'
                  : 'Jadikan Dompet Utama (Default)'}
              </label>
            </div>
          )}

          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-3.5 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 touch-manipulation"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl font-semibold shadow-sm transition-all touch-manipulation"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Dompet'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <ConfirmDialog
      open={confirmDeleteOpen}
      onOpenChange={setConfirmDeleteOpen}
      title="Hapus dompet?"
      description={`Dompet "${account?.name ?? ''}" akan dihapus. Pastikan saldo dan transaksi terkait sudah kamu periksa.`}
      confirmLabel="Hapus Dompet"
      destructive
      pending={isPending}
      onConfirm={confirmDelete}
    />
    </>
  );
}
