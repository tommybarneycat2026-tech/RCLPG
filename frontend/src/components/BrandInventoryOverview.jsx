import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { subscribeRealtime } from '../utils/realtime';
import Collapsible, { COLLAPSE_ICON_CLASS } from './Collapsible';
import { CardGridSkeleton } from './ui/skeletons';

const FALLBACK_BRANDS = ['Regasco', 'Seagas', 'Pryce'];

// Shared "Inventory Brand Overview" widget.
// Used on both the Inventory Catalog page and the Dashboard so there is a
// single implementation to maintain. Pass a `refreshKey` that changes
// whenever inventory-affecting actions occur (sales, product edits) to
// trigger an automatic refetch.
export default function BrandInventoryOverview({ refreshKey = 0, defaultExpanded = true }) {
  const { showToast } = useToast();
  const [brands, setBrands] = useState([]);
  const [overview, setOverview] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [brandsRes, overviewRes] = await Promise.all([
        api.getBrands(),
        api.getBrandOverview(),
      ]);
      setBrands(Array.isArray(brandsRes.data) ? brandsRes.data : []);
      setOverview(overviewRes.data);
    } catch (err) {
      showToast('Load Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  useEffect(() => {
    const unsubscribe = subscribeRealtime('inventory:changed', () => {
      loadData();
    });

    return unsubscribe;
  }, [loadData]);

  return (
    <section className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4" aria-label="Inventory Brand Overview">
      <div className="border-b border-slate-100 pb-2 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Inventory Brand Overview</h2>
          <p className="text-xs text-slate-400">Live summary by brand — updates on every inventory change</p>
        </div>
        <button
          type="button"
          onClick={() => setIsExpanded((value) => !value)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          aria-expanded={isExpanded}
          aria-label={isExpanded ? 'Collapse inventory brand overview' : 'Expand inventory brand overview'}
        >
          <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
          <span className={`${COLLAPSE_ICON_CLASS} ${isExpanded ? 'rotate-180' : ''}`}>↓</span>
        </button>
      </div>
      <Collapsible open={isExpanded}>
        {loading && !overview.length ? (
          <CardGridSkeleton count={3} lines={3} className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1" label="Loading brand overview" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {brands.map((brand) => {
              const found = overview.find((b) => b.brand === brand) || {};
              const totalFilled = Number(found.total_filled || 0);
              const totalEmpty = Number(found.total_empty || 0);
              const data = {
                total_filled: totalFilled,
                total_empty: totalEmpty,
                // The API returns only filled/empty totals; combine them here.
                total_combined: totalFilled + totalEmpty,
              };
              return (
                <article key={brand} className="rounded-xl border border-slate-200 p-4 bg-gradient-to-br from-white to-slate-50 shadow-sm">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-700 text-xs font-black" aria-hidden="true">
                      {brand.slice(0, 2).toUpperCase()}
                    </span>
                    <h3 className="text-sm font-black text-slate-900">{brand}</h3>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500 font-semibold">Total Filled Tanks</dt>
                      <dd className="font-bold text-indigo-600">{data.total_filled}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500 font-semibold">Total Empty Cylinders</dt>
                      <dd className="font-bold text-slate-600">{data.total_empty}</dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-2">
                      <dt className="text-slate-700 font-bold">Total Combined</dt>
                      <dd className="font-black text-slate-900">{data.total_combined}</dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        )}
      </Collapsible>
    </section>
  );
}
