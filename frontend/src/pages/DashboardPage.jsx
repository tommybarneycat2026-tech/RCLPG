import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency } from "../api/client";
import { formatDateLocale, formatDateTimeLocale, todayInManila } from "../utils/dates";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { PageSkeleton } from "../components/ui/skeletons";
import LoaderSkeleton from "../components/ui/loaders-skeleton";
import RecordSaleModal from "../components/RecordSaleModal";
import RecordUtilitySaleModal from "../components/RecordUtilitySaleModal";
import RecordExpenseModal from "../components/RecordExpenseModal";
import SalesReportSection from "../components/SalesReportSection";
import BrandInventoryOverview from "../components/BrandInventoryOverview";
import UtilityInventoryOverview from "../components/UtilityInventoryOverview";
import Collapsible, { COLLAPSE_ICON_CLASS } from "../components/Collapsible";
import Modal from "../components/Modal";
import { subscribeRealtime } from "../utils/realtime";
import { getSalesEntrySummary } from "../utils/salesTable";
import useIsMobile from "../hooks/useIsMobile";
import ResponsiveDetailModal from "../components/ResponsiveDetailModal";
import { detailDeleteButtonClass, detailEditButtonClass } from "../components/DetailGrid";
import { ButtonLabel, PaginationButton } from "../components/ui/ButtonSpinner";
import { formatWeightLabel } from "../utils/weightClass";

// Utility stock tiers mirror the Utilities Inventory thresholds.
function utilityHealth(stockQuantity) {
  const stock = Number(stockQuantity || 0);
  if (stock <= 0) return "Out of Stock";
  if (stock < 5) return "Low Stock";
  return "Good Stock";
}

// Collapsible amber reminder shared by the LPG and Utilities low stock lists.
// items: [{ key, title, subtitle, healthIndicator, stockQuantity }]
function LowStockReminder({ title, items, emptyMessage, loading = false }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const outOfStockCount = items.filter((item) => item.healthIndicator === "Out of Stock").length;
  const lowStockCount = items.filter((item) => item.healthIndicator === "Low Stock").length;

  return (
    <div
      className="bg-amber-50 border border-amber-200 rounded-xl p-5 shadow-sm"
      role="alert"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-sm font-bold uppercase tracking-wider text-amber-800">
          {title}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {!isExpanded && (
            <>
              <span className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-white">
                Out of Stock: {outOfStockCount}
              </span>
              <span className="rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-white">
                Low Stock: {lowStockCount}
              </span>
            </>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((value) => !value)}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? `Collapse ${title.toLowerCase()}`
                : `Expand ${title.toLowerCase()}`
            }
          >
            <span>{isExpanded ? "Collapse" : "Expand"}</span>
            <span
              className={`${COLLAPSE_ICON_CLASS} ${isExpanded ? "rotate-180" : ""}`}
            >
              ↓
            </span>
          </button>
        </div>
      </div>
      <Collapsible open={isExpanded}>
        {loading && items.length === 0 ? (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2" role="status" aria-label={`Loading ${title.toLowerCase()}`}>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-2.5 shadow-sm">
                <div className="flex flex-1 flex-col gap-1.5">
                  <LoaderSkeleton width="70%" height={12} baseColor="#fde68a" />
                  <LoaderSkeleton width="45%" height={10} baseColor="#fef3c7" />
                </div>
                <LoaderSkeleton width={56} height={22} borderRadius={4} baseColor="#fde68a" />
              </div>
            ))}
          </div>
        ) : items.length === 0 && emptyMessage ? (
          <p className="mt-3 text-xs font-semibold text-amber-800/70">{emptyMessage}</p>
        ) : (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 text-xs font-semibold text-amber-900">
            {items.map((item) => (
              <div
                key={item.key}
                className="bg-white p-2.5 rounded-lg border border-amber-200 shadow-sm flex items-center justify-between"
              >
                <div>
                  <span className="font-mono font-bold block text-slate-900">
                    {item.title}
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    {item.subtitle}
                  </span>
                </div>
                <span
                  className={`px-2 py-1 rounded text-[10px] font-black tracking-wider ${item.healthIndicator === "Out of Stock" ? "bg-red-600 text-white" : "bg-amber-600 text-white"}`}
                >
                  {item.healthIndicator === "Out of Stock" ? "OUT" : "LOW"} (
                  {item.stockQuantity})
                </span>
              </div>
            ))}
          </div>
        )}
      </Collapsible>
    </div>
  );
}

