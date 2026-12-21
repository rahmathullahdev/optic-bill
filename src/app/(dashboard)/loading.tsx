import { Skeleton } from "@/components/ui/skeleton";

/**
 * Shown by Next.js inside the shell (sidebar and header stay put) while a page's code arrives, mostly on the
 * first open of a record page (/customers/[id] and the like). It is shaped like a page - title, a row of
 * cards, a table - so the screen does not jump when the real page replaces it.
 */
export default function DashboardLoading() {
  return (
    <div className="space-y-5 sm:space-y-6 w-full pb-10" role="status" aria-label="Loading">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-border/70">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="rounded-lg border p-4 space-y-3">
        <Skeleton className="h-9 w-full max-w-sm" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
