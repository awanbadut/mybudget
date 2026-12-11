export default function DebtsLoading() {
  return (
    <div className="space-y-5 w-full max-w-full min-w-0 font-sans animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="h-6 sm:h-7 w-40 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
          <div className="h-3.5 w-64 bg-zinc-100 dark:bg-zinc-800/80 rounded" />
        </div>
        <div className="h-10 w-36 bg-zinc-200 dark:bg-zinc-800 rounded-xl" />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-2.5"
          >
            <div className="h-3 w-24 bg-zinc-200 dark:bg-zinc-800 rounded" />
            <div className="h-6 w-32 bg-zinc-200 dark:bg-zinc-700 rounded-lg" />
          </div>
        ))}
      </div>

      {/* Debt Cards */}
      <div className="space-y-3">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                <div className="space-y-1.5">
                  <div className="h-4 w-36 bg-zinc-200 dark:bg-zinc-800 rounded" />
                  <div className="h-3 w-24 bg-zinc-100 dark:bg-zinc-800 rounded" />
                </div>
              </div>
              <div className="h-6 w-20 bg-zinc-100 dark:bg-zinc-800 rounded-full" />
            </div>
            <div className="h-2 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full" />
            <div className="space-y-2">
              {[1, 2, 3].map((j) => (
                <div key={j} className="h-12 w-full bg-zinc-50 dark:bg-zinc-800/50 rounded-xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
