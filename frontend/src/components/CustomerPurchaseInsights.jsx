import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import { useToast } from "../context/ToastContext";
import { formatDateLocale } from "../utils/dates";
import { subscribeRealtime } from "../utils/realtime";
import useIsMobile from "../hooks/useIsMobile";

export default function CustomerPurchaseInsights({
  showBranchColumn = false,
  branchFilter = "all",
}) {
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const [alertPage, setAlertPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAlerts, setShowAlerts] = useState(true);
  const [insightsSearchInput, setInsightsSearchInput] = useState("");
  const [insightsLocationFilter, setInsightsLocationFilter] = useState({ provinceCode: "", municipalityCode: "", barangayCode: "" });
  const [insightsProvinces, setInsightsProvinces] = useState([]);
  const [insightsMunicipalities, setInsightsMunicipalities] = useState([]);
  const [insightsBarangays, setInsightsBarangays] = useState([]);
  const [insightsCustomerTypes, setInsightsCustomerTypes] = useState([]);
  const [insightsCustomerTypeFilter, setInsightsCustomerTypeFilter] = useState("");
  const [insightsPurchaseFilter, setInsightsPurchaseFilter] = useState("all");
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
        ...(branchFilter && branchFilter !== "all" ? { branchId: branchFilter } : {}),
        ...(insightsSearchInput.trim() ? { search: insightsSearchInput.trim() } : {}),
        ...(insightsLocationFilter.provinceCode ? { provinceCode: insightsLocationFilter.provinceCode } : {}),
        ...(insightsLocationFilter.municipalityCode ? { municipalityCode: insightsLocationFilter.municipalityCode } : {}),
        ...(insightsLocationFilter.barangayCode ? { barangayCode: insightsLocationFilter.barangayCode } : {}),
        ...(insightsCustomerTypeFilter ? { customerTypeId: insightsCustomerTypeFilter } : {}),
        purchaseFilter: insightsPurchaseFilter,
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
  }, [alertPage, branchFilter, insightsSearchInput, insightsLocationFilter, insightsCustomerTypeFilter, insightsPurchaseFilter, showToast]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  useEffect(() => {
    const unsubscribeSales = subscribeRealtime("sales:changed", () => {
      loadInsights();
    });

    return () => unsubscribeSales();
  }, [loadInsights]);

  useEffect(() => {
    setAlertPage(1);
  }, [branchFilter, insightsSearchInput, insightsLocationFilter, insightsCustomerTypeFilter, insightsPurchaseFilter]);

  useEffect(() => {
    let active = true;
    api.getProvinces()
      .then((data) => { if (active) setInsightsProvinces(data || []); })
      .catch(() => { if (active) setInsightsProvinces([]); });
    api.getCustomerTypes()
      .then((res) => { if (active) setInsightsCustomerTypes(res.data || []); })
      .catch(() => { if (active) setInsightsCustomerTypes([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!insightsLocationFilter.provinceCode) {
      setInsightsMunicipalities([]);
      setInsightsBarangays([]);
      return undefined;
    }
    api.getMunicipalities(insightsLocationFilter.provinceCode)
      .then((data) => { if (active) setInsightsMunicipalities(data || []); })
      .catch(() => { if (active) setInsightsMunicipalities([]); });
    setInsightsBarangays([]);
    return () => { active = false; };
  }, [insightsLocationFilter.provinceCode]);

  useEffect(() => {
    let active = true;
    if (!insightsLocationFilter.municipalityCode) {
      setInsightsBarangays([]);
      return undefined;
    }
    api.getBarangays(insightsLocationFilter.municipalityCode)
      .then((data) => { if (active) setInsightsBarangays(data || []); })
      .catch(() => { if (active) setInsightsBarangays([]); });
    return () => { active = false; };
  }, [insightsLocationFilter.municipalityCode]);

  const pagination = insights.pagination;
  const columnCount = showBranchColumn ? 6 : 5;
  const breakdownUnavailable = loading || Boolean(error);
  const hasAnyInsightsFilter = Boolean(
    insightsSearchInput.trim()
    || insightsLocationFilter.provinceCode
    || insightsLocationFilter.municipalityCode
    || insightsLocationFilter.barangayCode
    || insightsCustomerTypeFilter
    || (insightsPurchaseFilter && insightsPurchaseFilter !== "all")
  );
  const formatBreakdownNumber = (value) => (
    breakdownUnavailable ? "-" : Number(value || 0).toLocaleString()
  );

  return (
    <div className="space-y-6 mb-5">
      <section className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm">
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

      <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5">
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
            <div className="mt-4 space-y-3 ">
              {!isMobile && (
                <div className="flex gap-3 sm:flex-row sm:items-end sm:justify-end">
                  <label className="w-full text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:w-72">
                    <span className="mb-1 block">Search Customer</span>
                    <input
                      type="text"
                      placeholder="Search by name, location, or phone"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                      value={insightsSearchInput}
                      onChange={(e) => setInsightsSearchInput(e.target.value)}
                    />
                  </label>
                  {hasAnyInsightsFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setAlertPage(1);
                        setInsightsSearchInput("");
                        setInsightsLocationFilter({ provinceCode: "", municipalityCode: "", barangayCode: "" });
                        setInsightsCustomerTypeFilter("");
                        setInsightsPurchaseFilter("all");
                      }}
                      className="self-start whitespace-nowrap text-xs font-bold text-red-600 hover:underline sm:self-end"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Province</span>
                  <select
                    value={insightsLocationFilter.provinceCode}
                    onChange={(e) => {
                      const value = e.target.value;
                      setInsightsLocationFilter((prev) => ({ ...prev, provinceCode: value, municipalityCode: "", barangayCode: "" }));
                    }}
                    className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  >
                    <option value="">Select Province</option>
                    {insightsProvinces.map((province) => (
                      <option key={province.code} value={province.code}>
                        {province.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">City / Municipality</span>
                  <select
                    value={insightsLocationFilter.municipalityCode}
                    onChange={(e) => {
                      const value = e.target.value;
                      setInsightsLocationFilter((prev) => ({ ...prev, municipalityCode: value, barangayCode: "" }));
                    }}
                    disabled={!insightsMunicipalities.length}
                    className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="">Select City / Municipality</option>
                    {insightsMunicipalities.map((municipality) => (
                      <option key={municipality.code} value={municipality.code}>
                        {municipality.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Barangay</span>
                  <select
                    value={insightsLocationFilter.barangayCode}
                    onChange={(e) => setInsightsLocationFilter((prev) => ({ ...prev, barangayCode: e.target.value }))}
                    disabled={!insightsBarangays.length}
                    className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="">Select Barangay</option>
                    {insightsBarangays.map((barangay) => (
                      <option key={barangay.code} value={barangay.code}>
                        {barangay.name}{barangay.sub_municipality ? ` (${barangay.sub_municipality})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Type</span>
                  <select
                    value={insightsCustomerTypeFilter}
                    onChange={(e) => setInsightsCustomerTypeFilter(e.target.value)}
                    className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  >
                    <option value="">All Types</option>
                    {insightsCustomerTypes.map((type) => (
                      <option key={type.customer_type_id} value={type.customer_type_id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Last LPG Purchase</span>
                  <select
                    value={insightsPurchaseFilter}
                    onChange={(e) => setInsightsPurchaseFilter(e.target.value)}
                    className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  >
                    <option value="all">All</option>
                    <option value="19_below">19 days below</option>
                    <option value="20_24">20-24 days</option>
                    <option value="25_28">25-28 days</option>
                    <option value="29_30">29-30 days</option>
                    <option value="25_30">25-30 days</option>
                  </select>
                </label>
              </div>
              {isMobile && (
                <div className="flex flex-col items-end gap-2">
                  <label className="w-full text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block">Search Customer</span>
                    <input
                      type="text"
                      placeholder="Search by name, location, or phone"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                      value={insightsSearchInput}
                      onChange={(e) => setInsightsSearchInput(e.target.value)}
                    />
                  </label>
                  {hasAnyInsightsFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setAlertPage(1);
                        setInsightsSearchInput("");
                        setInsightsLocationFilter({ provinceCode: "", municipalityCode: "", barangayCode: "" });
                        setInsightsCustomerTypeFilter("");
                        setInsightsPurchaseFilter("all");
                      }}
                      className="self-end whitespace-nowrap text-xs font-bold text-red-600 hover:underline"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}
              {isMobile && (
                <hr className="col-span-full border-slate-200" />
              )}
            </div>
          )}

          {showAlerts && !loading && !error && (
            isMobile ? (
              <div className="mt-4 space-y-2">
                {insights.alerts.map((customer) => (
                  <div key={customer.customer_id} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-bold text-slate-800">{customer.name || "-"}</p>
                      <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-700">
                        {(customer.days_since_last_purchase ?? customer.days_since ?? 0)} days ago
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">Location: {customer.location || "-"}</p>
                    {showBranchColumn && <p className="mt-1 text-[11px] text-slate-500">Branch: {customer.branch_name || "-"}</p>}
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
                <table className={`w-full text-left text-xs whitespace-nowrap ${showBranchColumn ? "min-w-[760px]" : "min-w-[640px]"}`}>
                  <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="p-3">Name</th>
                      <th className="p-3">Location</th>
                      {showBranchColumn && <th className="p-3 text-right">Branch</th>}
                      <th className="p-3 text-right">Last Purchase</th>
                      <th className="p-3 text-right">Days Since</th>
                    </tr>
                  </thead>
                  <tbody className="font-medium text-slate-600">
                    {insights.alerts.map((customer) => (
                      <tr key={customer.customer_id} className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors">
                        <td className="p-3 font-bold text-slate-800">{customer.name || "-"}</td>
                        <td className="p-3">{customer.location || "-"}</td>
                        {showBranchColumn && <td className="p-3 text-right">{customer.branch_name || "-"}</td>}
                        <td className="p-3 text-right">
                          {customer.latest_lpg_purchase_date ? formatDateLocale(customer.latest_lpg_purchase_date) : "-"}
                        </td>
                        <td className="p-3 text-right">
                          <span className="inline-block rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-700">
                            {(customer.days_since_last_purchase ?? customer.days_since ?? 0)} days ago
                          </span>
                        </td>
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
