'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Sparkles,
  Wand2,
  HandCoins,
  ShieldAlert,
  FileSpreadsheet,
  ArrowRight,
  ArrowLeft,
  Check,
  Eye,
  LayoutGrid,
  RotateCcw,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { cn, triggerHaptic } from '@/lib/utils';

export const RELEASE_TOUR_VERSION = '2026-v2';
const REPLAY_EVENT = 'mybudget:open-release-tour';

/** Trigger the step-by-step release tutorial manually from anywhere (e.g. Settings). */
export function openFeatureReleaseTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REPLAY_EVENT));
  }
}

interface TourStep {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  accentBg: string;
  accentText: string;
  steps: string[];
  ctaLabel?: string;
  ctaHref?: string;
  preview: React.ReactNode;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'smart-input',
    badge: 'Fitur Baru 1/4',
    title: 'Ketik Cepat (Smart Input) & Kalkulator',
    subtitle: 'Catat transaksi cukup dalam 1 kalimat alami — nominal, kategori, dan dompet terisi otomatis.',
    icon: Wand2,
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    steps: [
      'Buka tombol Catat Transaksi (+) di Beranda atau menu Transaksi.',
      'Ketik di kotak Ketik Cepat, contoh: "kopi 22rb bca" atau hitung langsung "makan 25+15rb tunai".',
      'Tekan tombol Isi Form (atau Enter) — seluruh kolom langsung terisi, tinggal klik Simpan!',
    ],
    ctaLabel: 'Coba di Transaksi',
    ctaHref: '/transactions?action=new',
    preview: (
      <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700 space-y-2">
        <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200">
          <Wand2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
          <span className="truncate">makan 25+15rb bca</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            Keluar
          </span>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200">
            Makan
          </span>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
            Rp 40.000
          </span>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
            BCA
          </span>
        </div>
      </div>
    ),
  },
  {
    id: 'receivables',
    badge: 'Fitur Baru 2/4',
    title: 'Piutang & Talangan (Split Bill)',
    subtitle: 'Pantau uang yang dipinjam teman atau talangan makan bareng — otomatis sinkron ke saldo dompet.',
    icon: HandCoins,
    accentBg: 'bg-amber-50 dark:bg-amber-950/60',
    accentText: 'text-amber-600 dark:text-amber-400',
    steps: [
      'Buka menu Utang & Cicilan, lalu pilih tab "Piutang & Talangan".',
      'Klik Catat Piutang, isi nama teman & nominal — centang "Potong saldo dompet" bila kamu menalangi.',
      'Saat teman transfer balik, klik Terima Bayar dan pilih dompet penerima agar saldo otomatis bertambah!',
    ],
    ctaLabel: 'Buka Piutang & Talangan',
    ctaHref: '/debts?tab=receivables',
    preview: (
      <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold text-xs flex items-center justify-center flex-shrink-0">
              B
            </div>
            <div className="min-w-0">
              <p className="font-bold text-xs text-zinc-900 dark:text-white truncate">Budi · Talangan Makan</p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">Sisa Rp 85.000 · Dari BCA</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold flex-shrink-0">
            Terima Bayar
          </span>
        </div>
        <div className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
          <div className="h-full w-1/3 bg-amber-500 rounded-full" />
        </div>
      </div>
    ),
  },
  {
    id: 'budget-guard',
    badge: 'Fitur Baru 3/4',
    title: 'Live Budget Guard & Rollover Sisa',
    subtitle: 'Lihat sisa anggaran secara real-time sebelum transaksi disimpan, dan bawa sisa budget bulan lalu.',
    icon: ShieldAlert,
    accentBg: 'bg-blue-50 dark:bg-blue-950/60',
    accentText: 'text-blue-600 dark:text-blue-400',
    steps: [
      'Saat mengetik nominal pengeluaran di kategori yang punya budget, bar peringatan langsung muncul di bawah nominal.',
      'Warna bar otomatis berubah (Hijau Aman → Kuning ≥80% → Merah Melebihi Batas) sebelum kamu tekan Simpan.',
      'Di halaman Anggaran, klik tombol "Rollover Sisa" untuk menambahkan sisa positif siklus lalu ke siklus ini.',
    ],
    ctaLabel: 'Buka Anggaran',
    ctaHref: '/budget',
    preview: (
      <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
            <ShieldAlert className="w-3.5 h-3.5" />
            Sisa budget Makan setelah ini
          </span>
          <span className="font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">Rp 145.000</span>
        </div>
        <div className="w-full h-1.5 bg-white/80 dark:bg-zinc-800 rounded-full overflow-hidden">
          <div className="h-full w-[82%] bg-amber-500 rounded-full" />
        </div>
        <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <RotateCcw className="w-3 h-3 text-emerald-600" /> Rollover Sisa tersedia di Anggaran
          </span>
          <span className="font-bold">82%</span>
        </div>
      </div>
    ),
  },
  {
    id: 'export-summary',
    badge: 'Fitur Baru 4/4',
    title: 'Ekspor CSV/Excel & Salin Ringkasan',
    subtitle: 'Unduh data transaksi sesuai filter ke Excel atau salin ringkasan siklus rapi ke WhatsApp/Catatan.',
    icon: FileSpreadsheet,
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/60',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    steps: [
      'Buka halaman Laporan atau Buku Transaksi, lalu atur filter siklus, kategori, atau dompet yang diinginkan.',
      'Klik tombol CSV / Ekspor Excel untuk mengunduh tabel rapi lengkap dengan kolom Dompet Asal & Tujuan.',
      'Di halaman Laporan, klik "Salin Ringkasan" untuk menyalin rekap pemasukan, pengeluaran & top 5 kategori.',
    ],
    ctaLabel: 'Buka Laporan',
    ctaHref: '/reports',
    preview: (
      <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px] font-bold">
          <Copy className="w-3.5 h-3.5" />
          <span>Salin Ringkasan</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold">
          <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
          <span>Ekspor Excel (.csv)</span>
        </div>
      </div>
    ),
  },
  {
    id: 'polish-done',
    badge: 'Selesai · Tips Cepat',
    title: 'Tampilan Baru & Pintasan Cepat HP',
    subtitle: 'Semua tampilan kini lebih tajam, ringan, dan nyaman dioperasikan satu tangan di layar HP.',
    icon: Sparkles,
    accentBg: 'bg-zinc-900 dark:bg-white',
    accentText: 'text-white dark:text-zinc-900',
    steps: [
      'Kartu Saldo Obsidian di Beranda langsung menampilkan saldo utama & 4 aksi cepat tanpa perlu scroll.',
      'Ketuk ikon Mata di pojok kanan atas layar HP untuk menyembunyikan/menampilkan saldo di semua halaman.',
      'Ketuk tombol Menu di bawah untuk membuka App Drawer 2-kolom ringkas — panduan ini bisa diputar ulang kapan saja di Pengaturan!',
    ],
    preview: (
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2.5 rounded-xl bg-zinc-900 text-white space-y-1">
          <div className="flex items-center justify-between text-[10px] text-zinc-400">
            <span>Privasi Global</span>
            <Eye className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <p className="text-xs font-bold">1 Ketuk Sembunyi</p>
        </div>
        <div className="p-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white space-y-1">
          <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
            <span>App Drawer</span>
            <LayoutGrid className="w-3.5 h-3.5 text-blue-500" />
          </div>
          <p className="text-xs font-bold">Grid 2 Kolom</p>
        </div>
      </div>
    ),
  },
];

