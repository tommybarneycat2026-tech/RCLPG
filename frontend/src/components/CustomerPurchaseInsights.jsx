import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import { useToast } from "../context/ToastContext";
import { formatDateLocale } from "../utils/dates";
import { subscribeRealtime } from "../utils/realtime";
import useIsMobile from "../hooks/useIsMobile";

export default function CustomerPurchaseInsights({ showBranchColumn = false, branchFilter = "all" }) {
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const [alertPage, setAlertPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAlerts, setShowAlerts] = useState(true);
  const [insights, setInsights] = useState({
    top_customers: [],
    close_count: 0,
    close_breakdown: { days_29_30: 0, days_25_28: 0 },
    early_warning_count: 0,
    overdue_count: 0,
    overdue_breakdown: { days_31_60: 0, days_61_90: 0, days_90_plus: 0 },
    alerts: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  });

  const loadInsights = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const result = await api.getCustomerPurchaseInsights({
        page: String(alertPage),
        limit: "10",
      });
      const data = result.data || {};
      const pagination = data.pagination || { page: alertPage, limit: 10, total: 0, totalPages: 1 };

      setInsights({
        top_customers: data.top_customers || [],
        close_count: data.close_count || 0,
        close_breakdown: data.close_breakdown || { days_29_30: 0, days_25_28: 0 },
        early_warning_count: data.early_warning_count || 0,
        overdue_count: data.overdue_count || 0,
        overdue_breakdown: data.overdue_breakdown || { days_31_60: 0, days_61_90: 0, days_90_plus: 0 },
        alerts: data.alerts || [],
        pagination,
      });

      if (pagination.page > pagination.totalPages) {
        setAlertPage(pagination.totalPages);
      }
    } catch (err) {
      setError("Could not load insights.");
      showToast("Insights Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [alertPage, branchFilter, showToast]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  useEffect(() => {
    const unsubscribeSales = subscribeRealtime("sales:changed", () => {
      loadInsights();
    });

    return () => unsubscribeSales();
  }, [loadInsights]);

  const pagination = insights.pagination;
  const columnCount = showBranchColumn ? 7 : 6;
  const breakdownUnavailable = loading || Boolean(error);
  const formatBreakdownNumber = (value) => (
    breakdownUnavailable ? "-" : Number(value || 0).toLocaleString()
  );

  return (
    <div className="space-y-6 mb-5">
      <section className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch" aria-label="Loading purchase insights">
            <div className="h-full rounded-xl border border-slate-200 p-4 animate-pulse">
              <div className="h-3 w-32 rounded bg-slate-200" />
              <div className="mt-4 h-10 w-20 rounded bg-slate-100" />
            </div>
            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Nearing 30 Days</p>
              <p className="mt-3 text-3xl font-black text-amber-600">-</p>
              <div className="mt-3 border-t border-slate-100 pt-3 space-y-2">
                {["29-30 Days", "25-28 Days"].map((label) => <div key={label} className="flex justify-between gap-3"><span className="text-xs text-slate-600">{label}</span><span className="text-sm font-bold text-slate-800">-</span></div>)}
                <div className="mt-3 border-t border-slate-100 pt-3"><p className="mb-2 text-[10px] text-slate-400">Early heads-up (not counted above)</p><div className="flex justify-between gap-3"><span className="text-xs text-slate-500">20-24 Days</span><span className="text-sm font-semibold text-slate-500">-</span></div></div>
              </div>
            </div>
            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Over 30 Days</p>
              <p className="mt-3 text-3xl font-black text-red-600">-</p>
              <div className="mt-3 border-t border-slate-100 pt-3 space-y-2">
                {["31-60 Days", "61-90 Days", "90+ Days"].map((label) => <div key={label} className="flex justify-between gap-3"><span className="text-xs text-slate-600">{label}</span><span className="text-sm font-bold text-slate-800">-</span></div>)}
              </div>
            </div>
          </div>
        ) : error ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <div className="flex h-full flex-col rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-600">
              Could not load insights.
            </div>
            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Nearing 30 Days</p>
              <p className="mt-3 text-3xl font-black text-amber-600">-</p>
              <div className="mt-3 border-t border-slate-100 pt-3 space-y-2">
                {["29-30 Days", "25-28 Days"].map((label) => <div key={label} className="flex justify-between gap-3"><span className="text-xs text-slate-600">{label}</span><span className="text-sm font-bold text-slate-800">-</span></div>)}
                <div className="mt-3 border-t border-slate-100 pt-3"><p className="mb-2 text-[10px] text-slate-400">Early heads-up (not counted above)</p><div className="flex justify-between gap-3"><span className="text-xs text-slate-500">20-24 Days</span><span className="text-sm font-semibold text-slate-500">-</span></div></div>
              </div>
            </div>
            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Over 30 Days</p>
              <p className="mt-3 text-3xl font-black text-red-600">-</p>
              <div className="mt-3 border-t border-slate-100 pt-3 space-y-2">
                {["31-60 Days", "61-90 Days", "90+ Days"].map((label) => <div key={label} className="flex justify-between gap-3"><span className="text-xs text-slate-600">{label}</span><span className="text-sm font-bold text-slate-800">-</span></div>)}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch" aria-busy={loading}>
            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Top 3 Customers (Most LPG Bought)</p>
              {insights.top_customers.length === 0 ? (
                <p className="mt-4 text-sm text-slate-400">No purchases yet.</p>
              ) : (
                <ol className="mt-3 space-y-2">
                  {insights.top_customers.map((customer, index) => (
                    <li key={customer.customer_id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-800">
                          {index + 1}. {customer.name || "-"}
                        </p>
                        {customer.location && (
                          <p className="mt-0.5 text-[11px] text-slate-400">{customer.location}</p>
                        )}
                      </div>
                      <p className="shrink-0 text-sm font-black text-slate-800">
                        {Number(customer.total_lpg_bought || 0)} tanks
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Nearing 30 Days</p>
              <p className="mt-3 text-3xl font-black text-amber-600">
                {breakdownUnavailable ? "-" : Number(insights.close_count || 0).toLocaleString()} customers
              </p>
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="space-y-2">
                  <div className="flex justify-between gap-3">
                    <span className="text-xs text-slate-600">29-30 Days</span>
                    <span className="text-sm font-bold text-slate-800">{formatBreakdownNumber(insights.close_breakdown.days_29_30)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-xs text-slate-600">25-28 Days</span>
                    <span className="text-sm font-bold text-slate-800">{formatBreakdownNumber(insights.close_breakdown.days_25_28)}</span>
                  </div>
                </div>
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="mb-2 text-[10px] text-slate-400">Early heads-up (not counted above)</p>
                  <div className="flex justify-between gap-3">
                    <span className="text-xs text-slate-500">20-24 Days</span>
                    <span className="text-sm font-semibold text-slate-500">{formatBreakdownNumber(insights.early_warning_count)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex h-full flex-col rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-500">Over 30 Days</p>
              <p className="mt-3 text-3xl font-black text-red-600">
                {breakdownUnavailable ? "-" : Number(insights.overdue_count || 0).toLocaleString()} customers
              </p>
              <div className="mt-3 border-t border-slate-100 pt-3">
                <div className="space-y-2">
                  <div className="flex justify-between gap-3">
                    <span className="text-xs text-slate-600">31-60 Days</span>
                    <span className="text-sm font-bold text-slate-800">{formatBreakdownNumber(insights.overdue_breakdown.days_31_60)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-xs text-slate-600">61-90 Days</span>
                    <span className="text-sm font-bold text-slate-800">{formatBreakdownNumber(insights.overdue_breakdown.days_61_90)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-xs text-slate-600">90+ Days</span>
                    <span className="text-sm font-bold text-slate-800">{formatBreakdownNumber(insights.overdue_breakdown.days_90_plus)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between ${showAlerts ? "border-b border-slate-100 pb-2" : ""}`}>
          <div>
            <h2 className="text-base font-bold text-slate-900">Customers Nearing 30 Days Without a Purchase</h2>
            <p className="mt-1 text-xs text-slate-400">
              These customers haven&apos;t bought LPG in 25-30 days. Reach out before they pass 30 days.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAlerts((value) => !value)}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            aria-expanded={showAlerts}
            aria-controls="customer-purchase-alert-content"
            aria-label={showAlerts ? "Collapse customers nearing 30 days" : "Expand customers nearing 30 days"}
          >
            <span>{showAlerts ? "Collapse" : "Expand"}</span>
            <span className={`transition-transform duration-300 ${showAlerts ? "rotate-180" : ""}`}>↓</span>
          </button>
        </div>

        <div id="customer-purchase-alert-content" className={`overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out ${showAlerts ? "max-h-[2400px] opacity-100" : "max-h-0 opacity-0"}`}>
          {showAlerts && (
            loading ? (
              <p className="mt-4 text-sm text-slate-400">Loading...</p>
            ) : error ? null : isMobile ? (
              <div className="mt-4 space-y-2">
                {insights.alerts.map((customer) => (
                  <div key={customer.customer_id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-bold text-slate-800">{customer.name || "-"}</p>
                      <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-700">
                        {customer.days_since_last_purchase} days
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {customer.latest_lpg_purchase_date ? formatDateLocale(customer.latest_lpg_purchase_date) : "-"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">{customer.phone_number || "-"}</p>
                  </div>
                ))}
                {insights.alerts.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
                    No customers are nearing 30 days right now.
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 shadow-sm">
                <table className="w-full min-w-[720px] text-left text-xs whitespace-nowrap">
                  <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="p-3">Name</th>
                      <th className="p-3">Location</th>
                      <th className="p-3 text-right">Phone Number</th>
                      <th className="p-3 text-right">Last LPG Purchase</th>
                      <th className="p-3 text-right">Days Since</th>
                      <th className="p-3 text-right">LPG Bought</th>
                      {showBranchColumn && <th className="p-3 text-right">Branch</th>}
                    </tr>
                  </thead>
                  <tbody className="font-medium text-slate-600">
                    {insights.alerts.map((customer) => (
                      <tr key={customer.customer_id} className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors">
                        <td className="p-3 font-bold text-slate-800">{customer.name || "-"}</td>
                        <td className="p-3">{customer.location || "-"}</td>
                        <td className="p-3 text-right">{customer.phone_number || "-"}</td>
                        <td className="p-3 text-right">
                          {customer.latest_lpg_purchase_date ? formatDateLocale(customer.latest_lpg_purchase_date) : "-"}
                        </td>
                        <td className="p-3 text-right">
                          <span className="inline-block rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-700">
                            {customer.days_since_last_purchase} days
                          </span>
                        </td>
                        <td className="p-3 text-right font-bold">{Number(customer.total_lpg_bought || 0)}</td>
                        {showBranchColumn && <td className="p-3 text-right">{customer.branch_name || "-"}</td>}
                      </tr>
                    ))}
                    {insights.alerts.length === 0 && (
                      <tr>
                        <td colSpan={columnCount} className="text-center py-8 text-slate-400">
                          No customers are nearing 30 days right now.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )
          )}

          {!loading && showAlerts && !error && pagination.totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <button
                type="button"
                onClick={() => setAlertPage((prev) => Math.max(prev - 1, 1))}
                disabled={pagination.page <= 1}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <div>Page {pagination.page} of {pagination.totalPages}</div>
              <button
                type="button"
                onClick={() => setAlertPage((prev) => Math.min(prev + 1, pagination.totalPages))}
                disabled={pagination.page >= pagination.totalPages}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
