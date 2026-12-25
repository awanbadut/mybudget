'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateSettings, toggleSmartInputSetting, getExportData } from '@/actions/settings';
import { changePassword } from '@/actions/user';
import { importData } from '@/actions/import';
import { logoutAction } from '@/actions/auth';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { CategoryManager } from '@/components/CategoryManager';
import { ThemeToggle } from '@/components/ThemeToggle';
import { openFeatureReleaseTour } from '@/components/FeatureReleaseTour';
import { getJakartaTodayString } from '@/lib/dates';
import { formatRupiahInput } from '@/lib/currency';
import { Download, Upload, User, Wallet, Calendar, LogOut, KeyRound, Sparkles, Wand2, SlidersHorizontal } from 'lucide-react';

interface UserData {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  createdAt?: Date;
}

interface SettingsData {
  salary: number;
  salaryDate: number;
  rentBudget: number;
  foodBudget: number;
  entertainmentBudget: number;
  toiletries_budget: number;
  transportBudget: number;
  startWorkDate: string | null;
  salaryProrateEnabled: boolean;
  salaryProrateMethod: string;
  smartInputEnabled?: boolean;
}

interface CategoryType {
  id: string;
  name: string;
  type: string;
  color: string | null;
  icon: string | null;
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.02)] p-5 sm:p-6 space-y-4 transition-colors">
      <div className="flex items-center gap-2.5 pb-3 border-b border-zinc-100 dark:border-zinc-800">
        <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center">
          <Icon className="w-4 h-4" />
        </div>
        <h2 className="font-semibold text-base text-zinc-900 dark:text-white">{title}</h2>
      </div>
      <div className="space-y-4 text-xs">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block font-semibold text-zinc-700 dark:text-zinc-300 text-xs">{label}</label>
      {children}
    </div>
  );
}

