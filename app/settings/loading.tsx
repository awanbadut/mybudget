export default function SettingsLoading() {
  return (
    <div className="space-y-5 w-full max-w-full min-w-0 font-sans animate-pulse">
      <div className="space-y-1.5">
        <div className="h-6 sm:h-7 w-44 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
        <div className="h-3.5 w-64 bg-zinc-100 dark:bg-zinc-800/80 rounded" />
      </div>

      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-zinc-100 dark:border-zinc-800">
            <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-4 w-36 bg-zinc-200 dark:bg-zinc-800 rounded" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-11 bg-zinc-100 dark:bg-zinc-800 rounded-xl" />
            <div className="h-11 bg-zinc-100 dark:bg-zinc-800 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}
