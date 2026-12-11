export default function DashboardLoading() {
  return (
    <div className="space-y-3 sm:space-y-4 w-full max-w-full min-w-0 overflow-x-clip font-sans animate-pulse">
      {/* Compact Header Skeleton */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="h-5 sm:h-6 w-36 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
          <div className="hidden sm:block h-5 w-32 bg-zinc-100 dark:bg-zinc-800/80 rounded-full" />
        </div>
        <div className="h-8 w-24 bg-zinc-200/80 dark:bg-zinc-800 rounded-xl" />
      </header>

      {/* Compact Cycle Selector Skeleton */}
      <div className="flex items-center justify-between gap-2 p-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
        <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
        <div className="h-4 w-40 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
        <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
      </div>

      {/* 3-Tab Switcher Skeleton */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
        <div className="h-9 rounded-xl bg-zinc-900/20 dark:bg-zinc-700" />
        <div className="h-9 rounded-xl bg-transparent" />
        <div className="h-9 rounded-xl bg-transparent" />
      </div>

      {/* Signature Obsidian Hero Card + 4 Quick Actions + 2x2 Cashflow Strip */}
      <div className="rounded-3xl overflow-hidden border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        {/* Obsidian Top */}
        <div className="bg-zinc-900 dark:bg-zinc-950 px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-28 bg-zinc-700/80 rounded-md" />
            <div className="flex gap-1.5">
              <div className="h-5 w-14 bg-zinc-800 rounded-full" />
              <div className="h-5 w-14 bg-emerald-900/60 rounded-full" />
            </div>
          </div>
          <div className="h-9 sm:h-11 w-52 bg-zinc-700/80 rounded-xl" />
          <div className="h-6 w-48 bg-zinc-800/90 rounded-xl" />
        </div>

        {/* Lower Dock */}
        <div className="p-3.5 sm:p-5 space-y-3.5">
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 py-2">
                <div className="w-11 h-11 rounded-2xl bg-zinc-100 dark:bg-zinc-800" />
                <div className="h-2.5 w-10 bg-zinc-200 dark:bg-zinc-800 rounded" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl px-3 py-2.5 space-y-2 border border-zinc-100 dark:border-zinc-800"
              >
                <div className="h-3 w-16 bg-zinc-200 dark:bg-zinc-700 rounded" />
                <div className="h-4 w-24 bg-zinc-200 dark:bg-zinc-700 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2-Column Wallet Grid Skeleton */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="h-5 w-36 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
          <div className="flex gap-1.5">
            <div className="h-7 w-14 bg-zinc-100 dark:bg-zinc-800 rounded-xl" />
            <div className="h-7 w-16 bg-zinc-100 dark:bg-zinc-800 rounded-xl" />
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                <div className="h-4 w-10 bg-zinc-100 dark:bg-zinc-800 rounded-md" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3 w-24 bg-zinc-200 dark:bg-zinc-800 rounded" />
                <div className="h-4 w-28 bg-zinc-200 dark:bg-zinc-700 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Transactions Skeleton */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="h-5 w-36 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
          <div className="h-4 w-20 bg-zinc-100 dark:bg-zinc-800 rounded-full" />
        </div>
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between px-4 py-3.5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-32 bg-zinc-200 dark:bg-zinc-800 rounded" />
                  <div className="h-2.5 w-20 bg-zinc-100 dark:bg-zinc-800 rounded" />
                </div>
              </div>
              <div className="h-4 w-20 bg-zinc-200 dark:bg-zinc-800 rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
