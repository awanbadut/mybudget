'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Sparkles,
  ShieldCheck,
  Percent,
  Wand2,
  Scale,
  ArrowRight,
  ArrowLeft,
  Check,
  Eye,
  LayoutGrid,
  ExternalLink,
} from 'lucide-react';
import { cn, triggerHaptic } from '@/lib/utils';

export const RELEASE_TOUR_VERSION = '2026-v3';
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
    id: 'custody-funds',
    badge: 'Fitur Baru 1/4',
    title: 'Uang Titipan & Kantong Titipan',
    subtitle: 'Catat uang orang lain di rekeningmu tanpa mencampur saldo utama, anggaran, maupun pemasukan pribadi.',
    icon: ShieldCheck,
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/60',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    steps: [
      'Buka Utang & Piutang → Tab Titipan (atau klik tombol Kelola pada kartu Kantong Titipan di Beranda).',
      'Catat nama penitip, nominal, dan bank tempat uang dititipkan (misal BCA) — saldo kartu bank tetap menampilkan murni uangmu sendiri.',
      'Saat mengembalikan penuh/bertahap, klik Kembalikan agar saldo fisik bank & Kantong Titipan otomatis sinkron.',
    ],
    ctaLabel: 'Buka Uang Titipan',
    ctaHref: '/debts?tab=custody',
    preview: (
      <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-xs text-zinc-900 dark:text-white truncate">Kantong Titipan · Terpisah</p>
          <p className="text-[10px] text-indigo-700 dark:text-indigo-300 tabular-nums">Rp 500.000 titipan · BCA tetap murni milikmu</p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold flex-shrink-0">
          Kelola
        </span>
      </div>
    ),
  },
  {
    id: 'interest-hub',
    badge: 'Fitur Baru 2/4',
    title: 'Pusat Bunga, Pajak & Biaya Admin Bank',
    subtitle: 'Kelola suku bunga tiap rekening (mis. 6,25%), pajak 20%, jadwal cair, biaya admin otomatis & proyeksi compounding.',
    icon: Percent,
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    steps: [
      'Buka menu baru Bunga & Bank di Sidebar atau Menu Aplikasi HP.',
      'Atur tarif bunga, pajak, jadwal cair (Tiap Bulan / Harian), serta biaya admin bulanan otomatis per bank.',
      'Lihat grafik proyeksi pertumbuhan 6 bln–5 thn, analisis impas biaya admin, dan catat bunga bersih dalam 1 ketuk!',
    ],
    ctaLabel: 'Buka Bunga & Bank',
    ctaHref: '/interest',
    preview: (
      <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-xs text-zinc-900 dark:text-white truncate">Krom Bank · 6.25% p.a. (Pajak 20%)</p>
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 tabular-nums">Cair Tgl 1 · Bebas Biaya Admin</p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold flex-shrink-0">
          Proyeksi
        </span>
      </div>
    ),
  },
  {
    id: 'smart-input-setting',
    badge: 'Fitur Baru 3/4',
    title: 'Ketik Cepat Otomatis (Bisa On/Off)',
    subtitle: 'Aktifkan atau matikan kolom Smart Input sesuai kebutuhan langsung dari Pengaturan Akun.',
    icon: Wand2,
    accentBg: 'bg-blue-50 dark:bg-blue-950/60',
    accentText: 'text-blue-600 dark:text-blue-400',
    steps: [
      'Buka menu Pengaturan → Preferensi Fitur → Ketik Cepat Otomatis (Smart Input).',
      'Aktifkan jika ingin mengetik kalimat cepat seperti "kopi 22rb bca" atau "makan 25+15rb tunai".',
      'Biarkan nonaktif bila ingin form tambah transaksi tetap ringkas — perubahan tersimpan per akun lintas perangkat.',
    ],
    ctaLabel: 'Buka Pengaturan Fitur',
    ctaHref: '/settings',
    preview: (
      <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-xs text-zinc-900 dark:text-white truncate">Ketik Cepat Otomatis</p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">Aktifkan atau matikan kapan saja</p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
          Switch On/Off
        </span>
      </div>
    ),
  },
  {
    id: 'privacy-opname',
    badge: 'Fitur Baru 4/4',
    title: 'Privasi Mata 100% & Opname Saldo Nyata',
    subtitle: 'Sembunyikan seluruh angka di setiap halaman & modal dalam 1 ketuk, plus sesuaikan saldo fisik bank.',
    icon: Scale,
    accentBg: 'bg-amber-50 dark:bg-amber-950/60',
    accentText: 'text-amber-600 dark:text-amber-400',
    steps: [
      'Ketuk ikon Mata di header HP atau Sidebar untuk menyembunyikan 100% angka uang di Beranda, Grafik, Laporan, hingga Modal.',
      'Ketuk kartu dompet mana pun di Beranda lalu klik Sesuaikan Saldo untuk menyamakan dengan saldo nyata m-banking.',
      'Semua input nominal kini otomatis berformat ribuan (100.000) agar lebih mudah dibaca dan bebas salah nol!',
    ],
    preview: (
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2.5 rounded-xl bg-zinc-900 text-white space-y-1">
          <div className="flex items-center justify-between text-[10px] text-zinc-400">
            <span>Privasi 100%</span>
            <Eye className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <p className="text-xs font-bold">•••••• di Semua Menu</p>
        </div>
        <div className="p-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white space-y-1">
          <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
            <span>Format Input</span>
            <LayoutGrid className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <p className="text-xs font-bold tabular-nums">1.500.000</p>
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