export function SettingsClient({
  user,
  settings,
  categories,
}: {
  user?: UserData | null;
  settings?: SettingsData | null;
  categories?: CategoryType[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // Settings form
  const [name, setName] = useState(user?.name || '');
  const [salary, setSalary] = useState(String(settings?.salary || 0));
  const [salaryDate, setSalaryDate] = useState(String(settings?.salaryDate || 25));
  const [rentBudget, setRentBudget] = useState(String(settings?.rentBudget || 0));
  const [foodBudget, setFoodBudget] = useState(String(settings?.foodBudget || 0));
  const [entertainmentBudget, setEntertainmentBudget] = useState(String(settings?.entertainmentBudget || 0));
  const [toiletries_budget, setToiletries_budget] = useState(String(settings?.toiletries_budget || 0));
  const [transportBudget, setTransportBudget] = useState(String(settings?.transportBudget || 0));
  const [startWorkDate, setStartWorkDate] = useState(settings?.startWorkDate || '');
  const [prorateEnabled, setProrateEnabled] = useState(settings?.salaryProrateEnabled || false);
  const [prorateMethod, setProrateMethod] = useState(settings?.salaryProrateMethod || 'calendar_days');
  const [smartInputEnabled, setSmartInputEnabled] = useState(Boolean(settings?.smartInputEnabled));
  const [isTogglingSmartInput, setIsTogglingSmartInput] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const parsedSalaryNum = parseInt(salary, 10) || 0;

  async function handleSave() {
    if (!name.trim()) {
      toast({ title: 'Nama lengkap tidak boleh kosong', variant: 'destructive' });
      return;
    }
    const clampedSalaryDate = Math.min(31, Math.max(1, parseInt(salaryDate, 10) || 25));
    startTransition(async () => {
      const result = await updateSettings({
        name: name.trim(),
        salary: parsedSalaryNum,
        salaryDate: clampedSalaryDate,
        rentBudget: parseInt(rentBudget, 10) || 0,
        foodBudget: parseInt(foodBudget, 10) || 0,
        entertainmentBudget: parseInt(entertainmentBudget, 10) || 0,
        toiletries_budget: parseInt(toiletries_budget, 10) || 0,
        transportBudget: parseInt(transportBudget, 10) || 0,
        startWorkDate: startWorkDate || null,
        salaryProrateEnabled: prorateEnabled,
        salaryProrateMethod: prorateMethod as 'calendar_days' | 'working_days',
        smartInputEnabled,
      });
      if (result.success) {
        setSalaryDate(String(clampedSalaryDate));
        toast({ title: 'Pengaturan berhasil disimpan ✓' });
        router.refresh();
      } else {
        toast({ title: result.error || 'Terjadi kesalahan', variant: 'destructive' });
      }
    });
  }

  async function handleToggleSmartInput(checked: boolean) {
    const previous = smartInputEnabled;
    setSmartInputEnabled(checked);
    setIsTogglingSmartInput(true);
    try {
      const result = await toggleSmartInputSetting(checked);
      if (result.success) {
        toast({
          title: checked
            ? 'Ketik Cepat Otomatis diaktifkan ✓'
            : 'Ketik Cepat Otomatis dinonaktifkan',
          description: checked
            ? 'Kolom ketik cepat kini tampil saat menambah transaksi baru.'
            : 'Form tambah transaksi kini tampil lebih ringkas.',
        });
        router.refresh();
      } else {
        setSmartInputEnabled(previous);
        toast({ title: result.error || 'Gagal menyimpan preferensi', variant: 'destructive' });
      }
    } catch {
      setSmartInputEnabled(previous);
      toast({ title: 'Gagal menyimpan preferensi', variant: 'destructive' });
    } finally {
      setIsTogglingSmartInput(false);
    }
  }

  async function handleChangePassword() {
    setPasswordError('');
    startTransition(async () => {
      const result = await changePassword({ currentPassword, newPassword, confirmPassword });
      if (result.success) {
        toast({ title: 'Password berhasil diganti' });
        setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      } else {
        setPasswordError(result.error || 'Terjadi kesalahan');
      }
    });
  }

  async function handleExport() {
    startTransition(async () => {
      const result = await getExportData();
      if (result.success && result.data) {
        const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mybudget-export-${getJakartaTodayString()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast({ title: 'Data berhasil diekspor' });
      } else {
        toast({ title: 'Ekspor gagal', variant: 'destructive' });
      }
    });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      startTransition(async () => {
        const result = await importData(json);
        if (result.success) {
          toast({ title: `Import berhasil: ${result.imported} transaksi diimpor ✓` });
          router.refresh();
        } else {
          toast({ title: result.error || 'Import gagal', variant: 'destructive' });
        }
      });
    } catch {
      toast({ title: 'File tidak valid. Pastikan format JSON benar.', variant: 'destructive' });
    }
    e.target.value = '';
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-extrabold text-xl sm:text-2xl text-zinc-900 dark:text-white tracking-tight leading-tight">
            Pengaturan Akun
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Atur profil, siklus penggajian, dan preferensi aplikasi
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={openFeatureReleaseTour}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-xs font-semibold transition-all active:scale-95 touch-manipulation"
            title="Putar ulang panduan fitur baru step-by-step"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Panduan Fitur Baru</span>
            <span className="sm:hidden">Panduan</span>
          </button>
          <ThemeToggle showLabel className="px-3 py-2 text-xs" />
        </div>
      </div>

      {/* Info Akun */}
      <Section title="Info Akun" icon={User}>
        <div className="flex items-center justify-between py-1">
          <span className="text-zinc-500 dark:text-zinc-400 font-medium">Username</span>
          <span className="font-semibold text-zinc-900 dark:text-white">{user?.username || '-'}</span>
        </div>
        {user?.email && (
          <div className="flex items-center justify-between py-1">
            <span className="text-zinc-500 dark:text-zinc-400 font-medium">Email</span>
            <span className="font-semibold text-zinc-900 dark:text-white truncate max-w-[180px]">{user.email}</span>
          </div>
        )}
        <Field label="Nama Lengkap">
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
          />
        </Field>
      </Section>

      {/* Preferensi Fitur */}
      <Section title="Preferensi Fitur" icon={SlidersHorizontal}>
        <div className="flex items-start justify-between gap-4 p-3.5 rounded-2xl bg-zinc-50/80 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Wand2 className="w-4 h-4" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-zinc-900 dark:text-white text-xs sm:text-sm">
                  Ketik Cepat Otomatis (Smart Input)
                </p>
                <span
                  className={
                    smartInputEnabled
                      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                      : 'px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-200/80 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                  }
                >
                  {smartInputEnabled ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Tampilkan kolom ketik cepat di form <strong>Catat Transaksi Baru</strong> untuk mengisi nominal, kategori, dan dompet otomatis dari satu kalimat (contoh: <span className="font-medium text-zinc-700 dark:text-zinc-300">&quot;kopi 22rb bca&quot;</span> atau <span className="font-medium text-zinc-700 dark:text-zinc-300">&quot;makan 25+15rb tunai&quot;</span>). Matikan jika ingin form yang lebih ringkas.
              </p>
            </div>
          </div>
          <div className="pt-1 flex-shrink-0">
            <Switch
              checked={smartInputEnabled}
              disabled={isTogglingSmartInput}
              onCheckedChange={handleToggleSmartInput}
              aria-label="Aktifkan Ketik Cepat Otomatis (Smart Input)"
            />
          </div>
        </div>
      </Section>

      <Section title="Parameter Penghasilan & Siklus Gaji" icon={Wallet}>
        {/* Contextual note for student / irregular income mode */}
        {parsedSalaryNum === 0 && (
          <div className="rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40 p-3 text-[11px] text-blue-700 dark:text-blue-300 leading-relaxed">
            <span className="font-semibold">Mode Kiriman / Uang Saku 🎓 </span>
            Gaji Anda saat ini 0. Jika menerima uang tidak tentu (kiriman orang tua, freelance, dll),
            biarkan gaji di 0 dan catat setiap pemasukan lewat menu <strong>Transaksi</strong>.
            Isi gaji hanya jika ingin mengaktifkan siklus anggaran bulanan otomatis.
          </div>
        )}
        <Field label="Gaji Pokok Bulanan (Rp)">
          <input
            value={formatRupiahInput(salary)}
            onChange={e => setSalary(e.target.value.replace(/[^0-9]/g, ''))}
            inputMode="numeric"
            placeholder="0 = tidak pakai siklus gaji"
            className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation"
          />
        </Field>
        {parsedSalaryNum > 0 && (
          <>
            <Field label="Tanggal Gajian Siklus (1 sampai 31)">
              <input
                type="number"
                value={salaryDate}
                onChange={e => setSalaryDate(e.target.value.replace(/[^0-9]/g, ''))}
                inputMode="numeric"
                placeholder="25"
                min={1}
                max={31}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation"
              />
            </Field>
            <Field label="Tanggal Mulai Kerja">
              <input
                type="date"
                value={startWorkDate}
                onChange={e => setStartWorkDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
              />
            </Field>
            <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div>
                <p className="font-semibold text-zinc-900 dark:text-white text-xs">Penyesuaian Masuk Kerja (Prorata)</p>
                <p className="text-[11px] text-zinc-400 dark:text-zinc-500">Hitung proporsional gaji jika mulai kerja di pertengahan bulan</p>
              </div>
              <Switch checked={prorateEnabled} onCheckedChange={setProrateEnabled} />
            </div>
            {prorateEnabled && (
              <Field label="Metode Hitung Prorata">
                <Select value={prorateMethod} onValueChange={setProrateMethod}>
                  <SelectTrigger className="w-full bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white touch-manipulation">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white">
                    <SelectItem value="calendar_days">Berdasarkan Hari Kalender (jumlah hari bulan)</SelectItem>
                    <SelectItem value="working_days">Berdasarkan Hari Kerja (Senin - Jumat)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </>
        )}
      </Section>

      <Section title="Alokasi Anggaran Bulanan" icon={Calendar}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Budget Kos / Sewa (Rp)">
            <input value={formatRupiahInput(rentBudget)} onChange={e => setRentBudget(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="0" className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation" />
          </Field>
          <Field label="Budget Makan (Rp)">
            <input value={formatRupiahInput(foodBudget)} onChange={e => setFoodBudget(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="0" className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation" />
          </Field>
          <Field label="Budget Hiburan (Rp)">
            <input value={formatRupiahInput(entertainmentBudget)} onChange={e => setEntertainmentBudget(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="0" className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation" />
          </Field>
          <Field label="Budget Toiletries (Rp)">
            <input value={formatRupiahInput(toiletries_budget)} onChange={e => setToiletries_budget(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="0" className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation" />
          </Field>
          <Field label="Budget Transport (Rp)">
            <input value={formatRupiahInput(transportBudget)} onChange={e => setTransportBudget(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="0" className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl font-sans font-bold text-base sm:text-base text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white tabular-nums touch-manipulation" />
          </Field>
        </div>
      </Section>

      <button
        onClick={handleSave}
        disabled={isPending}
        className="w-full py-3.5 bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl text-sm font-semibold shadow-sm transition-all active:scale-[0.99] touch-manipulation"
      >
        {isPending ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}
      </button>

      {/* Kategori */}
      {categories && <CategoryManager categories={categories} />}

      {/* Ganti Password */}
      <Section title="Ganti Password" icon={KeyRound}>
        <Field label="Password Saat Ini">
          <input
            type="password"
            value={currentPassword}
            onChange={e => setCurrentPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
          />
        </Field>
        <Field label="Password Baru">
          <input
            type="password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
          />
        </Field>
        <Field label="Konfirmasi Password Baru">
          <input
            type="password"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded-xl text-base sm:text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:focus:ring-white touch-manipulation"
          />
        </Field>
        {passwordError && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{passwordError}</p>}
        <button
          onClick={handleChangePassword}
          disabled={isPending}
          className="mt-2 w-full py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white rounded-xl text-xs font-semibold transition-colors"
        >
          {isPending ? 'Menyimpan...' : 'Perbarui Password'}
        </button>
      </Section>

      {/* Ekspor & Impor Data */}
      <Section title="Manajemen Data" icon={Download}>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed pb-2 border-b border-zinc-100 dark:border-zinc-800">
          Ekspor semua datamu (transaksi, tabungan, utang) ke dalam file JSON untuk cadangan, atau impor dari file cadangan yang sudah ada.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            onClick={handleExport}
            disabled={isPending}
            className="flex-1 py-2.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor Data (JSON)</span>
          </button>
          
          <label className="flex-1 py-2.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>Impor Data</span>
            <input type="file" accept=".json" className="hidden" onChange={handleImport} disabled={isPending} />
          </label>
        </div>
      </Section>

      <div className="pt-2">
        <button
          onClick={() => setShowLogoutConfirm(true)}
          className="w-full py-2.5 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/60 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2 touch-manipulation"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar dari Akun</span>
        </button>
      </div>

      <Dialog open={showLogoutConfirm} onOpenChange={setShowLogoutConfirm}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-2xl shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="font-bold text-base text-zinc-900 dark:text-white">Keluar dari Akun</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Apakah kamu yakin ingin keluar? Sesi aktif akan dihapus.</p>
          <DialogFooter className="pt-3 flex gap-2 sm:justify-end">
            <button
              onClick={() => setShowLogoutConfirm(false)}
              className="flex-1 sm:flex-initial px-3.5 py-1.5 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs"
            >
              Batal
            </button>
            <button
              onClick={() => logoutAction()}
              className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm"
            >
              Ya, Keluar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
