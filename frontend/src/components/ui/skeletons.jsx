import useIsMobile from "../../hooks/useIsMobile";
import LoaderSkeleton from "./loaders-skeleton";

// Reusable skeleton layouts built on LoaderSkeleton. They mirror the app's
// rounded-xl bordered cards, tables and mobile cards so loading states keep
// the same shape as the content that replaces them.

const WIDTHS = ["70%", "55%", "85%", "40%", "65%", "50%", "75%"];

function Status({ label, className = "", children }) {
  return (
    <div className={className} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function SkeletonText({ lines = 3, height = 12, className = "" }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <LoaderSkeleton key={i} height={height} width={i === lines - 1 && lines > 1 ? "60%" : "100%"} />
      ))}
    </div>
  );
}

// One summary/metric card: small label, icon chip, big value, caption.
export function StatCardSkeleton({ lines = 1 }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <LoaderSkeleton width="45%" height={11} />
        <LoaderSkeleton width={32} height={32} borderRadius={8} />
      </div>
      <LoaderSkeleton className="mt-3" width="60%" height={26} borderRadius={6} />
      {Array.from({ length: lines }, (_, i) => (
        <LoaderSkeleton key={i} className="mt-2" width={WIDTHS[(i + 2) % WIDTHS.length]} height={10} />
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 3, className = "grid grid-cols-1 sm:grid-cols-3 gap-4", lines = 2, label = "Loading" }) {
  return (
    <Status label={label} className={className}>
      {Array.from({ length: count }, (_, i) => <StatCardSkeleton key={i} lines={lines} />)}
    </Status>
  );
}

// <tr> rows for use inside an existing <tbody>.
export function TableRowsSkeleton({ rows = 5, cols = 5 }) {
  return Array.from({ length: rows }, (_, r) => (
    <tr key={r} aria-hidden="true">
      {Array.from({ length: cols }, (_, c) => (
        <td key={c} className="p-3">
          <LoaderSkeleton height={12} width={WIDTHS[(r + c) % WIDTHS.length]} />
        </td>
      ))}
    </tr>
  ));
}

// Stand-alone table: coloured header bar + body rows.
export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-4 bg-red-500/90 p-3">
        {Array.from({ length: cols }, (_, c) => (
          <LoaderSkeleton key={c} height={11} width={`${Math.floor(100 / cols) - 4}%`} baseColor="rgba(255,255,255,0.35)" />
        ))}
      </div>
      <table className="w-full">
        <tbody className="divide-y divide-slate-100">
          <TableRowsSkeleton rows={rows} cols={cols} />
        </tbody>
      </table>
    </div>
  );
}

// Stacked mobile cards (title + badge, two meta lines).
export function ListSkeleton({ rows = 5, bordered = true }) {
  return (
    <div className={`${bordered ? "overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" : ""} divide-y divide-slate-100`}>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="space-y-2 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <LoaderSkeleton width={WIDTHS[r % WIDTHS.length]} height={14} />
            <LoaderSkeleton width={64} height={18} borderRadius={9999} />
          </div>
          <LoaderSkeleton width="50%" height={10} />
          <LoaderSkeleton width="35%" height={10} />
        </div>
      ))}
    </div>
  );
}

// Table on desktop, card list on mobile.
export function ResponsiveTableSkeleton({ rows = 6, cols = 5, label = "Loading" }) {
  const isMobile = useIsMobile();
  return (
    <Status label={label}>
      {isMobile ? <ListSkeleton rows={Math.min(rows, 5)} /> : <TableSkeleton rows={rows} cols={cols} />}
    </Status>
  );
}

function HeaderSkeleton({ withAction = true }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-2">
        <LoaderSkeleton width={220} height={24} borderRadius={6} />
        <LoaderSkeleton width={300} height={12} className="max-w-full" />
      </div>
      {withAction && <LoaderSkeleton width={150} height={40} borderRadius={12} />}
    </div>
  );
}

function FilterBarSkeleton({ count = 3 }) {
  return (
    <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <LoaderSkeleton width="35%" height={10} />
          <LoaderSkeleton height={40} borderRadius={12} />
        </div>
      ))}
    </div>
  );
}

function SectionSkeleton({ children }) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="space-y-2 border-b border-slate-100 pb-3">
        <LoaderSkeleton width={200} height={16} />
        <LoaderSkeleton width={280} height={10} className="max-w-full" />
      </div>
      {children}
    </div>
  );
}

// Full-page placeholders.
//   variant="table"     list pages (inventory, sales log, credit logs...)
//   variant="dashboard" dashboard overview
//   variant="profile"   profile/settings pages
export function PageSkeleton({ variant = "table", label = "Loading page" }) {
  return (
    <Status label={label} className="space-y-6">
      <HeaderSkeleton withAction={variant !== "profile"} />
      {variant === "dashboard" && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => <StatCardSkeleton key={i} />)}
          </div>
          <SectionSkeleton>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => <StatCardSkeleton key={i} lines={2} />)}
            </div>
          </SectionSkeleton>
          <ResponsiveTableSkeleton rows={5} cols={6} />
        </>
      )}
      {variant === "table" && (
        <>
          <FilterBarSkeleton />
          <ResponsiveTableSkeleton rows={8} cols={6} />
        </>
      )}
      {variant === "profile" && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-4">
              <LoaderSkeleton width={56} height={56} borderRadius={9999} />
              <div className="flex flex-1 flex-col gap-2">
                <LoaderSkeleton width="45%" height={16} />
                <LoaderSkeleton width="30%" height={12} />
              </div>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="space-y-1.5">
                  <LoaderSkeleton width="30%" height={10} />
                  <LoaderSkeleton height={40} borderRadius={12} />
                </div>
              ))}
            </div>
          </div>
          <ResponsiveTableSkeleton rows={4} cols={4} />
        </>
      )}
    </Status>
  );
}

// Whole-app placeholder shown while the session is being checked
// (before the real Layout/header can render).
export function AppShellSkeleton({ label = "Loading" }) {
  return (
    <Status label={label} className="min-h-full">
      <div className="border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex h-24 max-w-7xl items-center justify-between px-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <LoaderSkeleton width={64} height={64} borderRadius={12} />
            <div className="flex flex-col gap-2">
              <LoaderSkeleton width={130} height={18} />
              <LoaderSkeleton width={90} height={10} />
            </div>
          </div>
          <LoaderSkeleton width={40} height={40} borderRadius={12} className="xl:hidden" />
          <div className="hidden gap-2 xl:flex">
            {Array.from({ length: 4 }, (_, i) => <LoaderSkeleton key={i} width={130} height={36} borderRadius={12} />)}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
        <PageSkeleton variant="dashboard" label={label} />
      </div>
    </Status>
  );
}

// Body of a modal while its data loads: optional avatar header + label/value fields.
export function ModalBodySkeleton({ fields = 6, withHeader = false, columns = 2, label = "Loading" }) {
  return (
    <Status label={label} className="space-y-4">
      {withHeader && (
        <div className="flex items-center gap-4">
          <LoaderSkeleton width={48} height={48} borderRadius={9999} />
          <div className="flex flex-1 flex-col gap-2">
            <LoaderSkeleton width="60%" height={14} />
            <LoaderSkeleton width="35%" height={12} />
          </div>
        </div>
      )}
      <div className={`grid grid-cols-1 gap-3 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50 p-3">
            <LoaderSkeleton width="35%" height={10} />
            <LoaderSkeleton width={WIDTHS[i % WIDTHS.length]} height={14} />
          </div>
        ))}
      </div>
    </Status>
  );
}
