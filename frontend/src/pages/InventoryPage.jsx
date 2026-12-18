import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { subscribeRealtime } from "../utils/realtime";
import { PageSkeleton } from "../components/ui/skeletons";
import Modal from "../components/Modal";
import InventoryDetailModal from "../components/InventoryDetailModal";
import AddStockModal from "../components/AddStockModal";
import TransferStockModal from "../components/TransferStockModal";
import BrandAutocomplete from "../components/BrandAutocomplete";
import BrandInventoryOverview from "../components/BrandInventoryOverview";
import UtilitiesInventory from "../components/UtilitiesInventory";
import useIsMobile from "../hooks/useIsMobile";
import { useSearchParams } from "react-router-dom";
import { formatDateLocale, parseBusinessDate } from "../utils/dates";
import { ButtonLabel } from "../components/ui/ButtonSpinner";
import {
  PRODUCT_WEIGHT_CLASSES,
  formatWeightLabel,
  formatWeightLabelSpaced,
  isCanisterWeight,
  weightSortValue,
} from "../utils/weightClass";

const WEIGHTS = PRODUCT_WEIGHT_CLASSES;
const STATUSES = ["Filled Tank", "Empty Cylinder"];

// Separate Brand → Weight → Filled/Empty dropdowns in the Transfer Stock modal.
const TRANSFER_SELECTOR_FIELDS = [
  { key: "brand", label: "Brand" },
  {
    key: "weight",
    label: "Weight",
    formatOption: (value) => formatWeightLabel(value),
    sortValue: (value) => weightSortValue(value),
  },
  {
    key: "status",
    label: "Type",
    formatOption: (value) => (value === "Empty Cylinder" ? "Empty" : "Filled"),
    sortValue: (value) => (value === "Filled Tank" ? 0 : 1),
  },
];

const emptyForm = {
  brand: "Regasco",
  weightClass: 11,
  isTradeable: false,
  status: "Filled Tank",
  stockQuantity: 0,
  regularRetail: "",
  wholesalePrice: "",
  initialPrice: "",
  branchId: "",
};

function healthBadgeClass(indicator) {
  if (indicator === "Out of Stock") return "bg-red-50 text-red-700";
  if (indicator === "Low Stock") return "bg-amber-50 text-amber-700";
  return "bg-emerald-50 text-emerald-700";
}

