'use client';

import { Logo } from '@/components/Logo';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';
import { Eye, EyeOff } from 'lucide-react';

export function MobileTopHeader() {
  const pathname = usePathname();
  const { showBalance, toggleBalance } = useBalanceVisibility();

  if (
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/admin')
  ) {
    return null;
  }

  return (
    <header className="md:hidden relative bg-white/90 dark:bg-[#0F0F0F]/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800 px-4 h-14 flex items-center justify-between transition-colors">
      <Link href="/" className="flex items-center gap-2.5 active:opacity-70 transition-opacity">
        <Logo className="w-8 h-8" />
        <span className="font-bold text-[15px] text-zinc-900 dark:text-white tracking-tight">
          My Budget
        </span>
      </Link>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleBalance}
          aria-label={showBalance ? 'Sembunyikan semua saldo' : 'Tampilkan semua saldo'}
          title={showBalance ? 'Sembunyikan saldo' : 'Tampilkan saldo'}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-all touch-manipulation"
        >
          {showBalance ? (
            <Eye className="w-4 h-4" strokeWidth={2} />
          ) : (
            <EyeOff className="w-4 h-4" strokeWidth={2} />
          )}
        </button>
        <ThemeToggle />
      </div>
    </header>
  );
}
