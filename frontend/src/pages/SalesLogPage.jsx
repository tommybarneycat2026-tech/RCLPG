import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatCurrency } from "../api/client";
import { formatDateISO, formatDateLocale, manilaDaysAgo, parseBusinessDate, todayInManila } from "../utils/dates";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { PageSkeleton } from "../components/ui/skeletons";
import { ButtonLabel, PaginationButton } from "../components/ui/ButtonSpinner";
import SaleForm from "../components/SaleForm";
import RecordSaleModal from "../components/RecordSaleModal";
import RecordExpenseModal from "../components/RecordExpenseModal";
import DownloadSalesLogModal from "../components/DownloadSalesLogModal";
import DownloadPeriodModal from "../components/DownloadPeriodModal";
import DownloadCustomerListModal from "../components/DownloadCustomerListModal";
import Modal from "../components/Modal";
import ResponsiveDetailModal from "../components/ResponsiveDetailModal";
import { subscribeRealtime } from "../utils/realtime";
import { getSalesEntrySummary } from "../utils/salesTable";
import useIsMobile from "../hooks/useIsMobile";
import useDebounce from "../hooks/useDebounce";
import UtilitySalesView from "../components/UtilitySalesView";
import CustomerPurchaseInsights from "../components/CustomerPurchaseInsights";
import LocationSelect from "../components/LocationSelect";
import { modalLabelClass, modalFieldClass, modalSecondaryButtonClass, modalSuccessButtonClass } from "../components/formStyles";
import DetailGrid, { detailDeleteButtonClass, detailEditButtonClass } from "../components/DetailGrid";
import { formatWeightLabel } from "../utils/weightClass";

function formatLastLpgPurchase(dateValue) {
  if (!dateValue) return "-";
  const daysSince = manilaDaysAgo(dateValue) ?? 0;
  const formattedDate = formatDateLocale(dateValue);
  if (daysSince === 0) return `${formattedDate} · Today`;
  return `${formattedDate} (${daysSince} ${daysSince === 1 ? "day" : "days"} ago)`;
}

