import { useMemo, useState } from "react";
import Collapsible, { COLLAPSE_ICON_CLASS } from "./Collapsible";
import { CardGridSkeleton } from "./ui/skeletons";

// Shared "Utilities Inventory Overview" widget.
// Used on both the Inventory Catalog (Utilities section) and the Dashboard so
// there is a single implementation to maintain. Pass the loaded utility rows;
// `branchFilter` optionally narrows the summary to one branch.
export default function UtilityInventoryOverview({ utilities = [], branchFilter = "", loading = false, defaultExpanded = true }) {
  const [overviewExpanded, setOverviewExpanded] = useState(defaultExpanded);

  const overview = useMemo(() => {
    const scoped = utilities.filter((row) => !branchFilter || String(row.branch_id) === String(branchFilter));
    const byName = new Map();
    scoped.forEach((row) => {
      const entry = byName.get(row.name) || { name: row.name, branchStocks: new Map(), totalStock: 0 };
      const stock = Number(row.stock_quantity || 0);
      const branchKey = String(row.branch_id ?? row.branch_name ?? "");
      const branchEntry = entry.branchStocks.get(branchKey) || { branchName: row.branch_name || "Unknown Branch", stock: 0 };
      branchEntry.stock += stock;
      entry.branchStocks.set(branchKey, branchEntry);
      entry.totalStock += stock;
      byName.set(row.name, entry);
    });
    return Array.from(byName.values())
      .map((entry) => ({
        name: entry.name,
        totalStock: entry.totalStock,
        branches: Array.from(entry.branchStocks.values())
          .sort((a, b) => a.branchName.localeCompare(b.branchName, "en", { numeric: true })),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  }, [utilities, branchFilter]);

  return (
    <section className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4" aria-label="Utilities Inventory Overview">
      <div className="border-b border-slate-100 pb-2 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Utilities Inventory Overview</h2>
          <p className="text-xs text-slate-400">Live summary by utility — updates on every inventory change</p>
        </div>
        <button
          type="button"
          onClick={() => setOverviewExpanded((value) => !value)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          aria-expanded={overviewExpanded}
          aria-label={overviewExpanded ? "Collapse utilities overview" : "Expand utilities overview"}
        >
          <span>{overviewExpanded ? "Collapse" : "Expand"}</span>
          <span className={`${COLLAPSE_ICON_CLASS} ${overviewExpanded ? "rotate-180" : ""}`}>↓</span>
        </button>
      </div>
      <Collapsible open={overviewExpanded}>
        {loading && !utilities.length ? (
          <CardGridSkeleton count={3} lines={3} className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1" label="Loading utilities overview" />
        ) : overview.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {overview.map((item) => (
              <article key={item.name} className="rounded-xl border border-slate-200 p-4 bg-gradient-to-br from-white to-slate-50 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-700 text-xs font-black" aria-hidden="true">
                    {item.name.slice(0, 2).toUpperCase()}
                  </span>
                  <h3 className="text-sm font-black text-slate-900">{item.name}</h3>
                </div>
                <dl className="space-y-2 text-xs">
                  {item.branches.map((branch) => (
                    <div key={branch.branchName} className="flex justify-between">
                      <dt className="text-slate-500 font-semibold">{branch.branchName}</dt>
                      <dd className="font-bold text-indigo-600">{branch.stock}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-slate-100 pt-2">
                    <dt className="text-slate-700 font-bold">Total Stock</dt>
                    <dd className="font-black text-slate-900">{item.totalStock}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic py-2">No utilities recorded yet.</p>
        )}
      </Collapsible>
    </section>
  );
}
