import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatCurrency } from "../api/client";
import { formatDateISO, formatDateLocale, todayISO } from "../utils/dates";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import LoadingSpinner from "../components/LoadingSpinner";
import SaleForm from "../components/SaleForm";
import RecordSaleModal from "../components/RecordSaleModal";
import RecordExpenseModal from "../components/RecordExpenseModal";
import DownloadSalesLogModal from "../components/DownloadSalesLogModal";
import Modal from "../components/Modal";
import ResponsiveDetailModal from "../components/ResponsiveDetailModal";
import { subscribeRealtime } from "../utils/realtime";
import { getSalesEntrySummary } from "../utils/salesTable";
import useIsMobile from "../hooks/useIsMobile";
import useDebounce from "../hooks/useDebounce";
import UtilitySalesView from "../components/UtilitySalesView";
import CustomerPurchaseInsights from "../components/CustomerPurchaseInsights";
import LocationSelect from "../components/LocationSelect";

function formatLastLpgPurchase(dateValue) {
  if (!dateValue) return "-";

  const purchaseDate = formatDateISO(dateValue);
  const today = todayISO();

  const [purchaseYear, purchaseMonth, purchaseDay] = purchaseDate.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);

  const purchaseTime = Date.UTC(purchaseYear, purchaseMonth - 1, purchaseDay);
  const todayTime = Date.UTC(todayYear, todayMonth - 1, todayDay);
  const daysSince = Math.max(0, Math.floor((todayTime - purchaseTime) / 86400000));

  const formattedDate = formatDateLocale(dateValue);
  if (daysSince === 0) return `${formattedDate} · Today`;
  return `${formattedDate} (${daysSince} ${daysSince === 1 ? "day" : "days"} ago)`;
}