function InventoryTable({
  products,
  onView,
  isAdmin,
}) {
  const isMobile = useIsMobile();

  if (!products.length) {
    return (
      <p className="text-xs text-slate-400 italic px-3 py-3">
        No products match the current filters.
      </p>
    );
  }

  if (isMobile) {
    return (
      <div className="divide-y divide-slate-200">
        {products.map((p) => (
          <button
            key={p.product_id}
            type="button"
            onClick={() => onView?.(p)}
            className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-slate-800">{p.branch_name || 'Unknown Branch'}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {p.status} · <span className="font-semibold text-red-600">{formatCurrency(p.regular_retail)}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Added {formatDateLocale(p.created_at)}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <span className="text-lg font-black leading-none text-slate-900">{p.stock_quantity}</span>
                <span className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${healthBadgeClass(p.health_indicator)}`}>
                  {p.health_indicator}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-xs sm:text-sm whitespace-nowrap">
        <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
          <tr>
            <th className="p-3">Status</th>
            <th className="p-3 text-center">Branch</th>
            <th className="p-3 text-center">Stock</th>
            <th className="p-3 text-center">Health Status</th>
            {isAdmin && <th className="p-3 text-center">Original Price</th>}
            <th className="p-3 text-center">Consumer Price</th>
            <th className="p-3 text-center">Retail Price</th>
            <th className="p-3 text-center">Date Created</th>
          </tr>
        </thead>
        <tbody className="font-medium text-slate-700">
          {products.map((p) => {
            return (
              <tr
                key={p.product_id}
                onClick={() => onView?.(p)}
                className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors cursor-pointer"
              >
                <td className="p-3">{p.status}</td>
                <td className="p-3 text-center">
                  <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                    {p.branch_name || 'Unknown Branch'}
                  </span>
                </td>
                <td className="p-3 text-center font-black">{p.stock_quantity}</td>
                <td className="p-3 text-center">
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black uppercase ${healthBadgeClass(p.health_indicator)}`}
                  >
                    {p.health_indicator}
                  </span>
                </td>
                {isAdmin && (
                  <td className="p-3 text-center text-slate-500">
                    {formatCurrency(p.initial_price)}
                  </td>
                )}
                <td className="p-3 text-center">
                  {formatCurrency(p.regular_retail)}
                </td>
                <td className="p-3 text-center text-red-600">
                  {formatCurrency(p.wholesale_price)}
                </td>
                <td className="p-3 text-center">
                  {formatDateLocale(p.created_at)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function InventoryPage() {
  const { showToast } = useToast();
  const { isAdministrator, branches, selectedBranchId } = useAuth();
  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [brandFilter, setBrandFilter] = useState("");
  const allBranchesSelected = !selectedBranchId || selectedBranchId === "all";
  // The Branch filter only applies to administrators viewing All Branches; otherwise the
  // catalog stays on the branch chosen in the Branch Selector (the page remounts on switch).
  const showBranchFilter = isAdministrator && allBranchesSelected;
  const [branchFilter, setBranchFilter] = useState(isAdministrator && !allBranchesSelected ? selectedBranchId : "");
  const [conditionFilter, setConditionFilter] = useState("");
  const [stockTierFilter, setStockTierFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editProduct, setEditProduct] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [addStockTarget, setAddStockTarget] = useState(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inventoryRefreshKey, setInventoryRefreshKey] = useState(0);
  const [mobileDetail, setMobileDetail] = useState(null);
  const isMobile = useIsMobile();
  const [searchParams] = useSearchParams();
  const catalogView = searchParams.get("view") === "utilities" ? "utilities" : "lpg";

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (brandFilter) params.brand = brandFilter;
      if (branchFilter) params.branchId = branchFilter;
      if (conditionFilter) params.condition = conditionFilter;
      if (stockTierFilter) params.stockTier = stockTierFilter;
      if (showArchived) params.includeArchived = "true";
      // Request every active inventory instance so the UI can apply the
      // visibility/hide logic per Brand+Weight+Status instead of the server
      // returning a single canonical record.
      params.allInstances = "true";
      const [productsRes, brandsRes] = await Promise.all([
        api.getProducts(params),
        api.getBrands(),
      ]);
      setProducts(productsRes.data);
      setBrands(Array.isArray(brandsRes.data) ? brandsRes.data : []);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [brandFilter, branchFilter, conditionFilter, stockTierFilter, showArchived, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const unsubscribe = subscribeRealtime("inventory:changed", () => {
      loadData();
      setInventoryRefreshKey((k) => k + 1);
    });

    return unsubscribe;
  }, [loadData]);

  const groupedByBrand = useMemo(() => {
    const groups = {};
    brands.forEach((b) => {
      groups[b] = {
        filled: products.filter(
          (p) => p.brand === b && p.status === "Filled Tank",
        ),
        empty: products.filter(
          (p) => p.brand === b && p.status === "Empty Cylinder",
        ),
      };
    });
    return groups;
  }, [products, brands]);

  const openProductDetails = (product) => {
    setMobileDetail({
      title: "Inventory Details",
      details: [
        { label: "Brand", value: product.brand || "-" },
        { label: "Status", value: product.status || "-" },
        { label: "Weight", value: formatWeightLabel(product.weight_class) },
        {
          label: "Tradeable",
          value: isCanisterWeight(product.weight_class)
            ? (product.is_tradeable === false ? "No" : "Yes")
            : null,
        },
        { label: "Stock", value: product.stock_quantity },
        { label: "Health", value: product.health_indicator || "-" },
        { label: "Consumer Price", value: formatCurrency(product.regular_retail) },
        { label: "Retail Price", value: formatCurrency(product.wholesale_price) },
        { label: "Original Price", value: isAdministrator ? formatCurrency(product.initial_price) : null },
        { label: "Date Created", value: formatDateLocale(product.created_at) },
        { label: "Branch", value: product.branch_name || "Unknown Branch", accent: true },
      ],
      onDelete: isAdministrator
        ? () => {
            setMobileDetail(null);
            setDeleteTarget(product);
          }
        : null,
      onEdit: isAdministrator
        ? () => {
            setMobileDetail(null);
            setEditProduct(product);
          }
        : null,
      onAddStock: isAdministrator && !product.is_archived
        ? () => {
            setMobileDetail(null);
            setAddStockTarget(product);
          }
        : null,
    });
  };

  // Active products with stock in the chosen source branch, for the Transfer Stock modal.
  const loadTransferProducts = useCallback(async (branchId) => {
    const res = await api.getProducts({ branchId, allInstances: "true" });
    const rows = (res.data || []).filter((p) => !p.is_archived && Number(p.stock_quantity || 0) > 0);
    const baseLabel = (p) => `${p.brand} ${formatWeightLabel(p.weight_class)} · ${p.status}`;
    const labelCounts = rows.reduce((acc, p) => {
      acc[baseLabel(p)] = (acc[baseLabel(p)] || 0) + 1;
      return acc;
    }, {});
    return rows.map((p) => ({
      id: p.product_id,
      stock: Number(p.stock_quantity || 0),
      attrs: { brand: p.brand, weight: Number(p.weight_class), status: p.status },
      isTradeable: p.is_tradeable !== false,
      batchLabel: `Original ${formatCurrency(p.initial_price)} · Added ${formatDateLocale(p.created_at)}`,
      // Several batches of the same product are told apart by their date added.
      label: labelCounts[baseLabel(p)] > 1
        ? `${baseLabel(p)} (added ${formatDateLocale(p.created_at)})`
        : baseLabel(p),
    }));
  }, []);

  // Active records in the destination branch with the same brand, weight and
  // status as the product being transferred: the "Transfer To" choices.
  const loadTransferDestinations = useCallback(async (item, branchId) => {
    const res = await api.getProducts({ branchId, brand: item.attrs.brand, allInstances: "true" });
    return (res.data || [])
      .filter((p) => !p.is_archived
        && Number(p.weight_class) === Number(item.attrs.weight)
        && p.status === item.attrs.status)
      .sort((a, b) => (parseBusinessDate(a.created_at)?.getTime() ?? 0) - (parseBusinessDate(b.created_at)?.getTime() ?? 0))
      .map((p) => ({
        id: p.product_id,
        stock: Number(p.stock_quantity || 0),
        label: `${formatCurrency(p.initial_price)} - ${p.stock_quantity} in stock - ${formatDateLocale(p.created_at)}`,
      }));
  }, []);

  // A filled-tank transfer is an exchange: the receiving branch sends the same
  // number of empty cylinders (same brand and weight) back to the source branch.
  const transferNeedsEmptyExchange = useCallback(
    (item) => item.attrs?.status === "Filled Tank" && item.isTradeable,
    [],
  );

  // Active empty cylinder records of the item's brand and weight in a branch:
  // the choices for where the exchanged empties come from and go to.
  const loadTransferEmptyRecords = useCallback(async (item, branchId) => {
    const res = await api.getProducts({ branchId, brand: item.attrs.brand, allInstances: "true" });
    return (res.data || [])
      .filter((p) => !p.is_archived
        && Number(p.weight_class) === Number(item.attrs.weight)
        && p.status === "Empty Cylinder")
      .sort((a, b) => (parseBusinessDate(a.created_at)?.getTime() ?? 0) - (parseBusinessDate(b.created_at)?.getTime() ?? 0))
      .map((p) => ({
        id: p.product_id,
        stock: Number(p.stock_quantity || 0),
        label: `${p.brand} ${formatWeightLabel(p.weight_class)} Empty - ${formatCurrency(p.initial_price)} - ${p.stock_quantity} in stock - ${formatDateLocale(p.created_at)}`,
      }));
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const isCanister = isCanisterWeight(form.weightClass);
      const isTradeable = isCanister ? Boolean(form.isTradeable) : true;
      await api.createProduct({
        brand: form.brand,
        weightClass: Number(form.weightClass),
        isTradeable,
        status: isTradeable ? form.status : "Filled Tank",
        stockQuantity: Number(form.stockQuantity),
        regularRetail: Number(form.regularRetail),
        wholesalePrice: Number(form.wholesalePrice),
        initialPrice: Number(form.initialPrice),
        branchId: form.branchId,
      });
      showToast("Record Created", "Product saved successfully.");
      setForm(emptyForm);
      setAddModalOpen(false);
      await loadData();
      setInventoryRefreshKey((k) => k + 1);
    } catch (err) {
      showToast("Save Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!editProduct) return;
    try {
      setSaving(true);
      const isCanister = isCanisterWeight(editProduct.weight_class);
      const isTradeable = isCanister ? editProduct.is_tradeable !== false : true;
      await api.updateProduct(editProduct.product_id, {
        brand: editProduct.brand,
        weightClass: Number(editProduct.weight_class),
        isTradeable,
        status: isTradeable ? editProduct.status : "Filled Tank",
        stockQuantity: Number(editProduct.stock_quantity),
        regularRetail: Number(editProduct.regular_retail),
        wholesalePrice: Number(editProduct.wholesale_price),
        initialPrice: Number(editProduct.initial_price),
        branchId: editProduct.branch_id || branchFilter || selectedBranchId || undefined,
      });
      showToast("Updated", "Product record updated.");
      setEditProduct(null);
      await loadData();
      setInventoryRefreshKey((k) => k + 1);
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
      await api.deleteProduct(deleteTarget.product_id, {
        branchId: deleteTarget.branch_id || branchFilter || selectedBranchId || undefined,
      });
      showToast("Deleted", "Product permanently removed.");
      setDeleteTarget(null);
      await loadData();
      setInventoryRefreshKey((k) => k + 1);
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      setSaving(true);
      await api.archiveProduct(archiveTarget.product_id, {
        branchId: archiveTarget.branch_id || branchFilter || selectedBranchId || undefined,
      });
      showToast("Archived", "Inventory record moved to Archived Inventory.");
      setArchiveTarget(null);
      await loadData();
      setInventoryRefreshKey((k) => k + 1);
    } catch (err) {
      showToast("Archive Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const renderInventorySection = (title, sectionProducts) => {
    if (!sectionProducts.length) return null;

    const groupedByWeight = new Map();
    sectionProducts.forEach((product) => {
      const key = product.weight_class;
      const bucket = groupedByWeight.get(key) || [];
      bucket.push(product);
      groupedByWeight.set(key, bucket);
    });

    const sections = Array.from(groupedByWeight.entries())
      .sort(([left], [right]) => weightSortValue(left) - weightSortValue(right))
      .map(([weightClass, weightProducts]) => {
        const sortedByCreated = [...weightProducts].sort((a, b) => {
          const aDate = parseBusinessDate(a.created_at)?.getTime() ?? 0;
          const bDate = parseBusinessDate(b.created_at)?.getTime() ?? 0;
          if (aDate !== bDate) return aDate - bDate;
          return String(a.product_id).localeCompare(String(b.product_id));
        });

        let visibleProducts = sortedByCreated;
        if (!showArchived && sortedByCreated.length > 1) {
          const firstPositiveIndex = sortedByCreated.findIndex(
            (p) => Number(p.stock_quantity || 0) > 0,
          );

          if (firstPositiveIndex === -1) {
            visibleProducts = [sortedByCreated[sortedByCreated.length - 1]];
          } else if (firstPositiveIndex > 0) {
            visibleProducts = sortedByCreated.filter((p, idx) => {
              if (idx < firstPositiveIndex && Number(p.stock_quantity || 0) === 0) {
                return false;
              }
              return true;
            });
          }
        }

        return (
          <div
            key={`${title}-${weightClass}`}
            className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
          >
            <div className="border-b border-slate-100 bg-slate-50 px-3 py-2">
              <h5 className="text-xs font-bold uppercase text-slate-700 tracking-wider">
                {isCanisterWeight(weightClass)
                  ? "Weight - Canister"
                  : `Weight - ${formatWeightLabelSpaced(weightClass)}`}
              </h5>
            </div>
            <div>
              <InventoryTable
                products={visibleProducts}
                onView={openProductDetails}
                isAdmin={isAdministrator}
              />
            </div>
          </div>
        );
      });

    return (
      <div className="space-y-4">
        <div className="border-b border-slate-200 pb-2">
          <h4 className="text-sm font-black text-slate-700 uppercase tracking-wide">
            {title}
          </h4>
        </div>
        <div className="space-y-4">{sections}</div>
      </div>
    );
  };

  if (catalogView === "utilities") {
    return (
      <div className="space-y-6">
        <UtilitiesInventory />
      </div>
    );
  }

  if (loading && !products.length) return <PageSkeleton label="Loading inventory" />;

  return (
    <div className="space-y-6">
      <BrandInventoryOverview refreshKey={inventoryRefreshKey} />

      <section className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-bold text-slate-900">
            Quick Catalog Interactive Filters
          </h2>
          <p className="text-xs text-slate-400">All filters work together</p>
        </div>
        <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${showBranchFilter ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} lg:items-end`}>
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span className="mb-1 block">Brand</span>
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          {showBranchFilter && (
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span className="mb-1 block">Branch</span>
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
              >
                <option value="">All Branches</option>
                {branches.map((branch) => (
                  <option key={branch.branch_id} value={branch.branch_id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span className="mb-1 block">Tank Condition</span>
            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
            >
              <option value="">All Conditions</option>
              <option value="filled">Filled Tanks</option>
              <option value="empty">Empty Cylinders</option>
            </select>
          </label>
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span className="mb-1 block">Live Stock Warning Tier</span>
            <select
              value={stockTierFilter}
              onChange={(e) => setStockTierFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
            >
              <option value="">All Stocks</option>
              <option value="out">Out of Stock</option>
              <option value="low">Low Stock (&lt;5)</option>
              <option value="good">Good Stock (&gt;5)</option>
            </select>
          </label>
        </div>

        {(brandFilter || (showBranchFilter && branchFilter) || conditionFilter || stockTierFilter) && (
          <button
            type="button"
            onClick={() => {
              setBrandFilter("");
              if (showBranchFilter) setBranchFilter("");
              setConditionFilter("");
              setStockTierFilter("");
            }}
            className="w-full self-start whitespace-nowrap text-xs font-bold text-red-600 hover:underline"
          >
            Clear filters
          </button>
        )}
      </section>

      {isAdministrator && (
        <section className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Catalog Action Controls
            </h2>
            <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTransferOpen(true)}
              disabled={branches.length < 2}
              title={branches.length < 2 ? "At least two branches are needed to transfer stock" : undefined}
              className="bg-red-600 hover:bg-red-700 border border-slate-200 text-white font-bold text-xs px-5 py-2.5 rounded-xl disabled:opacity-50"
            >
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                  <path d="M4 7h11m0 0-3-3m3 3-3 3M16 13H5m0 0 3-3m-3 3 3 3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Transfer Stock
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                const defaultBranchId = branchFilter
                  || (selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : "");
                setForm({ ...emptyForm, branchId: defaultBranchId });
                setAddModalOpen(true);
              }}
              className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl"
            >
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                  <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                </svg>  
                  Add New Product
              </div>
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {showArchived ? "Archived Inventory" : "Inventory Holdings"}
            </h2>
            <p className="text-xs text-slate-400">
              {showArchived
                ? "Archived records remain in the system until they are permanently deleted."
                : "Inventory is grouped by weight class so depleted older batches can be archived cleanly."}
            </p>
          </div>
        </div>

        {brands.map((brand) => {
          const { filled, empty } = groupedByBrand[brand];
          if (!filled.length && !empty.length) return null;

          return (
            <div key={brand}>
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h3 className="text-base font-black text-slate-800 border-l-4 border-red-600 pl-3">
                  {brand}
                </h3>
                <div className="space-y-4h-2 w-2 rounded-full bg-red-500" />
              </div>
              <div className="space-y-8 pt-4">
                {filled.length > 0 && renderInventorySection("Filled Tank", filled)}
                {empty.length > 0 && renderInventorySection("Empty Cylinder", empty)}
              </div>
            </div>
          );
        })}

        {products.length === 0 && (
          <p className="text-center text-slate-400 py-8">
            No inventory matches the selected filters.
          </p>
        )}
      </section>

      {isAdministrator && addModalOpen && (
        <Modal
          title="Add New Product"
          onClose={() => setAddModalOpen(false)}
          size="lg"
          footer={
            <>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="add-product-form"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
              >
                <ButtonLabel loading={saving} loadingText="Saving...">Save Product Record</ButtonLabel>
              </button>
            </>
          }
        >
          <form
            id="add-product-form"
            onSubmit={handleCreate}
            className="space-y-3"
          >
            <div>
              <label
                htmlFor="add-product-branch"
                className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
              >
                Branch
              </label>
              <select
                id="add-product-branch"
                value={form.branchId}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                required
                className="w-full text-xs p-2.5 border border-slate-200 rounded-xl"
              >
                <option value="">Select Branch</option>
                {branches.map((branch) => (
                  <option key={branch.branch_id} value={branch.branch_id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <BrandAutocomplete
                  id="brand"
                  value={form.brand}
                  onChange={(value) => setForm({ ...form, brand: value })}
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="weight"
                  className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                >
                  Weight Class
                </label>
                <select
                  id="weight"
                  value={form.weightClass}
                  onChange={(e) => {
                    const nextWeight = e.target.value;
                    const nextIsCanister = isCanisterWeight(nextWeight);
                    setForm({
                      ...form,
                      weightClass: nextWeight,
                      isTradeable: nextIsCanister ? form.isTradeable : false,
                      status: nextIsCanister && !form.isTradeable ? "Filled Tank" : form.status,
                    });
                  }}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl"
                >
                  {WEIGHTS.map((w) => (
                    <option key={w} value={w}>
                      {formatWeightLabel(w)}
                    </option>
                  ))}
                </select>
                {isCanisterWeight(form.weightClass) && (
                  <label className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      checked={Boolean(form.isTradeable)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          isTradeable: e.target.checked,
                          status: e.target.checked ? form.status : "Filled Tank",
                        })
                      }
                    />
                    Tradeable
                  </label>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="status"
                  className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                >
                  Gas Status
                </label>
                <select
                  id="status"
                  value={isCanisterWeight(form.weightClass) && !form.isTradeable ? "Filled Tank" : form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  disabled={isCanisterWeight(form.weightClass) && !form.isTradeable}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {STATUSES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="stock"
                  className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                >
                  Stock Quantity
                </label>
                <input
                  id="stock"
                  type="number"
                  min="0"
                  value={form.stockQuantity}
                  onChange={(e) =>
                    setForm({ ...form, stockQuantity: e.target.value })
                  }
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl font-bold"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="initial"
                  className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                >
                  Original Price
                </label>
                <input
                  id="initial"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.initialPrice}
                  onChange={(e) =>
                    setForm({ ...form, initialPrice: e.target.value })
                  }
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl"
                  placeholder="Acquisition cost"
                />
              </div>
              <div>
                <label
                  htmlFor="retail"
                  className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                >
                  Consumer Price
                </label>
                <input
                  id="retail"
                  type="number"
                  step="0.01"
                  required
                  value={form.regularRetail}
                  onChange={(e) =>
                    setForm({ ...form, regularRetail: e.target.value })
                  }
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label
                  htmlFor="wholesale"
                  className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                >
                  Retail Price
                </label>
                <input
                  id="wholesale"
                  type="number"
                  step="0.01"
                  required
                  value={form.wholesalePrice}
                  onChange={(e) =>
                    setForm({ ...form, wholesalePrice: e.target.value })
                  }
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {isAdministrator && editProduct && (
        <Modal
          title={`Edit Product ${editProduct.product_id}`}
          onClose={() => setEditProduct(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setEditProduct(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleUpdate}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-60"
              >
                <ButtonLabel loading={saving} loadingText="Saving...">Save Changes</ButtonLabel>
              </button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label className="space-y-1 col-span-2">
              <BrandAutocomplete
                value={editProduct.brand}
                onChange={(value) =>
                  setEditProduct({ ...editProduct, brand: value })
                }
                required
              />
            </label>
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase text-slate-500">
                Weight
              </span>
              <select
                value={Number(editProduct.weight_class)}
                onChange={(e) => {
                  const nextWeight = e.target.value;
                  const nextIsCanister = isCanisterWeight(nextWeight);
                  const nextTradeable = nextIsCanister ? editProduct.is_tradeable !== false : true;
                  setEditProduct({
                    ...editProduct,
                    weight_class: nextWeight,
                    is_tradeable: nextTradeable,
                    status: nextIsCanister && !nextTradeable ? "Filled Tank" : editProduct.status,
                  });
                }}
                className="w-full p-2 border rounded-lg"
              >
                {WEIGHTS.map((w) => (
                  <option key={w} value={w}>
                    {formatWeightLabel(w)}
                  </option>
                ))}
              </select>
              {isCanisterWeight(editProduct.weight_class) && (
                <label className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={editProduct.is_tradeable !== false}
                    onChange={(e) =>
                      setEditProduct({
                        ...editProduct,
                        is_tradeable: e.target.checked,
                        status: e.target.checked ? editProduct.status : "Filled Tank",
                      })
                    }
                  />
                  Tradeable
                </label>
              )}
            </div>
            <label className="space-y-1">
              <span className="text-xs font-bold uppercase text-slate-500">
                Status
              </span>
              <select
                value={
                  isCanisterWeight(editProduct.weight_class) && editProduct.is_tradeable === false
                    ? "Filled Tank"
                    : editProduct.status
                }
                onChange={(e) =>
                  setEditProduct({ ...editProduct, status: e.target.value })
                }
                disabled={isCanisterWeight(editProduct.weight_class) && editProduct.is_tradeable === false}
                className="w-full p-2 border rounded-lg disabled:bg-slate-100 disabled:text-slate-500"
              >
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold uppercase text-slate-500">
                Stock
              </span>
              <input
                type="number"
                min="0"
                value={editProduct.stock_quantity}
                onChange={(e) =>
                  setEditProduct({
                    ...editProduct,
                    stock_quantity: e.target.value,
                  })
                }
                className="w-full p-2 border rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold uppercase text-slate-500">
                Initial Price
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={editProduct.initial_price}
                onChange={(e) =>
                  setEditProduct({
                    ...editProduct,
                    initial_price: e.target.value,
                  })
                }
                className="w-full p-2 border rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold uppercase text-slate-500">
                Regular Retail
              </span>
              <input
                type="number"
                step="0.01"
                value={editProduct.regular_retail}
                onChange={(e) =>
                  setEditProduct({
                    ...editProduct,
                    regular_retail: e.target.value,
                  })
                }
                className="w-full p-2 border rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold uppercase text-slate-500">
                Wholesale
              </span>
              <input
                type="number"
                step="0.01"
                value={editProduct.wholesale_price}
                onChange={(e) =>
                  setEditProduct({
                    ...editProduct,
                    wholesale_price: e.target.value,
                  })
                }
                className="w-full p-2 border rounded-lg"
              />
            </label>
          </div>
        </Modal>
      )}

      {mobileDetail && (
        <InventoryDetailModal
          title={mobileDetail.title}
          onClose={() => setMobileDetail(null)}
          details={mobileDetail.details}
          onDelete={mobileDetail.onDelete}
          onEdit={mobileDetail.onEdit}
          onAddStock={mobileDetail.onAddStock}
        />
      )}

      {isAdministrator && addStockTarget && (
        <AddStockModal
          itemName={`${addStockTarget.brand} ${formatWeightLabel(addStockTarget.weight_class)} · ${addStockTarget.status || ""}`}
          branchName={addStockTarget.branch_name}
          currentStock={addStockTarget.stock_quantity}
          onSubmit={(quantity) =>
            api.addProductStock(addStockTarget.product_id, {
              quantity,
              branchId: addStockTarget.branch_id || branchFilter || selectedBranchId || undefined,
            })
          }
          onAdded={() => {
            loadData();
            setInventoryRefreshKey((k) => k + 1);
          }}
          onClose={() => setAddStockTarget(null)}
        />
      )}

      {isAdministrator && transferOpen && (
        <TransferStockModal
          branches={branches}
          defaultFromBranchId={branchFilter || (selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : "")}
          itemTypeLabel="Product"
          selectorFields={TRANSFER_SELECTOR_FIELDS}
          loadItems={loadTransferProducts}
          loadDestinations={loadTransferDestinations}
          newDestinationLabel="New record (uses the source branch's prices)"
          needsExchange={transferNeedsEmptyExchange}
          loadExchangeRecords={loadTransferEmptyRecords}
          exchangeItemLabel="Empty Tanks"
          onTransfer={({ itemId, fromBranchId, toBranchId, quantity, destinationId, toExchangeId, fromExchangeId }) =>
            api.transferProductStock(itemId, {
              fromBranchId,
              toBranchId,
              quantity,
              toProductId: destinationId,
              toEmptyProductId: toExchangeId,
              fromEmptyProductId: fromExchangeId,
            })
          }
          onTransferred={() => {
            loadData();
            setInventoryRefreshKey((k) => k + 1);
          }}
          onClose={() => setTransferOpen(false)}
        />
      )}

      {isAdministrator && archiveTarget && (
        <Modal
          title="Archive Inventory Record"
          onClose={() => setArchiveTarget(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={confirmArchive}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"
              >
                <ButtonLabel loading={saving} loadingText="Archiving...">Confirm Archive</ButtonLabel>
              </button>
            </>
          }
        >
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              Are you sure you want to archive this inventory record? This action
              will move the product to the Archived Inventory list and remove it
              from the active inventory.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p>
                <strong>Brand:</strong> {archiveTarget.brand}
              </p>
              <p>
                <strong>Weight Class:</strong> {formatWeightLabel(archiveTarget.weight_class)}
              </p>
              <p>
                <strong>Tank Status:</strong> {archiveTarget.status}
              </p>
              <p>
                <strong>Stock Quantity:</strong> {archiveTarget.stock_quantity}
              </p>
              <p>
                <strong>Date Added:</strong>{" "}
                {formatDateLocale(archiveTarget.created_at, "en-PH", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            </div>
          </div>
        </Modal>
      )}

      {isAdministrator && deleteTarget && (
        <Modal
          title="Delete Product"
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
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold disabled:opacity-60"
              >
                <ButtonLabel loading={saving} loadingText="Deleting...">Confirm Delete</ButtonLabel>
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Permanently delete product{" "}
            <strong>{deleteTarget.product_id}</strong> ({deleteTarget.brand}{" "}
            {formatWeightLabel(deleteTarget.weight_class)})? This action cannot be undone.
          </p>
        </Modal>
      )}
    </div>
  );
}