export default function SalesLogPage() {
  const { showToast } = useToast();
  const { isAdministrator, hasAllBranchAccess, branches, selectedBranchId } = useAuth();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerTypes, setCustomerTypes] = useState([]);
  const [dateFilter, setDateFilter] = useState("");
  const [salesSearchInput, setSalesSearchInput] = useState("");
  const salesSearchFilter = useDebounce(salesSearchInput, 400);
  const [paymentType, setPaymentType] = useState("all");
  const [salesPagination, setSalesPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [selectedSaleId, setSelectedSaleId] = useState(null);
  const [saleOverrideTarget, setSaleOverrideTarget] = useState(null);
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
  const [expenseSearchInput, setExpenseSearchInput] = useState("");
  const expenseSearchFilter = useDebounce(expenseSearchInput, 300);
  const [expensePage, setExpensePage] = useState(1);
  const [expensePagination, setExpensePagination] = useState({ page: 1, totalPages: 1 });
  const [expensesLoading, setExpensesLoading] = useState(false);
  const [expenseDownloadOpen, setExpenseDownloadOpen] = useState(false);
  const [customerDownloadOpen, setCustomerDownloadOpen] = useState(false);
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
    customer_type_id: "",
  });
  const [customerTypeFilter, setCustomerTypeFilter] = useState("");
  // Admin-only Customer List branch filter; "" means all branches.
  const [customerBranchFilter, setCustomerBranchFilter] = useState(
    () => (selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : ""),
  );
  const [customerLocationFilter, setCustomerLocationFilter] = useState({
    provinceCode: "",
    municipalityCode: "",
    barangayCode: "",
  });
  const [customerPurchaseFilter, setCustomerPurchaseFilter] = useState("all");
  const [customerFilterProvinces, setCustomerFilterProvinces] = useState([]);
  const [customerFilterMunicipalities, setCustomerFilterMunicipalities] = useState([]);
  const [customerFilterBarangays, setCustomerFilterBarangays] = useState([]);
  const [customerAddOpen, setCustomerAddOpen] = useState(false);
  const [customerAddForm, setCustomerAddForm] = useState({
    name: "",
    location: "",
    phoneNumber: "",
    customer_type_id: "",
    branchId: "",
    provinceCode: "",
    municipalityCode: "",
    barangayCode: "",
  });
  const isMobile = useIsMobile();
  const pageSize = 10;

  const [searchParams] = useSearchParams();
  const viewParam = searchParams.get("view");
  const activeView = ["sales", "utilities", "customers", "expenses"].includes(viewParam) ? viewParam : "sales";
  // Administrators and "All Branches" staff see the Branch column when viewing All Branches.
  const showPurchaseInsightsBranches = (isAdministrator || hasAllBranchAccess)
    && (!selectedBranchId || selectedBranchId === "all")
    && (branches?.length || 0) > 1;

  const selectedSale = sales.find((s) => s.sale_id === selectedSaleId);
  const overrideSale = saleOverrideTarget
    ? sales.find((s) => s.sale_id === saleOverrideTarget.sale_id) || saleOverrideTarget
    : null;

  const filteredSales = useMemo(() => {
    return sales.filter((sale) => {
      return !dateFilter
        || formatDateISO(sale.log_date || sale.date_created || sale.date_paid) === dateFilter;
    });
  }, [sales, dateFilter]);

  const sortedSales = useMemo(() => {
    const field = sortConfig.field;
    if (!field) return filteredSales;

    const mapped = filteredSales.map((sale) => {
      const isPayment = sale.entry_type === "payment";
      const logDate = parseBusinessDate(sale.log_date || sale.date_created || sale.date_paid) ?? new Date(0);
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
            case "branch":
              return sale.branch_name || "";
            case "qty":
              return Number(sale.sale_quantity || 0);
            case "unit_price":
              return Number(sale.unit_price || 0);
            case "total_billing":
              return Number(isPayment ? sale.balance_paid || 0 : sale.total_amount || 0);
            case "balance_paid":
              return Number(sale.balance_paid || 0);
            case "customer_type":
              return sale.customer_type_name || "";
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

  const totalPages = Math.max(1, salesPagination.totalPages || 1);
  const pagedSales = sortedSales;

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  useEffect(() => {
    setPage(1);
  }, [dateFilter, salesSearchFilter, paymentType]);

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
      const params = { limit: String(pageSize), page: String(page), paymentType };
      if (salesSearchFilter) params.search = salesSearchFilter;
      if (dateFilter) params.dateFilter = dateFilter;

      const customerParams = { includeArchived: String(showArchivedCustomers) };
      if (selectedBranchId && selectedBranchId !== "all") customerParams.branchId = selectedBranchId;

      const [salesRes, productsRes, customersRes] = await Promise.all([
        api.getSales(params),
        api.getProducts({ allInstances: "true" }),
        api.getCustomers(customerParams),
      ]);
      setSales(salesRes.data || []);
      setSalesPagination(salesRes.pagination || { page: 1, totalPages: 1, total: 0 });
      setProducts(productsRes.data);
      setCustomers(customersRes.data);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [page, dateFilter, salesSearchFilter, paymentType, showToast, showArchivedCustomers, customerTypeFilter, selectedBranchId]);

  const loadExpenses = useCallback(async () => {
    try {
      setExpensesLoading(true);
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
    } finally {
      setExpensesLoading(false);
    }
  }, [expenseEndDate, expenseSingleDate, expenseFilter, expensePage, expenseStartDate, expenseBranchFilter, expenseCategoryFilter, showToast]);

  // Period and Branch come from the download modal; the Expense filter carries over from the page.
  const downloadExpenses = (modalParams) => {
    const params = { ...modalParams, format: "pdf" };
    if (expenseCategoryFilter !== "all") params.expense = expenseCategoryFilter;
    return api.downloadExpenseLog(params);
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

  const handleOverride = async (payload) => {
    if (!overrideSale) return;
    try {
      setSaving(true);
      await api.updateSale(overrideSale.sale_id, payload);
      showToast("Ledger Corrected", "Transaction updated successfully.");
      setSaleOverrideTarget(null);
      setSelectedSaleId(null);
      setMobileDetail(null);
      await loadData();
    } catch (err) {
      showToast("Update Failed", err.message, "error");
    } finally {
      setSaleOverrideTarget(null);
      setSelectedSaleId(null);
      setMobileDetail(null);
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
      setSelectedSaleId(null);
      setMobileDetail(null);
      await loadData();
    } catch (err) {
      showToast("Update Failed", err.message, "error");
    } finally {
      setPaymentEditTarget(null);
      setPaymentAmount("");
      setSelectedSaleId(null);
      setMobileDetail(null);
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
      title: isPayment ? "Credit Payment Details" : "Sales Transaction Details",
      details: [
        { label: "Customer", value: sale.customer_name },
        { label: "Customer Type", value: sale.customer_type_name || "-" },
        { label: "Product", value: `${sale.brand} - ${formatWeightLabel(sale.weight_class)} - ${sale.product_status}` },
        { label: "Type", value: entrySummary.typeLabel },
        { label: "Branch", value: sale.branch_name || "-" },
        { label: "Quantity", value: isPayment ? "—" : sale.sale_quantity },
        { label: "Unit Price", value: isPayment ? "—" : formatCurrency(sale.unit_price) },
        { label: "Total Billing", value: isPayment ? formatCurrency(sale.balance_paid || 0) : formatCurrency(sale.total_amount) },
        { label: "Balance Paid", value: entrySummary.balancePaidLabel },
        { label: "Date", value: formatDateLocale(sale.log_date || sale.date_created || sale.date_paid) },
      ],
      footer: isAdministrator ? (
        <>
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
            className={detailDeleteButtonClass}
          >
            Delete
          </button>
          {!isPayment ? (
            <button
              type="button"
              onClick={() => {
                setMobileDetail(null);
                setSaleOverrideTarget(sale);
              }}
              className={detailEditButtonClass}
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
              className={detailEditButtonClass}
            >
              Override
            </button>
          )}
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

    const getDaysSincePurchase = (dateValue) => {
      if (!dateValue) return null;
      return manilaDaysAgo(dateValue);
    };

    return customers.filter((customer) => {
      const matchesSearch = !search || [customer.name, customer.location, customer.phone_number]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
      const matchesType = !customerTypeFilter
        || customer.customer_type_id === customerTypeFilter;
      const matchesBranch = !isAdministrator || !customerBranchFilter
        || customer.branch_id === customerBranchFilter;

      const matchesLocation = (!customerLocationFilter.provinceCode || customer.province_code === customerLocationFilter.provinceCode)
        && (!customerLocationFilter.municipalityCode || customer.municipality_code === customerLocationFilter.municipalityCode)
        && (!customerLocationFilter.barangayCode || customer.barangay_code === customerLocationFilter.barangayCode);

      const daysSincePurchase = getDaysSincePurchase(customer.latest_lpg_purchase_date);
      const matchesPurchase = customerPurchaseFilter === "all"
        || (daysSincePurchase !== null && (
          (customerPurchaseFilter === "19_below" && daysSincePurchase <= 19)
          || (customerPurchaseFilter === "20_24" && daysSincePurchase >= 20 && daysSincePurchase <= 24)
          || (customerPurchaseFilter === "25_28" && daysSincePurchase >= 25 && daysSincePurchase <= 28)
          || (customerPurchaseFilter === "29_30" && daysSincePurchase >= 29 && daysSincePurchase <= 30)
          || (customerPurchaseFilter === "25_30" && daysSincePurchase >= 25 && daysSincePurchase <= 30)
        ));

      return matchesSearch && matchesType && matchesBranch && matchesLocation && matchesPurchase;
    });
  }, [customers, customerSearchFilter, customerTypeFilter, customerBranchFilter, isAdministrator, customerLocationFilter, customerPurchaseFilter]);

  const sortedCustomers = useMemo(() => {
    const field = customerSort.field;
    const direction = customerSort.direction;

    return [...filteredCustomers].sort((left, right) => {
      let leftValue;
      let rightValue;

      if (field === "created_at") {
        leftValue = left.created_at ? (parseBusinessDate(left.created_at)?.getTime() ?? null) : null;
        rightValue = right.created_at ? (parseBusinessDate(right.created_at)?.getTime() ?? null) : null;
      } else if (field === "latest_lpg_purchase_date") {
        leftValue = left.latest_lpg_purchase_date
          ? (parseBusinessDate(left.latest_lpg_purchase_date)?.getTime() ?? null)
          : null;
        rightValue = right.latest_lpg_purchase_date
          ? (parseBusinessDate(right.latest_lpg_purchase_date)?.getTime() ?? null)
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
  }, [customerSearchFilter, showArchivedCustomers, customerTypeFilter, customerBranchFilter, customerLocationFilter, customerPurchaseFilter]);

  // Keep the admin Customer List branch filter in step with the header branch switcher.
  useEffect(() => {
    setCustomerBranchFilter(selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : "");
  }, [selectedBranchId]);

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
      customer_type_id: customer.customer_type_id || "",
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

  useEffect(() => {
    const loadCustomerTypes = async () => {
      try {
        const res = await api.getCustomerTypes();
        setCustomerTypes(res.data || []);
      } catch (err) {
        showToast("Failed to load customer types", err.message, "error");
      }
    };

    loadCustomerTypes();
  }, [showToast]);

  useEffect(() => {
    const customerParams = {
      includeArchived: String(showArchivedCustomers),
      limit: "100",
    };
    if (customerTypeFilter) customerParams.customerTypeId = customerTypeFilter;
    if (isAdministrator) {
      customerParams.branchId = customerBranchFilter || "all";
    } else if (selectedBranchId && selectedBranchId !== "all") {
      customerParams.branchId = selectedBranchId;
    }

    api.getCustomers(customerParams)
      .then((res) => {
        setCustomers(res.data || []);
      })
      .catch((err) => {
        showToast("Failed to load customers", err.message, "error");
      });
  }, [showArchivedCustomers, customerTypeFilter, customerBranchFilter, isAdministrator, selectedBranchId, showToast]);

  useEffect(() => {
    let active = true;
    api.getProvinces()
      .then((data) => { if (active) setCustomerFilterProvinces(data || []); })
      .catch(() => { if (active) setCustomerFilterProvinces([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!customerLocationFilter.provinceCode) {
      setCustomerFilterMunicipalities([]);
      setCustomerFilterBarangays([]);
      return undefined;
    }
    api.getMunicipalities(customerLocationFilter.provinceCode)
      .then((data) => { if (active) setCustomerFilterMunicipalities(data || []); })
      .catch(() => { if (active) setCustomerFilterMunicipalities([]); });
    setCustomerFilterBarangays([]);
    return () => { active = false; };
  }, [customerLocationFilter.provinceCode]);

  useEffect(() => {
    let active = true;
    if (!customerLocationFilter.municipalityCode) {
      setCustomerFilterBarangays([]);
      return undefined;
    }
    api.getBarangays(customerLocationFilter.municipalityCode)
      .then((data) => { if (active) setCustomerFilterBarangays(data || []); })
      .catch(() => { if (active) setCustomerFilterBarangays([]); });
    return () => { active = false; };
  }, [customerLocationFilter.municipalityCode]);

  const filteredExpenses = useMemo(() => {
    const search = expenseSearchFilter.trim().toLowerCase();
    if (!search) return expenses;

    return expenses.filter((expense) =>
      [expense.expenses, expense.branch_name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search)),
    );
  }, [expenses, expenseSearchFilter]);

  const saveCustomerAdd = async () => {
    if (!customerAddForm.name.trim()) {
      showToast("Invalid Name", "Customer name is required.", "error");
      return;
    }
    if (!customerAddForm.customer_type_id) {
      showToast("Invalid Type", "Customer type is required.", "error");
      return;
    }

    const hasAnyLocationCode = customerAddForm.provinceCode || customerAddForm.municipalityCode || customerAddForm.barangayCode;
    if (hasAnyLocationCode && (!customerAddForm.provinceCode || !customerAddForm.municipalityCode || !customerAddForm.barangayCode)) {
      showToast("Invalid Location", "Province, city / municipality, and barangay are all required.", "error");
      return;
    }

    const branchId = isAdministrator
      ? customerAddForm.branchId
      : (selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : "");
    if (!branchId) {
      showToast("Invalid Branch", "Select a branch before adding the customer.", "error");
      return;
    }

    try {
      setSaving(true);
      await api.createCustomer({
        name: customerAddForm.name,
        phoneNumber: customerAddForm.phoneNumber,
        customer_type_id: customerAddForm.customer_type_id,
        branchId,
        provinceCode: customerAddForm.provinceCode,
        municipalityCode: customerAddForm.municipalityCode,
        barangayCode: customerAddForm.barangayCode,
        location: customerAddForm.location,
      });
      showToast("Customer Added", "Customer created successfully.");
      setCustomerAddOpen(false);
      setCustomerAddForm({
        name: "",
        location: "",
        phoneNumber: "",
        customer_type_id: "",
        branchId: "",
        provinceCode: "",
        municipalityCode: "",
        barangayCode: "",
      });
      await loadData();
    } catch (err) {
      showToast("Add Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading && !sales.length) return <PageSkeleton label="Loading sales log" />;

  return (
    <div className="space-y-6">
      <div className={activeView === "customers" ? "" : "bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-5"}>
        {activeView === "sales" && (
          <>
            <div className="border-b border-slate-100 pb-4 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Customer & Sales Log</h2>
                  <p className="text-xs text-slate-400">
                    {salesPagination.total} {salesPagination.total === 1 ? "transaction" : "transactions"} total
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  {(isAdministrator || hasAllBranchAccess) && (
                    <button
                      type="button"
                      onClick={() => setDownloadModalOpen(true)}
                      className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50 sm:w-auto"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7M3 7l9 7 9-7M4 11h16" />
                      </svg>
                      Download PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSaleModalOpen(true)}
                    className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 sm:w-auto"
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                      <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                    </svg>
                    Record Sale
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 lg:items-end">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Payment Type</span>
                  <select
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  >
                    <option value="all">All</option>
                    <option value="fully_paid">Fully Paid</option>
                    <option value="credit">Credit</option>
                    <option value="credit_payment">Credit Payment</option>
                  </select>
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
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block">Search</span>
                  <input
                    type="text"
                    value={salesSearchInput}
                    onChange={(e) => setSalesSearchInput(e.target.value)}
                    placeholder="Search by customer or product"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  />
                </label>
              </div>

              {(salesSearchInput || paymentType !== "all" || dateFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSalesSearchInput("");
                    setPaymentType("all");
                    setDateFilter("");
                    setPage(1);
                  }}
                  className="w-full self-start whitespace-nowrap text-xs font-bold text-red-600 hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            {activeView === "sales" && (
              <>
                {isMobile ? (
                  <div className={`-mx-4 sm:-mx-6 !mt-0 divide-y divide-slate-200 border-t border-slate-200 ${totalPages > 1 ? "" : "-mb-4 sm:-mb-6 overflow-hidden rounded-b-xl"}`}>
                    {pagedSales.map((sale) => {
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
                    {pagedSales.length === 0 && (
                      <p className="p-4 text-center text-sm text-slate-400">
                        No transactions found.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className={`-mx-4 sm:-mx-6 !mt-0 overflow-x-auto ${totalPages > 1 ? "" : "-mb-4 sm:-mb-6 rounded-b-xl"}`}>
                    <table className="w-full min-w-[1100px] text-left text-xs sm:text-sm whitespace-nowrap">
                      <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                        <tr>
                          {[
                            { key: "log_date", label: "Log Date", align: "text-left" },
                            { key: "product", label: "Product", align: "text-left" },
                            { key: "customer", label: "Customer", align: "text-left" },
                            { key: "type", label: "Entry Type", align: "text-left" },
                            { key: "branch", label: "Branch", align: "text-left" },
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
                              onClick={() => openSaleDetails(sale)}
                              className={
                                selectedSaleId === sale.sale_id
                                  ? "cursor-pointer bg-red-50"
                                  : "cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
                              }
                            >
                              <td className="p-3">
                                {formatDateLocale(sale.log_date || sale.date_created || sale.date_paid)}
                              </td>
                              <td className="p-3">
                                  {formatWeightLabel(sale.weight_class)} - {sale.brand}
                              </td>
                              <td className="p-3 font-bold text-slate-800 ">
                                {sale.customer_name}
                              </td>
                              <td className="p-3">
                                {entrySummary.typeLabel}
                              </td>
                              <td className="p-3">
                                {sale.branch_name || "-"}
                              </td>
                              <td className="p-3 text-center font-bold">
                                {isPayment ? " " : sale.sale_quantity}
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
                            </tr>
                          );
                        })}
                        {pagedSales.length === 0 && (
                          <tr>
                            <td
                              colSpan={10}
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

                {totalPages > 1 && (
                  <div className="-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 rounded-b-xl flex items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 !mt-0">
                    <PaginationButton
                      loading={loading}
                      onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
                      disabled={page <= 1}
                      className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
                    >
                      Previous
                    </PaginationButton>
                    <div className="whitespace-nowrap">
                      Page {page} of {totalPages}
                    </div>
                    <PaginationButton
                      loading={loading}
                      onClick={() => setPage((prev) => Math.min(prev + 1, totalPages))}
                      disabled={page >= totalPages}
                      className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
                    >
                      Next
                    </PaginationButton>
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
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                {(isAdministrator || hasAllBranchAccess) && (
                  <button
                    type="button"
                    onClick={() => setExpenseDownloadOpen(true)}
                    className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50 sm:w-auto"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7M3 7l9 7 9-7M4 11h16" />
                    </svg>
                    Download PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setExpenseEditTarget(null);
                    setExpenseModalOpen(true);
                  }}
                  className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 sm:w-auto"
                >
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                  </svg>
                  Add Expense
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end sm:justify-end">
              <label className="text-[11px]  uppercase tracking-wider text-slate-500">
                <span className="mb-1 block font-bold">Period</span>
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
                <label className="text-[11px] uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block font-bold">Date</span>
                  <input
                    type="date"
                    value={expenseSingleDate}
                    onChange={(e) => setExpenseSingleDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  />
                </label>
              )}

              {expenseFilter === "custom" && (
                <>
                  <label className="text-[11px] uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block font-bold">Start Date</span>
                    <input
                      type="date"
                      value={expenseStartDate}
                      onChange={(e) => setExpenseStartDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                    />
                  </label>
                  <label className="text-[11px] uppercase tracking-wider text-slate-500">
                    <span className="mb-1 block font-bold">End Date</span>
                    <input
                      type="date"
                      value={expenseEndDate}
                      onChange={(e) => setExpenseEndDate(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                    />
                  </label>
                </>
              )}

              {isAdministrator && (
                <label className="text-[11px] uppercase tracking-wider text-slate-500">
                  <span className="mb-1 block font-bold">Branch</span>
                  <select
                    value={expenseBranchFilter}
                    onChange={(e) => setExpenseBranchFilter(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                  >
                    <option value="all">All Branches</option>
                    {branches.map((branch) => (
                      <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>
                    ))}
                  </select>
                </label>
              )}

              <label className="text-[11px] uppercase tracking-wider text-slate-500">
                <span className="mb-1 block font-bold">Expense</span>
                <select
                  value={expenseCategoryFilter}
                  onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                >
                  <option value="all">All Expenses</option>
                  {expenseNames.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>

              <label className="text-[11px] uppercase tracking-wider text-slate-500">
                <span className="mb-1 block font-bold">Search Expense</span>
                <input
                  type="text"
                  value={expenseSearchInput}
                  onChange={(e) => setExpenseSearchInput(e.target.value)}
                  placeholder="Search expense or branch"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
                />
              </label>
            </div>

            {isMobile ? (
              <div className={`-mx-4 sm:-mx-6 divide-y divide-slate-200 border-t border-slate-200 ${expensePagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 overflow-hidden rounded-b-xl"}`}>
                {filteredExpenses.map((expense) => (
                  <button
                    key={expense.expenses_id}
                    type="button"
                    onClick={() => setExpenseDetailTarget(expense)}
                    className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50 sm:px-6"
                  >
                    <div className="grid grid-cols-2 gap-1">
                      <div>
                      <p className="font-bold text-slate-800">{expense.expenses || "Expense"}</p>
                      <p className="mt-1 text-sm font-semibold text-red-600">{formatCurrency(expense.amount)}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {expense.date ? formatDateLocale(expense.date) : "-"}
                      </p>
                      </div>
                      <div className="text-right">
                        <p className="mt-1 text-md font-bold text-green-600">{expense.branch_name || "-"}</p>
                      </div>
                    </div>
                  </button>
                ))}
                {filteredExpenses.length === 0 && (
                  <p className="p-4 text-center text-sm text-slate-400">
                    No expenses found.
                  </p>
                )}
              </div>
            ) : (
              <div className={`-mx-4 sm:-mx-6 overflow-x-auto ${expensePagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 rounded-b-xl"}`}>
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
                    {filteredExpenses.map((expense) => (
                      <tr
                        key={expense.expenses_id}
                        onClick={() => setExpenseDetailTarget(expense)}
                        className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80"
                      >
                        <td className="p-3 font-bold text-slate-800">{expense.expenses || "-"}</td>
                        <td className="p-3 font-bold text-green-600">{expense.branch_name || "-"}</td>
                        <td className="p-3 text-right font-bold text-red-600">{formatCurrency(expense.amount)}</td>
                        <td className="p-3 text-right">
                          {expense.date ? formatDateLocale(expense.date) : "-"}
                        </td>
                      </tr>
                    ))}
                    {filteredExpenses.length === 0 && (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-slate-400">
                          No expenses found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {expensePagination.totalPages > 1 && (
              <div className={`-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 rounded-b-xl flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:gap-3 sm:px-6 !mt-0`}>
                <PaginationButton
                  loading={expensesLoading}
                  onClick={() => setExpensePage((prev) => Math.max(prev - 1, 1))}
                  disabled={expensePage <= 1}
                  className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 disabled:opacity-50 sm:px-3"
                >
                  Previous
                </PaginationButton>
                <div className="whitespace-nowrap">Page {expensePagination.page} of {expensePagination.totalPages}</div>
                <PaginationButton
                  loading={expensesLoading}
                  onClick={() => setExpensePage((prev) => Math.min(prev + 1, expensePagination.totalPages))}
                  disabled={expensePage >= expensePagination.totalPages}
                  className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 disabled:opacity-50 sm:px-3"
                >
                  Next
                </PaginationButton>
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

            <section className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-4 ">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Customer List</h2>
                  <p className="text-xs text-slate-400">
                    {customers.length} {customers.length === 1 ? "customer" : "customers"} total
                  </p>
                </div>

                <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
                  {(isAdministrator || hasAllBranchAccess) && (
                    <button
                      type="button"
                      onClick={() => setCustomerDownloadOpen(true)}
                      className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50 sm:w-auto"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7M3 7l9 7 9-7M4 11h16" />
                      </svg>
                      Download PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCustomerAddOpen(true)}
                    className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 sm:w-auto"
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                      <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                    </svg>
                    Add Customer
                  </button>
                </div>
              </div>

              {isMobile ? (
                <>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-3">
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Province</span><select value={customerLocationFilter.provinceCode} onChange={(e) => setCustomerLocationFilter({ provinceCode: e.target.value, municipalityCode: "", barangayCode: "" })} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="">Select Province</option>{customerFilterProvinces.map((province) => (<option key={province.code} value={province.code}>{province.name}</option>))}</select></label>
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">City / Municipality</span><select value={customerLocationFilter.municipalityCode} disabled={!customerLocationFilter.provinceCode} onChange={(e) => setCustomerLocationFilter((previous) => ({ ...previous, municipalityCode: e.target.value, barangayCode: "" }))} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case disabled:bg-slate-100 disabled:text-slate-400"><option value="">Select City / Municipality</option>{customerFilterMunicipalities.map((municipality) => (<option key={municipality.code} value={municipality.code}>{municipality.name}</option>))}</select></label>
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Barangay</span><select value={customerLocationFilter.barangayCode} disabled={!customerLocationFilter.municipalityCode} onChange={(e) => setCustomerLocationFilter((previous) => ({ ...previous, barangayCode: e.target.value }))} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case disabled:bg-slate-100 disabled:text-slate-400"><option value="">Select Barangay</option>{customerFilterBarangays.map((barangay) => (<option key={barangay.code} value={barangay.code}>{barangay.name}{barangay.sub_municipality ? ` (${barangay.sub_municipality})` : ""}</option>))}</select></label>
                    {isAdministrator ? (<label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Branch</span><select value={customerBranchFilter} onChange={(e) => setCustomerBranchFilter(e.target.value)} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="">All Branches</option>{branches.map((branch) => (<option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>))}</select></label>) : (<label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Type</span><select value={customerTypeFilter} onChange={(e) => setCustomerTypeFilter(e.target.value)} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="">All Types</option>{customerTypes.map((type) => (<option key={type.customer_type_id} value={type.customer_type_id}>{type.name}</option>))}</select></label>)}
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Last LPG Purchase</span><select value={customerPurchaseFilter} onChange={(e) => setCustomerPurchaseFilter(e.target.value)} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="all">All</option><option value="19_below">19 days below</option><option value="20_24">20-24 days</option><option value="25_28">25-28 days</option><option value="29_30">29-30 days</option><option value="25_30">25-30 days</option></select></label>
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="inline-flex w-fit items-center rounded-xl bg-slate-100 p-1"><button type="button" onClick={() => setShowArchivedCustomers(false)} className={`rounded-lg px-3 py-2 text-xs font-bold ${!showArchivedCustomers ? "bg-red-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Active</button><button type="button" onClick={() => setShowArchivedCustomers(true)} className={`rounded-lg px-3 py-2 text-xs font-bold ${showArchivedCustomers ? "bg-red-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Archived</button></div>
                    <div className="flex w-full flex-col gap-3"><label className="w-full text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Search Customer</span><input type="text" value={customerSearchInput} onChange={(e) => setCustomerSearchInput(e.target.value)} placeholder="Search by name, location, or phone" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>{(customerLocationFilter.provinceCode || customerLocationFilter.municipalityCode || customerLocationFilter.barangayCode || customerTypeFilter || (isAdministrator && customerBranchFilter) || customerPurchaseFilter !== "all") && (<button type="button" onClick={() => { setCustomerLocationFilter({ provinceCode: "", municipalityCode: "", barangayCode: "" }); setCustomerTypeFilter(""); setCustomerBranchFilter(""); setCustomerPurchaseFilter("all"); setCustomerPage(1); }} className="self-start whitespace-nowrap text-xs font-bold text-red-600 hover:underline">Clear filters</button>)}</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Province</span><select value={customerLocationFilter.provinceCode} onChange={(e) => setCustomerLocationFilter({ provinceCode: e.target.value, municipalityCode: "", barangayCode: "" })} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="">Select Province</option>{customerFilterProvinces.map((province) => (<option key={province.code} value={province.code}>{province.name}</option>))}</select></label>
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">City / Municipality</span><select value={customerLocationFilter.municipalityCode} disabled={!customerLocationFilter.provinceCode} onChange={(e) => setCustomerLocationFilter((previous) => ({ ...previous, municipalityCode: e.target.value, barangayCode: "" }))} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case disabled:bg-slate-100 disabled:text-slate-400"><option value="">Select City / Municipality</option>{customerFilterMunicipalities.map((municipality) => (<option key={municipality.code} value={municipality.code}>{municipality.name}</option>))}</select></label>
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Barangay</span><select value={customerLocationFilter.barangayCode} disabled={!customerLocationFilter.municipalityCode} onChange={(e) => setCustomerLocationFilter((previous) => ({ ...previous, barangayCode: e.target.value }))} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case disabled:bg-slate-100 disabled:text-slate-400"><option value="">Select Barangay</option>{customerFilterBarangays.map((barangay) => (<option key={barangay.code} value={barangay.code}>{barangay.name}{barangay.sub_municipality ? ` (${barangay.sub_municipality})` : ""}</option>))}</select></label>
                    {isAdministrator ? (<label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Branch</span><select value={customerBranchFilter} onChange={(e) => setCustomerBranchFilter(e.target.value)} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="">All Branches</option>{branches.map((branch) => (<option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>))}</select></label>) : (<label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Type</span><select value={customerTypeFilter} onChange={(e) => setCustomerTypeFilter(e.target.value)} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="">All Types</option>{customerTypes.map((type) => (<option key={type.customer_type_id} value={type.customer_type_id}>{type.name}</option>))}</select></label>)}
                    <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Last LPG Purchase</span><select value={customerPurchaseFilter} onChange={(e) => setCustomerPurchaseFilter(e.target.value)} className="w-full min-w-0 truncate rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"><option value="all">All</option><option value="19_below">19 days below</option><option value="20_24">20-24 days</option><option value="25_28">25-28 days</option><option value="29_30">29-30 days</option><option value="25_30">25-30 days</option></select></label>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="inline-flex w-fit items-center rounded-xl bg-slate-100 p-1"><button type="button" onClick={() => setShowArchivedCustomers(false)} className={`rounded-lg px-3 py-2 text-xs font-bold ${!showArchivedCustomers ? "bg-red-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Active</button><button type="button" onClick={() => setShowArchivedCustomers(true)} className={`rounded-lg px-3 py-2 text-xs font-bold ${showArchivedCustomers ? "bg-red-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Archived</button></div><div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center sm:justify-end"><label className="w-full text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:w-72"><span className="mb-1 block">Search Customer</span><input type="text" value={customerSearchInput} onChange={(e) => setCustomerSearchInput(e.target.value)} placeholder="Search by name, location, or phone" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>{(customerLocationFilter.provinceCode || customerLocationFilter.municipalityCode || customerLocationFilter.barangayCode || customerTypeFilter || (isAdministrator && customerBranchFilter) || customerPurchaseFilter !== "all") && (<button type="button" onClick={() => { setCustomerLocationFilter({ provinceCode: "", municipalityCode: "", barangayCode: "" }); setCustomerTypeFilter(""); setCustomerBranchFilter(""); setCustomerPurchaseFilter("all"); setCustomerPage(1); }} className="self-start whitespace-nowrap text-xs font-bold text-red-600 hover:underline sm:self-auto">Clear filters</button>)}</div></div>
                </>
              )}

              {isMobile ? (
                <>
                  <div className={`-mx-4 sm:-mx-5 divide-y divide-slate-200 border-t border-slate-200 ${sortedCustomers.length > pageSize ? "" : "-mb-4 sm:-mb-5 overflow-hidden rounded-b-xl"}`}>
                    {pagedCustomers.map((customer) => (
                      <button key={customer.customer_id || customer.name} type="button" onClick={() => openCustomerDetails(customer)} className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50 sm:px-5">
                        <p className="font-bold text-slate-800">{customer.name || "-"}</p>
                        <p className="mt-1 text-[11px] text-slate-500">Type: {customer.customer_type_name || "-"}</p>
                        <p className="mt-1 text-[11px] text-slate-500">Location: {customer.location || "-"}</p>
                        <p className="mt-1 text-[11px] text-slate-500">Branch: {customer.branch_name || "-"}</p>
                      </button>
                    ))}
                    {pagedCustomers.length === 0 && (<p className="p-4 text-center text-sm text-slate-400">No customers found.</p>)}
                  </div>
                </>
              ) : (
                <div className={`-mx-4 sm:-mx-5 overflow-x-auto ${sortedCustomers.length > pageSize ? "" : "-mb-4 sm:-mb-5 rounded-b-xl"}`}>
                  <table className="w-full min-w-[480px] text-left text-xs whitespace-nowrap">
                    <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
                      <tr>{[
                        { key: "name", label: "Name" },
                        { key: "customer_type_name", label: "Type" },
                        { key: "location", label: "Location" },
                        { key: "branch_name", label: "Branch", align: "text-left" },
                        { key: "total_lpg_bought", label: "LPG Count", align: "text-right" },
                        { key: "latest_lpg_purchase_date", label: "Last LPG Purchase", align: "text-right" },
                        { key: "created_at", label: "Date Added", align: "text-right" },
                      ].map((column) => (<th key={column.key} className={`p-3 cursor-pointer select-none ${column.align || "text-left"}`} onClick={() => handleCustomerSort(column.key)}><div className={`flex items-center gap-1 ${column.align === "text-right" ? "justify-end" : "justify-start"}`}>{column.label}{customerSort.field === column.key && (<span className="text-xs">{customerSort.direction === "asc" ? "▲" : "▼"}</span>)}</div></th>))}</tr>
                    </thead>
                    <tbody className="font-medium text-slate-600">
                      {pagedCustomers.map((customer) => (<tr key={customer.customer_id || customer.name} onClick={() => openCustomerDetails(customer)} className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors cursor-pointer"><td className="p-3 font-bold text-slate-800">{customer.name || "-"}</td><td class="p-3">{customer.customer_type_name || "-"}</td><td className="p-3">{customer.location || "-"}</td><td className="p-3">{customer.branch_name || "-"}</td><td className="p-3 text-right font-bold">{Number(customer.total_lpg_bought || 0)}</td><td className="p-3 text-right">{formatLastLpgPurchase(customer.latest_lpg_purchase_date)}</td><td className="p-3 text-right">{customer.created_at ? formatDateLocale(customer.created_at) : "-"}</td></tr>))}
                      {pagedCustomers.length === 0 && (<tr><td colSpan={7} className="text-center py-8 text-slate-400">No customers found.</td></tr>)}
                    </tbody>
                  </table>
                </div>
              )}

              {sortedCustomers.length > pageSize && (
                <div className="-mx-4 sm:-mx-5 -mb-4 sm:-mb-5 rounded-b-xl flex items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 sm:gap-3 sm:px-5 !mt-0">
                  <button
                    type="button"
                    onClick={() => setCustomerPage((prev) => Math.max(prev - 1, 1))}
                    disabled={customerPage <= 1}
                    className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
                  >
                  Previous
                </button>
                <div className="whitespace-nowrap">
                  Page {customerPage} of {customerTotalPages}
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerPage((prev) => Math.min(prev + 1, customerTotalPages))}
                  disabled={customerPage >= customerTotalPages}
                  className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
                >
                  Next
                </button>
              </div>
              )}
            </section>
          </>
        )}
      </div>

      {activeView === "sales" && (
        <>
          <RecordSaleModal

            open={saleModalOpen}
            onClose={() => setSaleModalOpen(false)}
            onSuccess={() => {
              setSaleModalOpen(false);
              loadData();
            }}
          />

          {downloadModalOpen && (
            <DownloadSalesLogModal
              open={downloadModalOpen}
              onClose={() => setDownloadModalOpen(false)}
              onSuccess={() => setDownloadModalOpen(false)}
            />
          )}
        </>
      )}

      {activeView === "customers" && customerDownloadOpen && (
        <DownloadCustomerListModal
          open={customerDownloadOpen}
          onClose={() => setCustomerDownloadOpen(false)}
          customerTypes={customerTypes}
          includeArchived={showArchivedCustomers}
          initialFilters={{
            customer: customerSearchInput,
            provinceCode: customerLocationFilter.provinceCode,
            municipalityCode: customerLocationFilter.municipalityCode,
            barangayCode: customerLocationFilter.barangayCode,
            customerTypeId: customerTypeFilter,
            branchId: isAdministrator ? (customerBranchFilter || "all") : "",
          }}
        />
      )}

      {activeView === "expenses" && (
        <>
          <RecordExpenseModal
            open={expenseModalOpen}
            onClose={closeExpenseModal}
            onSuccess={() => {
              closeExpenseModal();
              loadExpenses();
            }}
            initialValues={expenseEditTarget ? {
              ...expenseEditTarget,
              date: expenseEditTarget.date ? formatDateISO(expenseEditTarget.date) : "",
            } : null}
          />

          {expenseDownloadOpen && (
            <DownloadPeriodModal
              open={expenseDownloadOpen}
              onClose={() => setExpenseDownloadOpen(false)}
              onDownload={downloadExpenses}
              title="Download Expenses"
              description="Export the Expenses List to PDF for the selected branch and period. The Expense filter on this page is also applied."
              initialBranchId={expenseBranchFilter}
              successTitle="Report Ready"
              successMessage="Expenses downloaded successfully."
              idPrefix="download-expenses"
            />
          )}
        </>
      )}

      {mobileDetail && (
        <Modal
          open={true}
          title={mobileDetail.title}
          onClose={() => setMobileDetail(null)}
          size="lg"
          compact
        >
          <div className={isMobile ? "grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2" : "grid grid-cols-2 gap-x-6 gap-y-3"}>
            {mobileDetail.details.map((detail) => (
              <div key={detail.label}>
                               <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{detail.label}</p>
                <p className="text-sm text-slate-700">{detail.value === null || detail.value === undefined || detail.value === "" ? "-" : detail.value}</p>
              </div>
            ))}
          </div>
          {mobileDetail.footer && (
            <div className="mt-4 flex justify-end gap-2">
              {mobileDetail.footer}
            </div>
          )}
        </Modal>
      )}

      {expenseDetailTarget && (
        <Modal
         
          open={true}
          title="Expense Details"
          onClose={() => setExpenseDetailTarget(null)}
          size="lg"
          compact
        >
          <DetailGrid
            details={[
              { label: "Expense", value: expenseDetailTarget.expenses || "-" },
              { label: "Branch", value: expenseDetailTarget.branch_name || "-" },
              { label: "Amount", value: expenseDetailTarget.amount === null || expenseDetailTarget.amount === undefined || expenseDetailTarget.amount === "" ? "-" : formatCurrency(expenseDetailTarget.amount), highlight: true },
              { label: "Date", value: expenseDetailTarget.date ? formatDateLocale(expenseDetailTarget.date) : "-" },
            ]}
          />

          {isAdministrator && (
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setExpenseDeleteTarget(expenseDetailTarget);
                  setExpenseDetailTarget(null);
                }}
                className={detailDeleteButtonClass}
              >
                Delete

              </button>
              <button
                type="button"
                onClick={() => openExpenseEditor(expenseDetailTarget)}
                className={detailEditButtonClass}
              >
                Edit
              </button>
                       </div>
          )}
        </Modal>
      )}



     


      {customerDetailTarget && (
        <Modal


































          open={true}
          title="Customer Details"
          onClose={() => setCustomerDetailTarget(null)}
          size="lg"
          compact
        >
          {isMobile ? (
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Name</p>
                <p className="text-sm text-slate-700">{customerDetailTarget.name || "-"}</p>
              </div>
              <div className="grid grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Type</p>
                  <p className="text-sm text-slate-700">{customerDetailTarget.customer_type_name || "-"}</p>
                </div>
                {customerDetailTarget.branch_name && (
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Branch</p>
                    <p className="text-sm text-green-600 font-bold">{customerDetailTarget.branch_name}</p>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Phone</p>
                  <p className="text-sm text-slate-700">{customerDetailTarget.phone_number || "-"}</p>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">LPGs Bought</p>
                  <p className="text-sm text-slate-700">{Number(customerDetailTarget.total_lpg_bought || 0)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Date Added</p>
                  <p className="text-sm text-slate-700">
                    {customerDetailTarget.created_at ? formatDateLocale(customerDetailTarget.created_at) : "-"}
                  </p>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Last LPG Purchase</p>
                  <p className="text-sm text-slate-700">
                    {customerDetailTarget.latest_lpg_purchase_date
                      ? formatLastLpgPurchase(customerDetailTarget.latest_lpg_purchase_date)
                      : "-"}
                  </p>
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Location</p>
                <p className="text-sm text-slate-700">{customerDetailTarget.location || "-"}</p>
              </div>
            </div>    
          ) : (
            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Name</p>
                <p className="text-sm text-slate-700">{customerDetailTarget.name || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Type</p>
                <p className="text-sm text-slate-700">{customerDetailTarget.customer_type_name || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Location</p>
                <p className="text-sm text-slate-700">{customerDetailTarget.location || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Phone</p>
                <p className="text-sm text-slate-700">{customerDetailTarget.phone_number || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">LPGs Bought</p>
                <p className="text-sm text-slate-700">{Number(customerDetailTarget.total_lpg_bought || 0)}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Last LPG Purchase</p>
                <p className="text-sm text-slate-700">
                  {customerDetailTarget.latest_lpg_purchase_date
                    ? formatLastLpgPurchase(customerDetailTarget.latest_lpg_purchase_date)
                    : "-"}
                </p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Date Added</p>
                <p className="text-sm text-slate-700">
                  {customerDetailTarget.created_at ? formatDateLocale(customerDetailTarget.created_at) : "-"}
                </p>
              </div>
              {customerDetailTarget.branch_name && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Branch</p>
                  <p className="text-sm text-green-600 font-bold">{customerDetailTarget.branch_name}</p>
                </div>
              )}
            </div>  
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCustomerArchiveTarget(customerDetailTarget);
                setCustomerDetailTarget(null);
              }}
              className="flex items-center gap-2 rounded-xl bg-yellow-500 px-4 py-2 text-sm font-semibold text-white hover:bg-yellow-600"
            >
              Archive
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomerDetailTarget(null);
                setCustomerEditTarget(customerDetailTarget);
                setCustomerEditForm({
                  name: customerDetailTarget.name || "",
                  location: customerDetailTarget.location || "",
                  phoneNumber: customerDetailTarget.phone_number || "",
                  provinceCode: customerDetailTarget.province_code || "",
                  municipalityCode: customerDetailTarget.municipality_code || "",
                  barangayCode: customerDetailTarget.barangay_code || "",
                  customer_type_id: customerDetailTarget.customer_type_id || "",
                });
              }}
              className="flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700"
            >
              Edit
            </button>
          </div>
        </Modal>
      )}

      <Modal
        open={Boolean(customerAddOpen)}
        title="Add Customer"
        onClose={() => setCustomerAddOpen(false)}
        size="lg"
        compact
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            saveCustomerAdd();
          }}
        >
          <div>
            <label htmlFor="customer-add-name" className={modalLabelClass}>
              Name
            </label>
            <input
              id="customer-add-name"
              type="text"
              value={customerAddForm.name}
              onChange={(e) => setCustomerAddForm((prev) => ({ ...prev, name: e.target.value }))}
              className={modalFieldClass}
              required
            />
          </div>

          <div>
            <label htmlFor="customer-add-type" className={modalLabelClass}>
              Customer Type
            </label>
            <select
              id="customer-add-type"
              value={customerAddForm.customer_type_id}
              onChange={(e) => setCustomerAddForm((prev) => ({ ...prev, customer_type_id: e.target.value }))}
              className={modalFieldClass}
              required
            >
              <option value="">Select Customer Type</option>
              {customerTypes.map((type) => (
                <option key={type.customer_type_id} value={type.customer_type_id}>{type.name}</option>
              ))}
            </select>
          </div>

          {isAdministrator && (
            <div>
              <label htmlFor="customer-add-branch" className={modalLabelClass}>
                Branch
              </label>
              <select
                id="customer-add-branch"
                value={customerAddForm.branchId}
                onChange={(e) => setCustomerAddForm((prev) => ({ ...prev, branchId: e.target.value }))}
                className={modalFieldClass}
                required
              >
                <option value="">Select Branch</option>
                {branches.map((branch) => (
                  <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="customer-add-phone" className={modalLabelClass}>
              Phone Number
            </label>
            <input
              id="customer-add-phone"
              type="text"
              value={customerAddForm.phoneNumber}
              onChange={(e) => setCustomerAddForm((prev) => ({ ...prev, phoneNumber: e.target.value }))}
              className={modalFieldClass}
            />
          </div>

          <LocationSelect
            compact
            value={customerAddForm}
            onChange={(location) => setCustomerAddForm((prev) => ({ ...prev, ...location }))}
            required={false}
          />

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setCustomerAddOpen(false)}
              className={modalSecondaryButtonClass}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <ButtonLabel loading={saving} loadingText="Saving...">Add Customer</ButtonLabel>
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(customerEditTarget)}
        title="Edit Customer"
        onClose={() => setCustomerEditTarget(null)}
        size="compact"
        compact
      >
        <form className="space-y-3">
          <div>
            <label htmlFor="customer-edit-name" className={modalLabelClass}>
              Name
            </label>
            <input
              id="customer-edit-name"
              type="text"
              value={customerEditForm.name}
              onChange={(e) => setCustomerEditForm((prev) => ({ ...prev, name: e.target.value }))}
              className={modalFieldClass}
            />
          </div>

          <div>
            <label htmlFor="customer-edit-type" className={modalLabelClass}>
              Customer Type
            </label>
            <select
              id="customer-edit-type"
              value={customerEditForm.customer_type_id}
              onChange={(e) => setCustomerEditForm((prev) => ({ ...prev, customer_type_id: e.target.value }))}
              className={modalFieldClass}
            >
              <option value="">Select Customer Type</option>
              {customerTypes.map((type) => (
                <option key={type.customer_type_id} value={type.customer_type_id}>{type.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="customer-edit-phone" className={modalLabelClass}>
              Phone Number
            </label>
            <input
              id="customer-edit-phone"
              type="text"
              value={customerEditForm.phoneNumber}
              onChange={(e) => setCustomerEditForm((prev) => ({ ...prev, phoneNumber: e.target.value }))}
              className={modalFieldClass}
            />
          </div>

          <LocationSelect
            compact
            value={customerEditForm}
            onChange={(location) => setCustomerEditForm((prev) => ({ ...prev, ...location }))}
            required={false}
          />
        </form>

        <div className="flex justify-end gap-2 pt-3">
          <button
            type="button"
            onClick={() => setCustomerEditTarget(null)}
            className={modalSecondaryButtonClass}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={saveCustomerEdit}
            disabled={saving}
            className={modalSuccessButtonClass}
          >
            <ButtonLabel loading={saving} loadingText="Saving...">Save Changes</ButtonLabel>
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(customerArchiveTarget)}
        onClose={() => setCustomerArchiveTarget(null)}
        centered
      >
        <div>
          <h3 className="text-lg font-bold text-slate-900 mb-4">Archive Customer</h3>
          <p className="text-sm text-slate-500 mb-6">
            Archive <span className="font-semibold text-slate-700">{customerArchiveTarget?.name}</span>? They will be moved to the Archived list.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCustomerArchiveTarget(null)}
              className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmCustomerArchive}
              disabled={saving}
              className="rounded-xl bg-yellow-400 px-4 py-2 text-sm font-semibold text-white hover:bg-yellow-500 disabled:opacity-50"
            >
              <ButtonLabel loading={saving} loadingText="Archiving...">Archive</ButtonLabel>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget) || Boolean(paymentDeleteTarget) || Boolean(expenseDeleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setPaymentDeleteTarget(null);
          setExpenseDeleteTarget(null);
        }}
        title={deleteTarget ? "Delete Transaction" : paymentDeleteTarget ? "Delete Payment" : "Delete Expense"}
        centered
      >
        <div >
          <p className="text-sm text-slate-500 mb-6">
            {deleteTarget && "This will remove the sale transaction and restore the stock."}
            {paymentDeleteTarget && "This will remove the credit payment record."}
            {expenseDeleteTarget && "This will remove the expense record."}
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDeleteTarget(null);
                setPaymentDeleteTarget(null);
                setExpenseDeleteTarget(null);
              }}
              className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={
                deleteTarget ? confirmDelete
                : paymentDeleteTarget ? confirmPaymentDelete
                : expenseDeleteTarget ? confirmExpenseDelete
                : undefined
              }
              disabled={saving}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              <ButtonLabel loading={saving} loadingText="Deleting...">Confirm Delete</ButtonLabel>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(selectedSaleId) && !saving}
        onClose={() => setSelectedSaleId(null)}
        title={selectedSale?.entry_type === "payment" ? "Credit Payment Details" : "Sales Transaction Details"}
        size="lg"
        compact
      >
        {selectedSale && (
          <>
            <div className={isMobile ? "grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2" : "grid grid-cols-2 gap-x-6 gap-y-3"}>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Customer</p>
                <p className="text-sm text-slate-700">{selectedSale.customer_name || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Customer Type</p>
                <p className="text-sm text-slate-700">{selectedSale.customer_type_name || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Date</p>
                <p className="text-sm text-slate-700">{formatDateLocale(selectedSale.log_date || selectedSale.date_created || selectedSale.date_paid) || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Branch</p>
                <p className="text-sm font-bold text-green-600">{selectedSale.branch_name || "-"}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Product</p>
                <p className="text-sm text-slate-700">{selectedSale.brand} - {formatWeightLabel(selectedSale.weight_class)} - {selectedSale.product_status}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Type</p>
                <p className="text-sm text-slate-700">{getSalesEntrySummary(selectedSale).typeLabel}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Quantity</p>
                <p className="text-sm text-slate-700">{selectedSale.entry_type === "payment" ? "—" : selectedSale.sale_quantity}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Unit Price</p>
                <p className="text-sm text-slate-700">{selectedSale.entry_type === "payment" ? "—" : formatCurrency(selectedSale.unit_price)}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Total Billing</p>
                <p className="text-sm font-bold text-red-600">{selectedSale.entry_type === "payment" ? formatCurrency(selectedSale.balance_paid || 0) : formatCurrency(selectedSale.total_amount)}</p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Balance Paid</p>
                <p className="text-sm text-slate-700">{getSalesEntrySummary(selectedSale).balancePaidLabel}</p>
              </div>
            </div>
            {isAdministrator && (
              <div className="mt-4 flex justify-end gap-2">
                {selectedSale.entry_type === "payment" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSaleId(null);
                        setPaymentDeleteTarget(selectedSale);
                      }}
                      className={detailDeleteButtonClass}
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSaleId(null);
                        setPaymentEditTarget(selectedSale);
                        setPaymentAmount(selectedSale.balance_paid || "");
                      }}
                      className={detailEditButtonClass}
                    >
                      Override
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSaleId(null);
                        setDeleteTarget(selectedSale);
                      }}
                      className={detailDeleteButtonClass}
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSaleId(null);
                        setSaleOverrideTarget(selectedSale);
                      }}
                      className={detailEditButtonClass}
                    >
                      Override
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </Modal>

      <Modal
        open={Boolean(paymentEditTarget)}
        onClose={() => {
          setPaymentEditTarget(null);
          setPaymentAmount("");
        }}
        title="Override Credit Payment"
        size="lg"
        compact
      >
        <div className="space-y-4">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="mb-1 block">Payment Amount</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case text-slate-700"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setPaymentEditTarget(null);
                setPaymentAmount("");
              }}
              className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePaymentOverride}
              disabled={paymentAmount === "" || saving}
              className={detailEditButtonClass}
            >
              <ButtonLabel loading={saving} loadingText="Saving...">Save Override</ButtonLabel>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(overrideSale)}
        onClose={() => setSaleOverrideTarget(null)}
        title="Modify Transaction Values"
        size="lg"
        compact
      >
        {overrideSale && (
          <div className="space-y-4">
            <p className="text-[11px] text-slate-400">Sale ID: {overrideSale.sale_id}</p>
            <SaleForm
              compact
              showPaymentMethod={false}
              customers={customers}
              products={products}
              brands={brands}
              initialValues={{
                customerId: overrideSale.customer_id,
                customerName: overrideSale.customer_name,
                location: overrideSale.location,
                phoneNumber: overrideSale.phone_number,
                priceType: overrideSale.price_type,
                brand: overrideSale.brand,
                weightClass: overrideSale.weight_class,
                isFilled: overrideSale.product_status === "Filled Tank",
                productId: overrideSale.product_id,
                quantity: overrideSale.sale_quantity,
                unitPrice: overrideSale.unit_price,
                lpgTankVariant: overrideSale.lpg_tank_variant || "",
                purchaseTank: Boolean(overrideSale.is_purchased_tank),
                is_purchased_tank: Boolean(overrideSale.is_purchased_tank),
                emptyTankProductId: overrideSale.empty_tank_product_id || "",
              }}
              submitLabel={<ButtonLabel loading={saving} loadingText="Saving...">Commit Entry Correction</ButtonLabel>}
              onSubmit={handleOverride}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}