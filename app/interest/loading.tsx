export default function InterestLoading() {
  return (
    <div className="space-y-5 w-full max-w-full min-w-0 font-sans animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="h-6 sm:h-7 w-48 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
          <div className="h-3.5 w-72 bg-zinc-100 dark:bg-zinc-800/80 rounded" />
        </div>
      </div>

      {/* Hero Skeleton */}
      <div className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="h-36 bg-zinc-900/90 dark:bg-zinc-950 p-6 space-y-3">
          <div className="h-3.5 w-44 bg-zinc-700 rounded" />
          <div className="h-9 w-52 bg-zinc-700 rounded-xl" />
        </div>
        <div className="p-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-800" />
          ))}
        </div>
      </div>

      {/* 3-Tab Switcher Skeleton */}
      <div className="h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800" />

      {/* Bank Cards Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                <div className="space-y-1.5">
                  <div className="h-4 w-32 bg-zinc-200 dark:bg-zinc-800 rounded" />
                  <div className="h-3 w-24 bg-zinc-100 dark:bg-zinc-800 rounded" />
                </div>
              </div>
              <div className="h-6 w-20 bg-zinc-100 dark:bg-zinc-800 rounded-full" />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((j) => (
                <div key={j} className="h-12 rounded-xl bg-zinc-50 dark:bg-zinc-800/60" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