interface FeatureReleaseTourProps {
  userId?: string;
  userRole?: string;
  isImpersonating?: boolean;
}

export function FeatureReleaseTour({ userId, userRole, isImpersonating }: FeatureReleaseTourProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  const storageKey = userId ? `mybudget_release_tour_${userId}_${RELEASE_TOUR_VERSION}` : null;
  const isExcludedRoute =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/admin') ||
    (userRole === 'admin' && !isImpersonating);

  // Auto-open once per user per release version
  useEffect(() => {
    if (!storageKey || isExcludedRoute) return;
    try {
      const seen = localStorage.getItem(storageKey);
      if (!seen) {
        const timer = setTimeout(() => {
          setStepIdx(0);
          setOpen(true);
        }, 650);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }, [storageKey, isExcludedRoute]);

  // Listen for manual replay trigger from Settings
  useEffect(() => {
    function handleReplay() {
      setStepIdx(0);
      setOpen(true);
    }
    window.addEventListener(REPLAY_EVENT, handleReplay);
    return () => window.removeEventListener(REPLAY_EVENT, handleReplay);
  }, []);

  function markSeenAndClose() {
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, 'done');
      } catch {
        // Ignore
      }
    }
    setOpen(false);
  }

  function handleNext() {
    triggerHaptic('selection');
    if (stepIdx < TOUR_STEPS.length - 1) {
      setStepIdx((prev) => prev + 1);
    } else {
      markSeenAndClose();
    }
  }

  function handlePrev() {
    triggerHaptic('selection');
    if (stepIdx > 0) setStepIdx((prev) => prev - 1);
  }

  function handleTryFeature(href: string) {
    triggerHaptic('light');
    markSeenAndClose();
    router.push(href);
  }

  if (!userId || isExcludedRoute) return null;

  const current = TOUR_STEPS[stepIdx];
  const Icon = current.icon;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) markSeenAndClose();
      }}
    >
      <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 p-0 overflow-hidden shadow-2xl">
        {/* Top Accent Banner */}
        <div className="px-5 pt-5 pb-4 bg-zinc-50/90 dark:bg-zinc-950/60 border-b border-zinc-100 dark:border-zinc-800 space-y-3">
          <div className="flex items-center justify-between gap-2 pr-6">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-zinc-900 dark:bg-white text-white dark:text-zinc-900">
              <Sparkles className="w-3 h-3" />
              <span>{current.badge}</span>
            </span>
            <span className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 tabular-nums">
              Langkah {stepIdx + 1} / {TOUR_STEPS.length}
            </span>
          </div>

          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  'w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-sm',
                  current.accentBg,
                  current.accentText
                )}
              >
                <Icon className="w-5 h-5" strokeWidth={2.2} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="font-extrabold text-base sm:text-[17px] text-zinc-900 dark:text-white leading-snug">
                  {current.title}
                </DialogTitle>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  {current.subtitle}
                </p>
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Body: Mini Visual Preview + Step-by-Step 1-2-3 Guide */}
        <div className="px-5 py-4 space-y-4">
          {/* Interactive-style Visual Preview */}
          <div className="animate-in fade-in-50 duration-200">{current.preview}</div>

          {/* Numbered Step-by-Step Instructions */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Cara Pakai (Langkah demi Langkah)
            </p>
            <ol className="space-y-2">
              {current.steps.map((text, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white font-extrabold text-[10.5px] flex items-center justify-center flex-shrink-0 mt-0.5 tabular-nums border border-zinc-200/80 dark:border-zinc-700">
                    {idx + 1}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Optional Direct Try Button */}
          {current.ctaHref && current.ctaLabel && (
            <button
              type="button"
              onClick={() => handleTryFeature(current.ctaHref!)}
              className="w-full py-2 px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.99] touch-manipulation"
            >
              <span>{current.ctaLabel}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Footer: Progress Dots + Prev / Skip / Next */}
        <div className="px-5 py-3.5 bg-zinc-50/70 dark:bg-zinc-950/40 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
          {/* Progress Dots */}
          <div className="flex items-center gap-1.5">
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Ke langkah ${idx + 1}`}
                onClick={() => setStepIdx(idx)}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-200',
                  idx === stepIdx
                    ? 'w-5 bg-zinc-900 dark:bg-white'
                    : 'w-1.5 bg-zinc-300 dark:bg-zinc-700 hover:bg-zinc-400'
                )}
              />
            ))}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5">
            {stepIdx > 0 ? (
              <button
                type="button"
                onClick={handlePrev}
                className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1 active:scale-95 transition-all touch-manipulation"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={markSeenAndClose}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors touch-manipulation"
              >
                Lewati
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold shadow-sm inline-flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation"
            >
              {isLast ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                  <span>Mulai Gunakan</span>
                </>
              ) : (
                <>
                  <span>Lanjut</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