export default function DashboardPage() {
  const { showToast } = useToast();
  const { isAdministrator } = useAuth();
  const [metrics, setMetrics] = useState(null);
  const [recentSales, setRecentSales] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [utilities, setUtilities] = useState([]);
  const [utilitiesLoading, setUtilitiesLoading] = useState(true);
  const [recentUtilitySales, setRecentUtilitySales] = useState([]);
  const [recentUtilitySalesLoading, setRecentUtilitySalesLoading] = useState(false);
  const [utilitySalesPagination, setUtilitySalesPagination] = useState({ page: 1, totalPages: 1 });
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [utilitySaleModalOpen, setUtilitySaleModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [expenseDeleteTarget, setExpenseDeleteTarget] = useState(null);
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [dailyExpenses, setDailyExpenses] = useState([]);
  const [expenseDateFilter, setExpenseDateFilter] = useState("today");
  const [expenseStartDate, setExpenseStartDate] = useState("");
  const [expenseEndDate, setExpenseEndDate] = useState("");
  const [expenseSingleDate, setExpenseSingleDate] = useState("");
  const [reportRefreshKey, setReportRefreshKey] = useState(0);
  // Filters reported by the Sales Report section; the top summary cards follow them.
  const [cardFilters, setCardFilters] = useState(null);
  const [summaryCards, setSummaryCards] = useState(null);
  const isMobile = useIsMobile();
  const [mobileDetail, setMobileDetail] = useState(null);

  const loadData = useCallback(
    async (page = 1) => {
      try {
        setLoading(true);
        const expenseParams = {
          limit: "100",
          quickFilter: expenseDateFilter,
        };

    if (expenseDateFilter === "custom") {
      if (expenseStartDate) expenseParams.startDate = expenseStartDate;
      if (expenseEndDate) expenseParams.endDate = expenseEndDate;
    } else if (expenseDateFilter === "single") {
      if (expenseSingleDate) expenseParams.startDate = expenseSingleDate;
    }

        const [metricsRes, salesRes, expensesRes] = await Promise.all([
          api.getMetrics(),
          api.getSales({ todayOnly: "true", page: String(page), limit: "10" }),
          api.getExpenses(expenseParams),
        ]);
        setMetrics(metricsRes.data);
        setRecentSales(salesRes.data);
        setPagination(salesRes.pagination);
        setDailyExpenses(expensesRes.data || []);
      } catch (err) {
        showToast("Load Failed", err.message, "error");
      } finally {
        setLoading(false);
      }
    },
    [expenseDateFilter, expenseEndDate, expenseSingleDate, expenseStartDate, showToast],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReportFiltersChange = useCallback((filters) => {
    setCardFilters((current) =>
      JSON.stringify(current) === JSON.stringify(filters) ? current : filters,
    );
  }, []);

  useEffect(() => {
    if (!cardFilters) return undefined;
    let cancelled = false;
    api
      .getSummaryCards(cardFilters)
      .then((res) => {
        if (!cancelled) setSummaryCards(res.data);
      })
      .catch((err) => {
        if (!cancelled) showToast("Load Failed", err.message, "error");
      });
    return () => {
      cancelled = true;
    };
  }, [cardFilters, reportRefreshKey, showToast]);

  const loadUtilities = useCallback(async () => {
    try {
      setUtilitiesLoading(true);
      const res = await api.getUtilities();
      setUtilities(res.data || []);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setUtilitiesLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadUtilities();
  }, [loadUtilities]);

  // Today's utility sales (Manila business date), 10 per page.
  const loadRecentUtilitySales = useCallback(async (page = 1) => {
    try {
      setRecentUtilitySalesLoading(true);
      const res = await api.getUtilitySales({ page: String(page), limit: "10", date: todayInManila() });
      setRecentUtilitySales(res.data || []);
      setUtilitySalesPagination({
        page: res.pagination?.page || page,
        totalPages: res.pagination?.totalPages || 1,
      });
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setRecentUtilitySalesLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRecentUtilitySales();
  }, [loadRecentUtilitySales]);

  useEffect(() => {
    const unsubscribeUtilities = subscribeRealtime("utilities:changed", loadUtilities);
    const unsubscribeUtilitySales = subscribeRealtime("utility_sales:changed", () => {
      loadRecentUtilitySales(utilitySalesPagination.page);
      setReportRefreshKey((k) => k + 1);
    });
    return () => {
      unsubscribeUtilities();
      unsubscribeUtilitySales();
    };
  }, [loadUtilities, loadRecentUtilitySales, utilitySalesPagination.page]);

  useEffect(() => {
    const unsubscribeInventory = subscribeRealtime("inventory:changed", () => {
      loadData(pagination.page);
      setReportRefreshKey((k) => k + 1);
    });
    const unsubscribeSales = subscribeRealtime("sales:changed", () => {
      loadData(pagination.page);
      setReportRefreshKey((k) => k + 1);
    });
    const unsubscribeExpenses = subscribeRealtime("expenses:changed", () => {
      loadData(pagination.page);
      setReportRefreshKey((k) => k + 1);
    });
    const unsubscribeCredits = subscribeRealtime("credits:changed", () => {
      loadData(pagination.page);
      setReportRefreshKey((k) => k + 1);
    });

    return () => {
      unsubscribeInventory();
      unsubscribeSales();
      unsubscribeExpenses();
      unsubscribeCredits();
    };
  }, [loadData, pagination.page]);

  const handleSaleSuccess = () => {
    loadData(pagination.page);
    setReportRefreshKey((k) => k + 1);
  };

  const handleUtilitySaleSuccess = () => {
    loadUtilities();
    loadRecentUtilitySales(utilitySalesPagination.page);
    setReportRefreshKey((k) => k + 1);
  };

  const handleExpenseSuccess = () => {
    loadData(pagination.page);
    setReportRefreshKey((k) => k + 1);
  };

  const openEditExpense = (item) => {
    setEditingExpense(item);
    setExpenseModalOpen(true);
  };

  const closeExpenseModal = () => {
    setExpenseModalOpen(false);
    setEditingExpense(null);
  };

  const openExpenseDetails = (item) => {
    setMobileDetail({
      title: "Expense Details",
      details: [
        { label: "Expense", value: item.expenses || "-" },
        { label: "Amount", value: formatCurrency(item.amount), highlight: true },
        { label: "Date", value: item.date ? formatDateLocale(item.date) : "-" },
      ],
      layout: "grid",
      highlightLabel: "Amount",
      footer: isAdministrator ? (
        <>
          <button
            type="button"
            onClick={() => {
              setMobileDetail(null);
              setExpenseDeleteTarget(item);
            }}
            className={detailDeleteButtonClass}
          >
            Delete
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileDetail(null);
              openEditExpense(item);
            }}
            className={detailEditButtonClass}
          >
            Edit
          </button>
        </>
      ) : null,
    });
  };

  const openSaleDetails = (sale) => {
    const entrySummary = getSalesEntrySummary(sale);
    const isPayment = sale.entry_type === "payment";
    setMobileDetail({
      title: "Sale Details",
      // Same fields and order as the Sales Log sale details modal.
      details: [
        { label: "Customer", value: sale.customer_name || "-" },
        { label: "Customer Type", value: sale.customer_type_name || "-" },
        { label: "Date", value: formatDateLocale(sale.log_date || sale.date_created || sale.date_paid) || "-" },
        { label: "Branch", value: <span className="font-bold text-green-600">{sale.branch_name || "-"}</span> },
        { label: "Product", value: `${sale.brand} - ${formatWeightLabel(sale.weight_class)} - ${sale.product_status}` },
        { label: "Type", value: entrySummary.typeLabel },
        { label: "Traded", value: sale.lpg_tank_variant || "-" },
        { label: "Quantity", value: isPayment ? "—" : sale.sale_quantity },
        { label: "Unit Price", value: isPayment ? "—" : formatCurrency(sale.unit_price) },
        { label: "Total Billing", value: isPayment ? formatCurrency(sale.balance_paid || 0) : formatCurrency(sale.total_amount) },
        { label: "Balance Paid", value: entrySummary.balancePaidLabel },
      ],
      layout: "grid",
      highlightLabel: "Total Billing",
      footerClassName: "mt-4 flex justify-end gap-2",
      footer: (
        <button
          type="button"
          onClick={() => setMobileDetail(null)}
          className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
        >
          Close
        </button>
      ),
    });
  };

  const openUtilitySaleDetails = (row) => {
    setMobileDetail({
      title: "Utility Sale Details",
      details: [
        { label: "Customer", value: row.customer_name || "Walk-in" },
        { label: "Utility", value: row.utility_name || "-" },
        { label: "Type", value: row.customer_type_name || "-" },
        { label: "Quantity", value: row.sale_quantity ?? "-" },
        { label: "Unit Price", value: formatCurrency(row.unit_price) },
        { label: "Total", value: formatCurrency(row.total_amount), highlight: true },
        { label: "Branch", value: row.branch_name || "-" },
        { label: "Date", value: row.date_created ? formatDateTimeLocale(row.date_created) : "-" },
      ],
      layout: "grid",
      highlightLabel: "Total",
      footerClassName: "mt-4 flex justify-end gap-2",
      footer: (
        <button
          type="button"
          onClick={() => setMobileDetail(null)}
          className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
        >
          Close
        </button>
      ),
    });
  };

  const confirmDeleteExpense = async () => {
    if (!expenseDeleteTarget) return;
    try {
      setDeletingExpense(true);
      await api.deleteExpense(expenseDeleteTarget.expenses_id);
      showToast("Expense Deleted", "The expense has been removed.");
      setExpenseDeleteTarget(null);
      loadData(pagination.page);
      setReportRefreshKey((k) => k + 1);
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setDeletingExpense(false);
    }
  };

  if (loading && !metrics) return <PageSkeleton variant="dashboard" label="Loading dashboard" />;

  const lowStockItems = (metrics?.lowStockProducts || []).map((item) => ({
    key: item.product_id,
    title: item.brand,
    subtitle: `${formatWeightLabel(item.weight_class)} - ${item.status === "Filled Tank" ? "Filled" : "Empty"}`,
    healthIndicator: item.health_indicator,
    stockQuantity: item.stock_quantity,
  }));

  const utilityLowStockItems = utilities
    .filter((row) => utilityHealth(row.stock_quantity) !== "Good Stock")
    .sort((a, b) =>
      Number(a.stock_quantity || 0) - Number(b.stock_quantity || 0)
      || String(a.name).localeCompare(String(b.name), "en", { numeric: true }),
    )
    .map((row) => ({
      key: `${row.branch_id}-${row.utility_id}`,
      title: row.name,
      subtitle: row.branch_name || "Unknown Branch",
      healthIndicator: utilityHealth(row.stock_quantity),
      stockQuantity: Number(row.stock_quantity || 0),
    }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <article className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Total Items Sold
          </p>
          {summaryCards ? (
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {summaryCards.totalItemsSold || 0} Items
            </p>
          ) : (
            <LoaderSkeleton width={110} height={28} className="mt-2" />
          )}
        </article>
        <article className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Total Filled Stock
          </p>
          {summaryCards ? (
            <p className="text-2xl font-bold text-indigo-600 mt-1">
              {summaryCards.totalFilledStock || 0} Tanks
            </p>
          ) : (
            <LoaderSkeleton width={110} height={28} className="mt-2" />
          )}
        </article>
        <article className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Total Empty Stock
          </p>
          {summaryCards ? (
            <p className="text-2xl font-bold text-slate-500 mt-1">
              {summaryCards.totalEmptyStock || 0} Cylinders
            </p>
          ) : (
            <LoaderSkeleton width={110} height={28} className="mt-2" />
          )}
        </article>
      </div>

      <BrandInventoryOverview refreshKey={reportRefreshKey} defaultExpanded={false} />

      <UtilityInventoryOverview utilities={utilities} loading={utilitiesLoading} defaultExpanded={false} />

      <LowStockReminder title="LPG Stock Reminder" items={lowStockItems} />

      <LowStockReminder
        title="Utility Stock Reminder"
        items={utilityLowStockItems}
        loading={utilitiesLoading}
      />

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end sm:gap-3">
        <button
          type="button"
          onClick={() => setExpenseModalOpen(true)}
          className="col-span-2 w-full whitespace-nowrap bg-slate-800 hover:bg-slate-900 text-white font-bold text-sm px-4 py-3 rounded-xl shadow transition sm:w-auto sm:px-6"
        >
          <div className="flex items-center justify-center gap-2">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg> 
          Add Expenses
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSaleModalOpen(true)}
          className="w-full whitespace-nowrap bg-red-600 hover:bg-red-700 text-white font-bold text-sm px-4 py-3 rounded-xl shadow transition sm:w-auto sm:px-6"
        >
          <div className="flex items-center justify-center gap-2">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                <path d="M10 4v12M4 10h12" strokeLinecap="round" />
            </svg> 
            LPG Sale
          </div>
        </button>
        <button
          type="button"
          onClick={() => setUtilitySaleModalOpen(true)}
          className="w-full whitespace-nowrap bg-red-600 hover:bg-red-700 text-white font-bold text-sm px-4 py-3 rounded-xl shadow transition sm:w-auto sm:px-6"
        >
          <div className="flex items-center justify-center gap-2">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg>  
          Utility Sale
          </div>
        </button>
      </div>

      <SalesReportSection
        refreshKey={reportRefreshKey}
        onFiltersChange={handleReportFiltersChange}
      />

      <section className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Expenses</h2>
              <p className="text-xs text-slate-400">
                Filter expenses by date range and review the activity list.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={expenseDateFilter}
                onChange={(e) => setExpenseDateFilter(e.target.value)}
                className="text-xs p-2.5 border border-slate-200 rounded-xl"
              >
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
                <option value="first_half">First Half (Jan-Jun)</option>
                <option value="second_half">Second Half (Jul-Dec)</option>
                <option value="year">This Year</option>
                <option value="single">Custom Date</option>
                <option value="custom">Custom Date Range</option>
              </select>
              {expenseDateFilter === "single" && (
                <input
                  type="date"
                  value={expenseSingleDate}
                  onChange={(e) => setExpenseSingleDate(e.target.value)}
                  className="text-xs p-2.5 border border-slate-200 rounded-xl"
                />
              )}
              {expenseDateFilter === "custom" && (
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={expenseStartDate}
                    onChange={(e) => setExpenseStartDate(e.target.value)}
                    className="text-xs p-2.5 border border-slate-200 rounded-xl"
                  />
                  <input
                    type="date"
                    value={expenseEndDate}
                    onChange={(e) => setExpenseEndDate(e.target.value)}
                    className="text-xs p-2.5 border border-slate-200 rounded-xl"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
        {isMobile ? (
          <div className="-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 divide-y divide-slate-200 overflow-hidden rounded-b-xl border-t border-slate-200">
            {dailyExpenses.map((item) => (
              <button
                key={item.expenses_id}
                type="button"
                onClick={() => openExpenseDetails(item)}
                className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50 sm:px-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-800">{item.expenses}</span>
                  <span className="font-black text-red-600">{formatCurrency(item.amount)}</span>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">{formatDateLocale(item.date)}</p>
              </button>
            ))}
            {dailyExpenses.length === 0 && (
              <p className="p-4 text-center text-sm text-slate-400">
                No expenses recorded for the selected period.
              </p>
            )}
          </div>
        ) : (
          <div className="-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 rounded-b-xl overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs whitespace-nowrap">
              <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3">Expense</th>
                  <th className="p-3">Branch</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="font-medium text-slate-600">
                {dailyExpenses.map((item) => (
                  <tr
                    key={item.expenses_id}
                    onClick={() => openExpenseDetails(item)}
                    className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
                  >
                    <td className="p-3 font-bold text-slate-800">
                      {item.expenses}
                    </td>
                    <td className="p-3 font-bold text-green-600">
                      {item.branch_name || "-"}
                    </td>
                    <td className="p-3 text-right text-red-600 font-bold">
                      {formatCurrency(item.amount)}
                    </td>
                    <td className="p-3 text-right">
                      {formatDateLocale(item.date)}
                    </td>
                  </tr>
                ))}
                {dailyExpenses.length === 0 && (
                  <tr>
                    <td colSpan={4} className="text-center py-8 text-slate-400">
                      No expenses recorded for the selected period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Recent LPG Sales
            </h2>
            <p className="text-xs text-slate-400">
              Today&apos;s sales — 10 entries per page
            </p>
          </div>
          <Link
            to="/sales-log"
            className="text-xs font-bold text-red-600 hover:underline"
          >
            View Full Log &rarr;
          </Link>
        </div>
        {isMobile ? (
          <div className={`-mx-4 sm:-mx-6 divide-y divide-slate-200 border-t border-slate-200 ${pagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 overflow-hidden rounded-b-xl"}`}>
            {recentSales.map((sale) => {
              const entrySummary = getSalesEntrySummary(sale);
              return (
                <button
                  key={`${sale.entry_type}-${sale.sale_id}-${sale.log_date}`}
                  type="button"
                  onClick={() => openSaleDetails(sale)}
                  className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50 sm:px-6"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold text-slate-800">{sale.customer_name}</span>
                    <span className="font-black text-red-600">{entrySummary.balancePaidLabel}</span>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">
                    {sale.brand} - {formatWeightLabel(sale.weight_class)} - {sale.product_status}
                  </p>
                </button>
              );
            })}
            {recentSales.length === 0 && (
              <p className="p-4 text-center text-sm text-slate-400">
                No sales recorded today.
              </p>
            )}
          </div>
        ) : (
          <div className={`-mx-4 sm:-mx-6 overflow-x-auto ${pagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 rounded-b-xl"}`}>
            <table className="w-full min-w-[720px] text-left text-xs whitespace-nowrap">
              <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Branch</th>
                  <th className="p-3">Product</th>
                  <th className="p-3">Type</th>
                  <th className="p-3 text-center">Traded</th>
                  <th className="p-3 text-right">Balance Paid</th>
                </tr>
              </thead>
              <tbody className="font-medium text-slate-600">
                {recentSales.map((sale) => {
                  const entrySummary = getSalesEntrySummary(sale);
                  return (
                    <tr
                      key={`${sale.entry_type}-${sale.sale_id}-${sale.log_date}`}
                      onClick={() => openSaleDetails(sale)}
                      className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
                    >
                      <td className="p-3 font-bold text-slate-800">
                        {sale.customer_name}
                      </td>
                      <td className="p-3 font-bold text-green-600">
                        {sale.branch_name || "-"}
                      </td>
                      <td className="p-3">
                        {sale.brand} - {formatWeightLabel(sale.weight_class)} - {sale.product_status}
                      </td>
                      <td className="p-3">{entrySummary.typeLabel}</td>
                      <td className="p-3 text-center font-semibold text-indigo-700">
                        {sale.lpg_tank_variant || "-"}
                      </td>
                      <td className="p-3 text-right text-red-600 font-bold">
                        {entrySummary.balancePaidLabel}
                      </td>
                    </tr>
                  );
                })}
                {recentSales.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-400">
                      No sales recorded today.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {pagination.totalPages > 1 && (
          <nav
            className="-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 rounded-b-xl flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:gap-3 sm:px-6 !mt-0"
            aria-label="Recent sales pagination"
          >
            <PaginationButton
              loading={loading}
              disabled={pagination.page <= 1}
              onClick={() => loadData(pagination.page - 1)}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 disabled:opacity-50 sm:px-3"
            >
              Previous
            </PaginationButton>
            <div className="whitespace-nowrap">
              Page {pagination.page} of {pagination.totalPages}
            </div>
            <PaginationButton
              loading={loading}
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => loadData(pagination.page + 1)}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 disabled:opacity-50 sm:px-3"
            >
              Next
            </PaginationButton>
          </nav>
        )}
      </section>

      <section className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Recent Utilities Sales
            </h2>
            <p className="text-xs text-slate-400">
              Today&apos;s utility sales — 10 entries per page
            </p>
          </div>
          <Link
            to="/sales-log?view=utilities"
            className="text-xs font-bold text-red-600 hover:underline"
          >
            View Full Log &rarr;
          </Link>
        </div>
        {isMobile ? (
          <div className={`-mx-4 sm:-mx-6 divide-y divide-slate-200 border-t border-slate-200 ${utilitySalesPagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 overflow-hidden rounded-b-xl"}`}>
            {recentUtilitySales.map((row) => (
              <button
                key={row.utility_sale_id}
                type="button"
                onClick={() => openUtilitySaleDetails(row)}
                className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50 sm:px-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-800">{row.customer_name || "Walk-in"}</span>
                  <span className="font-black text-red-600">{formatCurrency(row.total_amount)}</span>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  {row.utility_name} · Qty {row.sale_quantity}
                </p>
              </button>
            ))}
            {recentUtilitySales.length === 0 && (
              <p className="p-4 text-center text-sm text-slate-400">
                No utility sales recorded today.
              </p>
            )}
          </div>
        ) : (
          <div className={`-mx-4 sm:-mx-6 overflow-x-auto ${utilitySalesPagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 rounded-b-xl"}`}>
            <table className="w-full min-w-[720px] text-left text-xs whitespace-nowrap">
              <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                <tr>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Branch</th>
                  <th className="p-3">Utility</th>
                  <th className="p-3 text-center">Qty</th>
                  <th className="p-3 text-center">Unit Price</th>
                  <th className="p-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="font-medium text-slate-600">
                {recentUtilitySales.map((row) => (
                  <tr
                    key={row.utility_sale_id}
                    onClick={() => openUtilitySaleDetails(row)}
                    className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
                  >
                    <td className="p-3 font-bold text-slate-800">
                      {row.customer_name || "Walk-in"}
                    </td>
                    <td className="p-3 font-bold text-green-600">
                      {row.branch_name || "-"}
                    </td>
                    <td className="p-3">{row.utility_name}</td>
                    <td className="p-3 text-center">{row.sale_quantity}</td>
                    <td className="p-3 text-center">{formatCurrency(row.unit_price)}</td>
                    <td className="p-3 text-right text-red-600 font-bold">
                      {formatCurrency(row.total_amount)}
                    </td>
                  </tr>
                ))}
                {recentUtilitySales.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-400">
                      No utility sales recorded today.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {utilitySalesPagination.totalPages > 1 && (
          <nav
            className="-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 rounded-b-xl flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:gap-3 sm:px-6 !mt-0"
            aria-label="Recent utility sales pagination"
          >
            <PaginationButton
              loading={recentUtilitySalesLoading}
              disabled={utilitySalesPagination.page <= 1}
              onClick={() => loadRecentUtilitySales(utilitySalesPagination.page - 1)}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 disabled:opacity-50 sm:px-3"
            >
              Previous
            </PaginationButton>
            <div className="whitespace-nowrap">
              Page {utilitySalesPagination.page} of {utilitySalesPagination.totalPages}
            </div>
            <PaginationButton
              loading={recentUtilitySalesLoading}
              disabled={utilitySalesPagination.page >= utilitySalesPagination.totalPages}
              onClick={() => loadRecentUtilitySales(utilitySalesPagination.page + 1)}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 disabled:opacity-50 sm:px-3"
            >
              Next
            </PaginationButton>
          </nav>
        )}
      </section>

      <RecordSaleModal
        open={saleModalOpen}
        onClose={() => setSaleModalOpen(false)}
        onSuccess={handleSaleSuccess}
      />
      {utilitySaleModalOpen && (
        <RecordUtilitySaleModal
          open={utilitySaleModalOpen}
          onClose={() => setUtilitySaleModalOpen(false)}
          onSuccess={handleUtilitySaleSuccess}
        />
      )}
      <RecordExpenseModal
        open={expenseModalOpen}
        onClose={closeExpenseModal}
        onSuccess={handleExpenseSuccess}
        editingExpense={editingExpense}
      />

      {mobileDetail && (
        <ResponsiveDetailModal
          title={mobileDetail.title}
          onClose={() => setMobileDetail(null)}
          details={mobileDetail.details}
          footer={mobileDetail.footer}
          layout={mobileDetail.layout}
          highlightLabel={mobileDetail.highlightLabel}
          footerClassName={mobileDetail.footerClassName}
        />
      )}

       {isAdministrator && (
         <Modal
           open={!!expenseDeleteTarget}
           title="Delete Expense"
           onClose={() => setExpenseDeleteTarget(null)}
           footer={
             <>
               <button
                 type="button"
                 onClick={() => setExpenseDeleteTarget(null)}
                 className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
               >
                 Cancel
               </button>
               <button
                 type="button"
                 disabled={deletingExpense}
                 onClick={confirmDeleteExpense}
                 className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
               >
                 <ButtonLabel loading={deletingExpense} loadingText="Deleting...">Confirm Delete</ButtonLabel>
               </button>
             </>
           }
         >
           <p className="text-sm text-slate-600">
             Permanently delete the <strong>{expenseDeleteTarget?.expenses}</strong> expense of{" "}
             {formatCurrency(expenseDeleteTarget?.amount)}?
           </p>
         </Modal>
       )}
    </div>
  );
}
