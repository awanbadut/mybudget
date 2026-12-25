'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { openFeatureReleaseTour } from '@/components/FeatureReleaseTour';
import {
  Search,
  Home,
  ArrowLeftRight,
  PieChart,
  CreditCard,
  HandCoins,
  PiggyBank,
  BarChart3,
  Settings,
  ArrowUpRight,
  ArrowDownLeft,
  Eye,
  EyeOff,
  Moon,
  Sparkles,
  CornerDownLeft,
  ShieldCheck,
  Percent,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CommandItem {
  id: string;
  label: string;
  group: 'Aksi Cepat' | 'Navigasi';
  keywords: string;
  icon: React.ElementType;
  run: () => void;
}

const OPEN_EVENT = 'mybudget:open-command-palette';

export function openCommandPalette() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  }
}

export function CommandPalette({ userRole, isImpersonating }: { userRole?: string; isImpersonating?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { showBalance, toggleBalance } = useBalanceVisibility();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const isExcluded =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/admin') ||
    (userRole === 'admin' && !isImpersonating);

  useEffect(() => {
    if (isExcluded) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(prev => !prev);
        setQuery('');
        setActiveIdx(0);
      }
    }
    function onOpenEvent() {
      setOpen(true);
      setQuery('');
      setActiveIdx(0);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOpenEvent);
    };
  }, [isExcluded]);

  function toggleDarkMode() {
    try {
      const root = document.documentElement;
      const nextDark = !root.classList.contains('dark');
      root.classList.toggle('dark', nextDark);
      localStorage.setItem('theme', nextDark ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }

  const items: CommandItem[] = useMemo(() => {
    const go = (href: string) => () => {
      setOpen(false);
      router.push(href);
    };

    return [
      {
        id: 'new-expense',
        label: 'Catat Pengeluaran Baru',
        group: 'Aksi Cepat',
        keywords: 'keluar belanja tambah transaksi expense',
        icon: ArrowUpRight,
        run: go('/transactions?action=new&type=expense'),
      },
      {
        id: 'new-income',
        label: 'Catat Pemasukan Baru',
        group: 'Aksi Cepat',
        keywords: 'masuk gaji bonus income tambah',
        icon: ArrowDownLeft,
        run: go('/transactions?action=new&type=income'),
      },
      {
        id: 'new-transfer',
        label: 'Transfer / Pindah Saldo Dompet',
        group: 'Aksi Cepat',
        keywords: 'pindah transfer tarik tunai atm dompet',
        icon: ArrowLeftRight,
        run: go('/transactions?action=new&type=transfer'),
      },
      {
        id: 'toggle-privacy',
        label: showBalance ? 'Sembunyikan Semua Saldo (Privasi)' : 'Tampilkan Semua Saldo',
        group: 'Aksi Cepat',
        keywords: 'privasi mata sembunyi hide show balance saldo',
        icon: showBalance ? EyeOff : Eye,
        run: () => {
          toggleBalance();
          setOpen(false);
        },
      },
      {
        id: 'toggle-theme',
        label: 'Ganti Mode Terang / Gelap',
        group: 'Aksi Cepat',
        keywords: 'tema dark light mode gelap terang',
        icon: Moon,
        run: () => {
          toggleDarkMode();
          setOpen(false);
        },
      },
      {
        id: 'replay-tour',
        label: 'Putar Ulang Panduan Fitur Baru',
        group: 'Aksi Cepat',
        keywords: 'tutorial panduan bantuan tour',
        icon: Sparkles,
        run: () => {
          setOpen(false);
          openFeatureReleaseTour();
        },
      },
      {
        id: 'nav-home',
        label: 'Beranda',
        group: 'Navigasi',
        keywords: 'home dashboard saldo utama',
        icon: Home,
        run: go('/'),
      },
      {
        id: 'nav-tx',
        label: 'Buku Transaksi',
        group: 'Navigasi',
        keywords: 'transaksi riwayat mutasi ledger',
        icon: ArrowLeftRight,
        run: go('/transactions'),
      },
      {
        id: 'nav-budget',
        label: 'Anggaran Bulanan',
        group: 'Navigasi',
        keywords: 'budget anggaran pos rollover',
        icon: PieChart,
        run: go('/budget'),
      },
      {
        id: 'nav-savings',
        label: 'Tabungan & Target',
        group: 'Navigasi',
        keywords: 'tabungan krom target bunga simpanan',
        icon: PiggyBank,
        run: go('/savings'),
      },
      {
        id: 'nav-interest',
        label: 'Bunga & Biaya Bank',
        group: 'Navigasi',
        keywords: 'bunga yield pajak admin proyeksi compounding bank krom seabank',
        icon: Percent,
        run: go('/interest'),
      },
      {
        id: 'nav-debts',
        label: 'Utang & Cicilan',
        group: 'Navigasi',
        keywords: 'utang cicilan angsuran debt',
        icon: CreditCard,
        run: go('/debts'),
      },
      {
        id: 'nav-receivables',
        label: 'Piutang & Talangan (Split Bill)',
        group: 'Navigasi',
        keywords: 'piutang talangan split bill teman',
        icon: HandCoins,
        run: go('/debts?tab=receivables'),
      },
      {
        id: 'nav-custody',
        label: 'Uang Titipan di Rekening',
        group: 'Navigasi',
        keywords: 'titipan titip uang rekening orang lain acara',
        icon: ShieldCheck,
        run: go('/debts?tab=custody'),
      },
      {
        id: 'nav-reports',
        label: 'Laporan & Riwayat Siklus',
        group: 'Navigasi',
        keywords: 'laporan report csv excel ringkasan',
        icon: BarChart3,
        run: go('/reports'),
      },
      {
        id: 'nav-settings',
        label: 'Pengaturan Akun',
        group: 'Navigasi',
        keywords: 'pengaturan settings gaji siklus kategori',
        icon: Settings,
        run: go('/settings'),
      },
    ];
  }, [router, showBalance, toggleBalance]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      item => item.label.toLowerCase().includes(q) || item.keywords.includes(q)
    );
  }, [items, query]);

  if (isExcluded) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Pintasan Cepat My Budget</DialogTitle>
        </DialogHeader>

        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-100 dark:border-zinc-800">
          <Search className="w-4 h-4 text-zinc-400 flex-shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx(i => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx(i => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].run();
              }
            }}
            placeholder="Cari halaman atau aksi cepat..."
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none pr-6"
          />
        </div>

        {/* Results */}
        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Tidak ditemukan perintah untuk &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isActive = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={item.run}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-xs transition-colors',
                    isActive
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 font-bold'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-medium'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 flex-shrink-0 opacity-85" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span
                      className={cn(
                        'text-[10px] px-1.5 py-0.5 rounded-md',
                        isActive
                          ? 'bg-white/15 dark:bg-zinc-900/15'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400'
                      )}
                    >
                      {item.group}
                    </span>
                    {isActive && <CornerDownLeft className="w-3 h-3 opacity-70" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-zinc-50 dark:bg-zinc-950/60 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-[10.5px] text-zinc-400">
          <span>↑↓ pilih · Enter buka · Esc tutup</span>
          <span className="font-mono font-semibold">Ctrl+K / ⌘K</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