export default function SalesLogPage() {
  const { showToast } = useToast();
  const { isAdministrator, branches, selectedBranchId } = useAuth();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [dateFilter, setDateFilter] = useState("");
  const [customerNameInput, setCustomerNameInput] = useState("");
  const customerNameFilter = useDebounce(customerNameInput, 400);
  const [productFilter, setProductFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [weightClassFilter, setWeightClassFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedSaleId, setSelectedSaleId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [paymentEditTarget, setPaymentEditTarget] = useState(null);
  const [paymentDeleteTarget, setPaymentDeleteTarget] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseEditTarget, setExpenseEditTarget] = useState(null);
  const [expenseDeleteTarget, setExpenseDeleteTarget] = useState(null);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expenses, setExpenses] = useState([]);
  const [expenseDetailTarget, setExpenseDetailTarget] = useState(null);
  const [expenseFilter, setExpenseFilter] = useState("today");
  const [expenseStartDate, setExpenseStartDate] = useState("");
  const [expenseEndDate, setExpenseEndDate] = useState("");
  const [expenseSingleDate, setExpenseSingleDate] = useState("");
  const [expenseBranchFilter, setExpenseBranchFilter] = useState("all");
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState("all");
  const [expenseNames, setExpenseNames] = useState([]);
  const [expensePage, setExpensePage] = useState(1);
  const [expensePagination, setExpensePagination] = useState({ page: 1, totalPages: 1 });
  const [downloadExpenseLoading, setDownloadExpenseLoading] = useState(false);
  const [sortConfig, setSortConfig] = useState({ field: "log_date", direction: "desc" });
  const [page, setPage] = useState(1);
  const [mobileDetail, setMobileDetail] = useState(null);
  const [customerSearchInput, setCustomerSearchInput] = useState("");
  const customerSearchFilter = useDebounce(customerSearchInput, 400);
  const [customerSort, setCustomerSort] = useState({ field: "name", direction: "asc" });
  const [customerPage, setCustomerPage] = useState(1);
  const [showArchivedCustomers, setShowArchivedCustomers] = useState(false);
  const [customerDetailTarget, setCustomerDetailTarget] = useState(null);
  const [customerArchiveTarget, setCustomerArchiveTarget] = useState(null);
  const [customerEditTarget, setCustomerEditTarget] = useState(null);
  const [customerEditForm, setCustomerEditForm] = useState({
    name: "",
    location: "",
    phoneNumber: "",
    provinceCode: "",
    municipalityCode: "",
    barangayCode: "",
  });
  const isMobile = useIsMobile();
  const pageSize = 10;

  const [searchParams] = useSearchParams();
  const viewParam = searchParams.get("view");
  const activeView = ["sales", "utilities", "customers", "expenses"].includes(viewParam) ? viewParam : "sales";
  const showPurchaseInsightsBranches = isAdministrator
    && (!selectedBranchId || selectedBranchId === "all")
    && (branches?.length || 0) > 1;

  const selectedSale = sales.find((s) => s.sale_id === selectedSaleId);

  const filteredSales = useMemo(() => {
    return sales.filter((sale) => {
      const matchesCustomer = !customerNameInput || String(sale.customer_name || "")
        .toLowerCase()
        .includes(customerNameInput.trim().toLowerCase());

      const matchesDate = !dateFilter || (() => {
        const rowDate = new Date(sale.log_date || sale.date_created || sale.date_paid || 0);
        const filterDate = new Date(dateFilter);
        return rowDate.getFullYear() === filterDate.getFullYear()
          && rowDate.getMonth() === filterDate.getMonth()
          && rowDate.getDate() === filterDate.getDate();
      })();

      const matchesBrand = !brandFilter || String(sale.brand || "").toLowerCase() === brandFilter.toLowerCase();
      const matchesWeight = !weightClassFilter || String(sale.weight_class) === String(weightClassFilter);
      const matchesProduct = !productFilter || [sale.brand, sale.weight_class, sale.product_status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(productFilter.trim().toLowerCase()));

      return matchesCustomer && matchesDate && matchesBrand && matchesWeight && matchesProduct;
    });
  }, [sales, customerNameInput, dateFilter, productFilter, brandFilter, weightClassFilter]);

  const sortedSales = useMemo(() => {
    const field = sortConfig.field;
    if (!field) return filteredSales;

    const mapped = filteredSales.map((sale) => {
      const isPayment = sale.entry_type === "payment";
      const logDate = new Date(sale.log_date || sale.date_created || sale.date_paid || 0);
      return {
        sale,
        sortValue: (() => {
          switch (field) {
            case "log_date":
              return logDate;
            case "product":
              return `${sale.weight_class || ""} ${sale.brand || ""}`;
            case "customer":
              return sale.customer_name || "";
            case "type":
              return isPayment ? "Credit Payment" : sale.payment_option || "";
            case "traded":
              return sale.lpg_tank_variant || "";
            case "qty":
              return Number(sale.sale_quantity || 0);
            case "unit_price":
              return Number(sale.unit_price || 0);
            case "total_billing":
              return Number(isPayment ? sale.balance_paid || 0 : sale.total_amount || 0);
            case "balance_paid":
              return Number(sale.balance_paid || 0);
            default:
              return sale[sortConfig.field] || "";
          }
        })(),
      };
    });

    mapped.sort((a, b) => {
      const left = a.sortValue;
      const right = b.sortValue;
      if (left === right) return 0;
      if (left instanceof Date && right instanceof Date) {
        return left - right;
      }
      if (typeof left === "number" && typeof right === "number") {
        return left - right;
      }
      return String(left).localeCompare(String(right), "en", { numeric: true });
    });

    if (sortConfig.direction === "desc") {
      mapped.reverse();
    }

    return mapped.map((item) => item.sale);
  }, [filteredSales, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(sortedSales.length / pageSize));
  const pagedSales = sortedSales.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  useEffect(() => {
    setPage(1);
  }, [dateFilter, customerNameInput, productFilter, brandFilter, weightClassFilter]);

  useEffect(() => {
    setExpensePage(1);
  }, [expenseFilter, expenseStartDate, expenseEndDate, expenseSingleDate, expenseBranchFilter, expenseCategoryFilter]);

  const handleSort = (field) => {
    setSortConfig((prev) =>
      prev.field === field
        ? {
            field,
            direction: prev.direction === "asc" ? "desc" : "asc",
          }
        : { field, direction: "asc" },
    );
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const params = { limit: "100" };
      if (dateFilter) params.dateFilter = dateFilter;
      if (customerNameFilter) params.customerName = customerNameFilter;
      if (productFilter) params.productFilter = productFilter;

      const [salesRes, productsRes, customersRes] = await Promise.all([
        api.getSales(params),
        api.getProducts({ allInstances: "true" }),
        api.getCustomers({ includeArchived: String(showArchivedCustomers) }),
      ]);
      setSales(salesRes.data);
  
      setProducts(productsRes.data);
      setCustomers(customersRes.data);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, customerNameFilter, productFilter, showToast, showArchivedCustomers]);

  const loadExpenses = useCallback(async () => {
    try {
      const expenseParams = {
        limit: String(pageSize),
        page: String(expensePage),
        quickFilter: expenseFilter,
        branchId: expenseBranchFilter,
        expense: expenseCategoryFilter === "all" ? "" : expenseCategoryFilter,
      };
      if (expenseFilter === "custom") {
        if (expenseStartDate) expenseParams.startDate = expenseStartDate;
        if (expenseEndDate) expenseParams.endDate = expenseEndDate;
      } else if (expenseFilter === "single") {
        if (expenseSingleDate) expenseParams.startDate = expenseSingleDate;
      }
      const expensesRes = await api.getExpenses(expenseParams);
      setExpenses(expensesRes.data || []);
      setExpensePagination(expensesRes.pagination || { page: expensePage, totalPages: 1 });
    } catch (err) {
      showToast("Expenses Load Failed", err.message, "error");
    }
  }, [expenseEndDate, expenseSingleDate, expenseFilter, expensePage, expenseStartDate, expenseBranchFilter, expenseCategoryFilter, showToast]);

  const handleDownloadExpenses = async () => {
    try {
      setDownloadExpenseLoading(true);
      if (expenseFilter === "custom" && (!expenseStartDate || !expenseEndDate)) {
        showToast("Date Range Required", "Select both start and end dates.", "error");
        return;
      }

      const params = {
        period: expenseFilter,
        format: "pdf",
      };
      if (expenseFilter === "custom") {
        params.startDate = expenseStartDate;
        params.endDate = expenseEndDate;
      } else if (expenseFilter === "single") {
        params.startDate = expenseSingleDate;
      }
      if (expenseBranchFilter !== "all") params.branchId = expenseBranchFilter;
      if (expenseCategoryFilter !== "all") params.expense = expenseCategoryFilter;

      const { blob, filename } = await api.downloadExpenseLog(params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      showToast("Report Ready", "Expenses downloaded successfully.");
    } catch (err) {
      showToast("Download Failed", err.message, "error");
    } finally {
      setDownloadExpenseLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  useEffect(() => {
    const unsubscribeSales = subscribeRealtime("sales:changed", () => {
      loadData();
    });
    const unsubscribeCredits = subscribeRealtime("credits:changed", () => {
      loadData();
    });
    const unsubscribeInventory = subscribeRealtime("inventory:changed", () => {
      loadData();
    });
    const unsubscribeExpenses = subscribeRealtime("expenses:changed", () => {
      loadExpenses();
    });
    const unsubscribeCustomers = subscribeRealtime("customers:changed", () => {
      loadData();
    });

    return () => {
      unsubscribeSales();
      unsubscribeCredits();
      unsubscribeInventory();
      unsubscribeExpenses();
    };
  }, [loadData, loadExpenses]);

  const brands = [...new Set(products.map((p) => p.brand))];
  const weightOptions = [...new Set(products.map((p) => String(p.weight_class)).filter(Boolean))];

  const handleOverride = async (payload) => {
    if (!selectedSaleId) return;
    try {
      setSaving(true);
      await api.updateSale(selectedSaleId, payload);
      showToast("Ledger Corrected", "Transaction updated successfully.");
      setSelectedSaleId(null);
      await loadData();
    } catch (err) {
      showToast("Update Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      await api.deleteSale(deleteTarget.sale_id);
      showToast("Transaction Deleted", "Sale removed and stock restored.");
      if (selectedSaleId === deleteTarget.sale_id) setSelectedSaleId(null);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handlePaymentOverride = async () => {
    if (!paymentEditTarget) return;
    const amount = Number(paymentAmount);
    if (!amount || amount <= 0) {
      showToast("Invalid Amount", "Enter a valid payment amount.", "error");
      return;
    }
    try {
      setSaving(true);
      await api.updateCreditPayment(paymentEditTarget.credit_id, amount);
      showToast("Payment Updated", "Credit payment updated successfully.");
      setPaymentEditTarget(null);
      setPaymentAmount("");
      await loadData();
    } catch (err) {
      showToast("Update Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmPaymentDelete = async () => {
    if (!paymentDeleteTarget) return;
    try {
      setSaving(true);
      await api.deleteCreditPayment(paymentDeleteTarget.credit_id);
      showToast("Payment Deleted", "Credit payment removed successfully.");
      setPaymentDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmExpenseDelete = async () => {
    if (!expenseDeleteTarget) return;
    try {
      setSaving(true);
      await api.deleteExpense(expenseDeleteTarget.expenses_id);
      showToast("Expense Deleted", "Expense removed successfully.");
      setExpenseDeleteTarget(null);
      await loadExpenses();
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const openExpenseEditor = (expense) => {
    setExpenseDetailTarget(null);
    setExpenseEditTarget(expense);
    setExpenseModalOpen(true);
  };

  const openSaleDetails = (sale) => {
    const isPayment = sale.entry_type === "payment";
    const entrySummary = getSalesEntrySummary(sale);
    setMobileDetail({
      title: "Sales Log Details",
      details: [
        { label: "Customer", value: sale.customer_name },
        { label: "Product", value: `${sale.brand} - ${sale.weight_class}kg - ${sale.product_status}` },
        { label: "Type", value: entrySummary.typeLabel },
        { label: "Traded", value: sale.lpg_tank_variant || "-" },
        { label: "Quantity", value: isPayment ? "—" : sale.sale_quantity },
        { label: "Unit Price", value: isPayment ? "—" : formatCurrency(sale.unit_price) },
        { label: "Total Billing", value: isPayment ? formatCurrency(sale.balance_paid || 0) : formatCurrency(sale.total_amount) },
        { label: "Balance Paid", value: entrySummary.balancePaidLabel },
        { label: "Date", value: formatDateLocale(sale.log_date || sale.date_created || sale.date_paid) },
      ],
      footer: isAdministrator ? (
        <>
          {!isPayment ? (
            <button
              type="button"
              onClick={() => {
                setMobileDetail(null);
                setSelectedSaleId(sale.sale_id);
              }}
              className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
            >
              Override
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileDetail(null);
                setPaymentEditTarget(sale);
                setPaymentAmount(sale.balance_paid || "");
              }}
              className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
            >
              Override
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMobileDetail(null);
              if (isPayment) {
                setPaymentDeleteTarget(sale);
              } else {
                setDeleteTarget(sale);
              }
            }}
            className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600"
          >
            Delete
          </button>
        </>
      ) : null,
    });
  };

  const closeExpenseModal = () => {
    setExpenseModalOpen(false);
    setExpenseEditTarget(null);
  };

  const filteredCustomers = useMemo(() => {
    const search = customerSearchFilter.trim().toLowerCase();
    if (!search) return customers;

    return customers.filter((customer) =>
      [customer.name, customer.location, customer.phone_number]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search)),
    );
  }, [customers, customerSearchFilter]);

  const sortedCustomers = useMemo(() => {
    const field = customerSort.field;
    const direction = customerSort.direction;

    return [...filteredCustomers].sort((left, right) => {
      let leftValue;
      let rightValue;

      if (field === "created_at") {
        leftValue = left.created_at ? new Date(left.created_at).getTime() : null;
        rightValue = right.created_at ? new Date(right.created_at).getTime() : null;
      } else if (field === "latest_lpg_purchase_date") {
        leftValue = left.latest_lpg_purchase_date
          ? new Date(left.latest_lpg_purchase_date).getTime()
          : null;
        rightValue = right.latest_lpg_purchase_date
          ? new Date(right.latest_lpg_purchase_date).getTime()
          : null;
      } else if (field === "total_lpg_bought") {
        leftValue = Number(left.total_lpg_bought || 0);
        rightValue = Number(right.total_lpg_bought || 0);
      } else {
        leftValue = String(left[field] || "").toLowerCase();
        rightValue = String(right[field] || "").toLowerCase();
      }

      if (leftValue === rightValue) return 0;

      if (leftValue === null) return 1;
      if (rightValue === null) return -1;

      const comparison = leftValue < rightValue ? -1 : 1;
      return direction === "asc" ? comparison : -comparison;
    });
  }, [filteredCustomers, customerSort]);

  const customerTotalPages = Math.max(1, Math.ceil(sortedCustomers.length / pageSize));
  const pagedCustomers = sortedCustomers.slice(
    (customerPage - 1) * pageSize,
    customerPage * pageSize,
  );

  useEffect(() => {
    setCustomerPage(1);
  }, [customerSearchFilter, showArchivedCustomers]);

  useEffect(() => {
    if (customerPage > customerTotalPages) {
      setCustomerPage(customerTotalPages);
    }
  }, [customerPage, customerTotalPages]);

  const handleCustomerSort = (field) => {
    setCustomerSort((prev) =>
      prev.field === field
        ? { field, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { field, direction: "asc" },
    );
  };

  const openCustomerDetails = (customer) => {
    setCustomerDetailTarget(customer);
  };

  const openCustomerEditor = (customer) => {
    setCustomerDetailTarget(null);
    setCustomerEditTarget(customer);
    setCustomerEditForm({
      name: customer.name || "",
      location: customer.location || "",
      phoneNumber: customer.phone_number || "",
      provinceCode: customer.province_code || "",
      municipalityCode: customer.municipality_code || "",
      barangayCode: customer.barangay_code || "",
    });
  };

  const saveCustomerEdit = async () => {
    if (!customerEditTarget) return;
    if (!customerEditForm.name.trim()) {
      showToast("Invalid Name", "Customer name is required.", "error");
      return;
    }
    const hasAnyLocationCode = customerEditForm.provinceCode || customerEditForm.municipalityCode || customerEditForm.barangayCode;
    if (hasAnyLocationCode && (!customerEditForm.provinceCode || !customerEditForm.municipalityCode || !customerEditForm.barangayCode)) {
      showToast("Invalid Location", "Province, city / municipality, and barangay are all required.", "error");
      return;
    }
    try {
      setSaving(true);
      const payload = { ...customerEditForm };
      if (!hasAnyLocationCode) {
        delete payload.provinceCode;
        delete payload.municipalityCode;
        delete payload.barangayCode;
      }
      await api.updateCustomer(customerEditTarget.customer_id, payload);
      showToast("Customer Updated", "Customer details updated successfully.");
      setCustomerEditTarget(null);
      await loadData();
    } catch (err) {
      showToast("Update Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmCustomerArchive = async () => {
    if (!customerArchiveTarget) return;
    try {
      setSaving(true);
      await api.archiveCustomer(customerArchiveTarget.customer_id);
      showToast("Customer Archived", "Customer moved to the Archived list.");
      setCustomerArchiveTarget(null);
      setCustomerDetailTarget(null);
      await loadData();
    } catch (err) {
      showToast("Archive Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    api.getUniqueExpenseNames(expenseBranchFilter)
      .then((res) => {
        setExpenseNames(res.data || []);
        if (expenseCategoryFilter !== "all") {
          const available = res.data || [];
          if (!available.includes(expenseCategoryFilter)) setExpenseCategoryFilter("all");
        }
      })
      .catch(() => setExpenseNames([]));
  }, [expenseBranchFilter]);

  useEffect(() => {
    if (!isAdministrator && selectedBranchId && selectedBranchId !== "all") {
      setExpenseBranchFilter(selectedBranchId);
    }
  }, [isAdministrator, selectedBranchId]);

  if (loading && !sales.length) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className={activeView === "customers" ? "" : "bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-5"}>
        {activeView === "sales" && (
          <>
            <div className="border-b border-slate-100 pb-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900">
                  Customer & Sales Log
                </h2>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-end gap-3">
                {isAdministrator && (
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSaleModalOpen(true)}
                      className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl"
                    >
                      Record Sale
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block">Customer</span>
                    <input
                      type="text"
                      value={customerNameInput}
                      onChange={(e) => setCustomerNameInput(e.target.value)}
                      placeholder="Filter by customer"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block">Date</span>
                    <input
                      type="date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </label>
                  {isMobile ? (
                    <>
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <span className="mb-1 block">Brand</span>
                        <select
                          value={brandFilter}
                          onChange={(e) => setBrandFilter(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                        >
                          <option value="">All Brands</option>
                          {brands.map((brand) => (
                            <option key={brand} value={brand}>
                              {brand}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <span className="mb-1 block">Weight Class</span>
                        <select
                          value={weightClassFilter}
                          onChange={(e) => setWeightClassFilter(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                        >
                          <option value="">All Weights</option>
                          {weightOptions.map((weight) => (
                            <option key={weight} value={weight}>
                              {weight}kg
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  ) : (
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <span className="mb-1 block">Product</span>
                      <input
                        type="text"
                        value={productFilter}
                        onChange={(e) => setProductFilter(e.target.value)}
                        placeholder="Brand, weight, status"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            {isAdministrator && selectedSale && (
              <div className="bg-red-50/50 p-5 rounded-xl border-2 border-red-200 shadow-inner space-y-4">
                <div className="border-b border-slate-200 pb-2 flex justify-between items-center">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Modify Transaction Values
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Sale ID: {selectedSale.sale_id}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSaleId(null)}
                    className="text-slate-400 hover:text-slate-600 text-lg font-bold"
                    aria-label="Close override panel"
                  >
                    &times;
                  </button>
                </div>
                <SaleForm
                  compact
                  showPaymentMethod={false}
                  customers={customers}
                  products={products}
                  brands={brands}
                  initialValues={{
                    customerId: selectedSale.customer_id,
                    customerName: selectedSale.customer_name,
                    location: selectedSale.location,
                    phoneNumber: selectedSale.phone_number,
                    priceType: selectedSale.price_type,
                    brand: selectedSale.brand,
                    weightClass: selectedSale.weight_class,
                    isFilled: selectedSale.product_status === "Filled Tank",
                    productId: selectedSale.product_id,
                    quantity: selectedSale.sale_quantity,
                    unitPrice: selectedSale.unit_price,
                    lpgTankVariant: selectedSale.lpg_tank_variant || "",
                    purchaseTank: Boolean(selectedSale.is_purchased_tank),
                    is_purchased_tank: Boolean(selectedSale.is_purchased_tank),
                    emptyTankProductId: selectedSale.empty_tank_product_id || "",
                  }}
                  submitLabel={saving ? "Saving..." : "Commit Entry Correction"}
                  onSubmit={handleOverride}
                />
              </div>
            )}

            {activeView === "sales" && (
              <>
                {isMobile ? (
                  <div className="space-y-2 mt-2">
                    {pagedSales.map((sale) => {
                      const entrySummary = getSalesEntrySummary(sale);
                      return (
                        <button
                          key={`${sale.entry_type}-${sale.sale_id}-${sale.log_date}`}
                          type="button"
                          onClick={() => openSaleDetails(sale)}
                          className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-bold text-slate-800">{sale.customer_name}</span>
                            <span className="font-black text-red-600">{entrySummary.balancePaidLabel}</span>
                          </div>
                          <p className="mt-2 text-[11px] text-slate-500">
                            {sale.brand} - {sale.weight_class}kg - {sale.product_status}
                          </p>
                        </button>
                      );
                    })}
                    {pagedSales.length === 0 && (
                      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
                        No transactions found.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm mt-2">
                    <table className="w-full min-w-[1100px] text-left text-xs sm:text-sm whitespace-nowrap">
                      <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                        <tr>
                          {[
                            { key: "log_date", label: "Log Date", align: "text-left" },
                            { key: "product", label: "Product", align: "text-left" },
                            { key: "customer", label: "Customer", align: "text-left" },
                            { key: "type", label: "Type", align: "text-left" },
                            { key: "traded", label: "Traded", align: "text-center" },
                            { key: "qty", label: "Qty", align: "text-center" },
                            { key: "unit_price", label: "Unit Price", align: "text-right" },
                            { key: "total_billing", label: "Total Billing", align: "text-right" },
                            { key: "balance_paid", label: "Balance Paid", align: "text-right" },
                          ].map((column) => (
                            <th
                              key={column.key}
                              className={`p-3 ${column.align} cursor-pointer select-none`}
                              onClick={() => handleSort(column.key)}
                            >
                              <div className="inline-flex items-center gap-1">
                                {column.label}
                                {sortConfig.field === column.key && (
                                  <span className="text-xs">{sortConfig.direction === "asc" ? "▲" : "▼"}</span>
                                )}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="font-medium text-slate-600">
                        {pagedSales.map((sale) => {
                          const isPayment = sale.entry_type === "payment";
                          const entrySummary = getSalesEntrySummary(sale);
                          return (
                            <tr
                              key={`${sale.entry_type}-${sale.sale_id}-${sale.log_date}`}
                              className={
                                selectedSaleId === sale.sale_id
                                  ? "bg-red-50"
                                  : "odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
                              }
                            >
                              <td className="p-3">
                                {formatDateLocale(sale.log_date || sale.date_created || sale.date_paid)}
                              </td>
                              <td className="p-3">
                                  {sale.weight_class}kg - {sale.brand}
                              </td>
                              <td className="p-3 font-bold text-slate-800 ">
                                {sale.customer_name}
                              </td>
                              <td className="p-3">
                                {entrySummary.typeLabel}
                              </td>
                              <td className="p-3 font-semibold text-indigo-700 text-center">
                                  {sale.lpg_tank_variant || ""}
                              </td>
                              <td className="p-3 text-center font-bold">
                                {
                                  isPayment ? " " : sale.sale_quantity
                                }
                              </td>
                              <td className="p-3 text-center">
                                {isPayment ? "" : formatCurrency(sale.unit_price)}
                              </td>
                              <td className="p-3 text-center text-red-600 font-extrabold">
                                {isPayment ? formatCurrency(sale.balance_paid || 0) : formatCurrency(sale.total_amount)}
                              </td>
                              <td className="p-3 text-center font-semibold text-slate-700">
                                {entrySummary.balancePaidLabel}
                              </td>
                              {isAdministrator && (
                                <td className="p-3 text-center space-x-1">
                                  {!isPayment && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedSaleId(sale.sale_id)}
                                        className="text-xs font-bold bg-slate-100 hover:bg-slate-800 hover:text-white px-2 py-1 rounded-lg"
                                      >
                                        Override
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(sale)}
                                        className="text-xs font-bold bg-red-50 text-red-600 hover:bg-red-600 hover:text-white px-2 py-1 rounded-lg"
                                      >
                                        Delete
                                      </button>
                                    </>
                                  )}
                                  {isPayment && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPaymentEditTarget(sale);
                                          setPaymentAmount(sale.balance_paid || "");
                                        }}
                                        className="text-xs font-bold bg-slate-100 hover:bg-slate-800 hover:text-white px-2 py-1 rounded-lg"
                                      >
                                        Override
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setPaymentDeleteTarget(sale)}
                                        className="text-xs font-bold bg-red-50 text-red-600 hover:bg-red-600 hover:text-white px-2 py-1 rounded-lg"
                                      >
                                        Delete
                                      </button>
                                    </>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                        {pagedSales.length === 0 && (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-8 text-center text-slate-400"
                            >
                              No transactions found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {sortedSales.length > pageSize && (
                  <div className="flex items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
                    <button
                      type="button"
                      onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
                      disabled={page <= 1}
                    >
                      Previous
                    </button>
                    <div>
                      Page {page} of {totalPages}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPage((prev) => Math.min(prev + 1, totalPages))}
                      disabled={page >= totalPages}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {activeView === "utilities" && (
          <UtilitySalesView />
        )}

        {activeView === "expenses" && (
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Expenses List</h2>
                <p className="text-xs text-slate-400">View and manage recorded expenses</p>
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-end gap-3">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span className="mb-1 block">Period</span>
                <select
                  value={expenseFilter}
                  onChange={(e) => setExpenseFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                >
                  <option value="today">Today</option>
                  <option value="week">This Week</option>
                  <option value="month">This Month</option>
                  <option value="year">This Year</option>
                  <option value="single">Single Date</option>
                  <option value="custom">Custom Range</option>
                </select>
              </label>

              {expenseFilter === "single" && (
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Date</span>
                  <input
                    type="date"
                    value={expenseSingleDate}
                    onChange={(e) => setExpenseSingleDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  />
                </label>
              )}

              {expenseFilter === "custom" && (
                <>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block">Start Date</span>
                    <input
                      type="date"
                      value={expenseStartDate}
                      onChange={(e) => setExpenseStartDate(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                    />
                  </label>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block">End Date</span>
                    <input
                      type="date"
                      value={expenseEndDate}
                      onChange={(e) => setExpenseEndDate(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                    />
                  </label>
                </>
              )}

              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span className="mb-1 block">Branch</span>
                <select
                  value={expenseBranchFilter}
                  onChange={(e) => setExpenseBranchFilter(e.target.value)}
                  className="w-full min-w-36 rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                >
                  {isAdministrator && <option value="all">All Branches</option>}
                  {(isAdministrator ? branches : branches.filter((branch) => branch.branch_id === selectedBranchId)).map((branch) => (
                    <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>
                  ))}
                </select>
              </label>

              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span className="mb-1 block">Expense</span>
                <select
                  value={expenseCategoryFilter}
                  onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                  className="w-full min-w-36 rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                >
                  <option value="all">All Expenses</option>
                  {expenseNames.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>

              {isAdministrator && (
                <button
                  type="button"
                  onClick={() => {
                    setExpenseEditTarget(null);
                    setExpenseModalOpen(true);
                  }}
                  className="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700"
                >
                  Add Expense
                </button>
              )}
            </div>

            {isMobile ? (
              <div className="space-y-2">
                {expenses.map((expense) => (
                  <button
                    key={expense.expenses_id}
                    type="button"
                    onClick={() => setMobileDetail({
                      title: "Expense Details",
                      details: [
                        { label: "Expense", value: expense.expenses || "-" },
                        { label: "Amount", value: formatCurrency(expense.amount) },
                        { label: "Date", value: expense.date ? formatDateLocale(expense.date) : "-" },
                        { label: "Branch", value: expense.branch_name || "-" },
                      ],
                    })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm"
                  >
                    <p className="font-bold text-slate-800">{expense.expenses || "Expense"}</p>
                    <p className="mt-1 text-sm font-semibold text-red-600">{formatCurrency(expense.amount)}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {expense.date ? formatDateLocale(expense.date) : "-"}
                    </p>
                  </button>
                ))}
                {expenses.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
                    No expenses found.
                  </p>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="p-3">Expense</th>
                      <th className="p-3">Branch</th>
                      <th className="p-3 text-right">Amount</th>
                      <th className="p-3 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="font-medium text-slate-600">
                    {expenses.map((expense) => (
                      <tr
                        key={expense.expenses_id}
                        onClick={() => setExpenseDetailTarget(expense)}
                        className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80"
                      >
                        <td className="p-3 font-bold text-slate-800">{expense.expenses || "-"}</td>
                        <td className="p-3">{expense.branch_name || "-"}</td>
                        <td className="p-3 text-right font-bold text-red-600">{formatCurrency(expense.amount)}</td>
                        <td className="p-3 text-right">
                          {expense.date ? formatDateLocale(expense.date) : "-"}
                        </td>
                      </tr>
                    ))}
                    {expenses.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          No expenses found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {expensePagination.totalPages > 1 && (
              <div className="flex items-center justify-between gap-3 rounded-xl border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => setExpensePage((prev) => Math.max(prev - 1, 1))}
                  disabled={expensePage <= 1}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 disabled:opacity-50"
                >
                  Previous
                </button>
                <div>Page {expensePagination.page} of {expensePagination.totalPages}</div>
                <button
                  type="button"
                  onClick={() => setExpensePage((prev) => Math.min(prev + 1, expensePagination.totalPages))}
                  disabled={expensePage >= expensePagination.totalPages}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </section>
        )}

        {activeView === "customers" && (
          <>
            <CustomerPurchaseInsights
              showBranchColumn={showPurchaseInsightsBranches}
              branchFilter={selectedBranchId || "all"}
            />

            <section className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4 ">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Customer List</h2>
                  <p className="text-xs text-slate-400">
                    {customers.length} {customers.length === 1 ? "customer" : "customers"} total
                  </p>
                </div>
                <label className="w-full text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:w-72">
                  <span className="mb-1 block">Search Customer</span>
                  <input
                    type="text"
                    value={customerSearchInput}
                    onChange={(e) => setCustomerSearchInput(e.target.value)}
                    placeholder="Search by name, location, or phone"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowArchivedCustomers(false)}
                  className={`text-xs font-bold px-4 py-2.5 rounded-lg ${!showArchivedCustomers ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setShowArchivedCustomers(true)}
                  className={`text-xs font-bold px-4 py-2.5 rounded-lg ${showArchivedCustomers ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`}
                >
                  Archived
                </button>
              </div>

              {isMobile ? (
                <div className="space-y-2">
                  {pagedCustomers.map((customer) => (
                    <button
                      key={customer.customer_id || customer.name}
                      type="button"
                      onClick={() => openCustomerDetails(customer)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm"
                    >
                      <p className="font-bold text-slate-800">{customer.name || "-"}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {customer.location || "-"}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {customer.phone_number || "-"}
                      </p>
                    </button>
                  ))}
                  {pagedCustomers.length === 0 && (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
                      No customers found.
                    </p>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm">
                  <table className="w-full min-w-[480px] text-left text-xs whitespace-nowrap">
                    <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                      <tr>
                        {[
                          { key: "name", label: "Name" },
                          { key: "location", label: "Location" },
                          { key: "phone_number", label: "Phone Number", align: "text-right" },
                          { key: "total_lpg_bought", label: "LPGs", align: "text-right" },
                          { key: "latest_lpg_purchase_date", label: "Last LPG Purchase", align: "text-right" },
                          { key: "created_at", label: "Date Added", align: "text-right" },
                        ].map((column) => (
                          <th
                            key={column.key}
                            className={`p-3 cursor-pointer select-none ${column.align || "text-left"}`}
                            onClick={() => handleCustomerSort(column.key)}
                          >
                            <div className={`flex items-center gap-1 ${column.align === "text-right" ? "justify-end" : "justify-start"}`}>
                              {column.label}
                              {customerSort.field === column.key && (
                                <span className="text-xs">
                                  {customerSort.direction === "asc" ? "▲" : "▼"}
                                </span>
                              )}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="font-medium text-slate-600">
                      {pagedCustomers.map((customer) => (
                        <tr
                          key={customer.customer_id || customer.name}
                          onClick={() => openCustomerDetails(customer)}
                          className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors cursor-pointer"
                        >
                          <td className="p-3 font-bold text-slate-800">
                            {customer.name || "-"}
                          </td>
                          <td className="p-3">{customer.location || "-"}</td>
                          <td className="p-3 text-right">{customer.phone_number || "-"}</td>
                          <td className="p-3 text-right font-bold">
                            {Number(customer.total_lpg_bought || 0)}
                          </td>
                          <td className="p-3 text-right">
                            {formatLastLpgPurchase(customer.latest_lpg_purchase_date)}
                          </td>
                          <td className="p-3 text-right">
                            {customer.created_at ? formatDateLocale(customer.created_at) : "-"}
                          </td>
                        </tr>
                      ))}
                      {pagedCustomers.length === 0 && (
                        <tr>
                          <td colSpan={6} className="text-center py-8 text-slate-400">
                            No customers found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {sortedCustomers.length > pageSize && (
                <div className="flex items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
                  <button
                    type="button"
                    onClick={() => setCustomerPage((prev) => Math.max(prev - 1, 1))}
                    disabled={customerPage <= 1}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <div>
                    Page {customerPage} of {customerTotalPages}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomerPage((prev) => Math.min(prev + 1, customerTotalPages))}
                    disabled={customerPage >= customerTotalPages}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        {mobileDetail && (
          <ResponsiveDetailModal
            title={mobileDetail.title}
            onClose={() => setMobileDetail(null)}
            details={mobileDetail.details}
            footer={mobileDetail.footer}
          />
        )}

        {isAdministrator && (
        <Modal
            open={!!deleteTarget}
            title="Delete Sale"
            onClose={() => setDeleteTarget(null)}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={confirmDelete}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
                >
                  Confirm Delete
                </button>
              </>
            }
          >
            <p className="text-sm text-slate-600">
              Permanently delete this sale for{" "}
              <strong>{deleteTarget?.customer_name}</strong>? Stock will be
              restored and all payment records will be removed.
            </p>
          </Modal>
        )}

        {isAdministrator && (
        <Modal
            open={!!paymentEditTarget}
            title="Override Payment"
            onClose={() => setPaymentEditTarget(null)}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setPaymentEditTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handlePaymentOverride}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
                >
                  {saving ? "Saving..." : "Save Payment"}
                </button>
              </>
            }
          >
            <div className="space-y-3">
              <label className="block text-xs font-bold uppercase text-slate-500">
                Payment Amount
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="w-full text-sm p-3 border border-slate-200 rounded-xl"
              />
            </div>
          </Modal>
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
                  disabled={saving}
                  onClick={confirmExpenseDelete}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
                >
                  Confirm Delete
                </button>
              </>
            }
          >
            <p className="text-sm text-slate-600">
              Delete <strong>{expenseDeleteTarget?.expenses}</strong> expense of{" "}
              <strong>{formatCurrency(expenseDeleteTarget?.amount)}</strong>?
            </p>
          </Modal>
        )}

        {isAdministrator && paymentDeleteTarget && (
        <Modal
            open={true}
            title="Delete Payment"
            onClose={() => setPaymentDeleteTarget(null)}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setPaymentDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={confirmPaymentDelete}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
                >
                  Confirm Delete
                </button>
              </>
            }
          >
            <p className="text-sm text-slate-600">
              Delete this payment record for <strong>{paymentDeleteTarget?.customer_name}</strong>? The sale itself will remain unchanged and remaining credit will be recalculated.
            </p>
          </Modal>
        )}

        {customerDetailTarget && (
          <Modal
            open={true}
            title="Customer Details"
            onClose={() => setCustomerDetailTarget(null)}
            footer={isAdministrator ? (
              <>
                <button
                  type="button"
                  onClick={() => setCustomerDetailTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => openCustomerEditor(customerDetailTarget)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-white text-sm font-bold"
                >
                  Edit Customer
                </button>
              </>
            ) : null}
          >
            <dl className="space-y-3 text-sm">
              <div><dt className="text-xs font-bold uppercase text-slate-400">Name</dt><dd className="font-semibold">{customerDetailTarget.name || "-"}</dd></div>
              <div><dt className="text-xs font-bold uppercase text-slate-400">Location</dt><dd>{customerDetailTarget.location || "-"}</dd></div>
              <div><dt className="text-xs font-bold uppercase text-slate-400">Phone Number</dt><dd>{customerDetailTarget.phone_number || "-"}</dd></div>
            </dl>
          </Modal>
        )}

        {customerEditTarget && (
          <Modal
            open={true}
            title="Edit Customer"
            onClose={() => setCustomerEditTarget(null)}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setCustomerEditTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={saveCustomerEdit}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
                >
                  {saving ? "Saving..." : "Save Customer"}
                </button>
              </>
            }
          >
            <div className="space-y-4">
              <label className="block text-xs font-bold uppercase text-slate-500">
                <span className="mb-1 block">Customer Name</span>
                <input
                  value={customerEditForm.name}
                  onChange={(e) => setCustomerEditForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                />
              </label>

              {!customerEditTarget.province_code && customerEditForm.location && (
                <p className="text-sm text-slate-600"><strong>Current location:</strong> {customerEditForm.location}</p>
              )}

              <LocationSelect
                value={{
                  provinceCode: customerEditForm.provinceCode,
                  municipalityCode: customerEditForm.municipalityCode,
                  barangayCode: customerEditForm.barangayCode,
                }}
                onChange={(next) => setCustomerEditForm((prev) => ({
                  ...prev,
                  provinceCode: next.provinceCode || "",
                  municipalityCode: next.municipalityCode || "",
                }))}
              />

              <label className="block text-xs font-bold uppercase text-slate-500">
                <span className="mb-1 block">Phone Number</span>
                <input
                  value={customerEditForm.phoneNumber}
                  onChange={(e) => setCustomerEditForm((prev) => ({ ...prev, phoneNumber: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                />
              </label>
            </div>
          </Modal>
        )}

        <RecordSaleModal
          open={saleModalOpen}
          onClose={() => setSaleModalOpen(false)}
          onSuccess={loadData}
        />
        <RecordExpenseModal
          open={expenseModalOpen}
          onClose={closeExpenseModal}
          editingExpense={expenseEditTarget}
          onSuccess={() => {
            loadData();
            loadExpenses();
          }}
        />
        {downloadModalOpen && (
          <DownloadSalesLogModal onClose={() => setDownloadModalOpen(false)} />
        )}
      </div>
    </div>
  );
}
