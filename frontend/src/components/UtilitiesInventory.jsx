import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { PageSkeleton } from "./ui/skeletons";
import Modal from "./Modal";
import InventoryDetailModal from "./InventoryDetailModal";
import AddStockModal from "./AddStockModal";
import TransferStockModal from "./TransferStockModal";
import UtilityInventoryOverview from "./UtilityInventoryOverview";
import useIsMobile from "../hooks/useIsMobile";
import { subscribeRealtime } from "../utils/realtime";
import { formatDateLocale, parseBusinessDate } from "../utils/dates";
import { modalLabelClass, modalFieldClass, modalSecondaryButtonClass, modalSuccessButtonClass, modalDisabledFieldClass } from "./formStyles";
import { ButtonLabel } from "./ui/ButtonSpinner";

const emptyForm = { name: "", originalPrice: "", retailPrice: "", stockQuantity: "0", branchId: "" };

// Mirrors backend HEALTH_INDICATORS thresholds used for LPG tanks.
function utilityHealth(stockQuantity) {
  const stock = Number(stockQuantity || 0);
  if (stock <= 0) return "Out of Stock";
  if (stock < 5) return "Low Stock";
  return "Good Stock";
}

function healthBadgeClass(indicator) {
  if (indicator === "Out of Stock") return "bg-red-50 text-red-700";
  if (indicator === "Low Stock") return "bg-amber-50 text-amber-700";
  return "bg-emerald-50 text-emerald-700";
}

export default function UtilitiesInventory() {
  const { isAdministrator, hasAllBranchAccess, branches, staffBranchId, selectedBranchId } = useAuth();
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const allBranchesSelected = !selectedBranchId || selectedBranchId === "all";
  // The Branch filter only applies to administrators viewing All Branches; otherwise the
  // catalog stays on the branch chosen in the Branch Selector (the page remounts on switch).
  const showBranchFilter = isAdministrator && allBranchesSelected;
  const [utilities, setUtilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [utilityFilter, setUtilityFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState(isAdministrator && !allBranchesSelected ? selectedBranchId : "");
  const [stockTierFilter, setStockTierFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [mobileDetail, setMobileDetail] = useState(null);
  const [addStockTarget, setAddStockTarget] = useState(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      // Load every utility; the Utility dropdown filters client-side so its
      // option list always shows all available utilities.
      const res = await api.getUtilities();
      setUtilities(res.data || []);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Active utilities with stock in the chosen source branch, for the Transfer Stock modal.
  const loadTransferUtilities = useCallback(async (branchId) => {
    const res = await api.getUtilities({ branchId });
    return (res.data || [])
      .filter((row) => !row.is_archived && Number(row.stock_quantity || 0) > 0)
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "en", { numeric: true }))
      .map((row) => ({ id: row.utility_id, label: row.name, stock: Number(row.stock_quantity || 0) }));
  }, []);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => subscribeRealtime("utilities:changed", loadData), [loadData]);

  const utilityNames = useMemo(
    () => [...new Set(utilities.map((row) => row.name).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    [utilities],
  );

  const filtered = useMemo(() => utilities.filter((row) => {
    if (utilityFilter && row.name !== utilityFilter) return false;
    if (branchFilter && String(row.branch_id) !== String(branchFilter)) return false;
    if (stockTierFilter) {
      const stock = Number(row.stock_quantity || 0);
      if (stockTierFilter === "out" && stock !== 0) return false;
      if (stockTierFilter === "low" && (stock <= 0 || stock >= 5)) return false;
      if (stockTierFilter === "good" && stock < 5) return false;
    }
    return true;
  }), [utilities, utilityFilter, branchFilter, stockTierFilter]);

  const groupedByName = useMemo(() => {
    const groups = new Map();
    filtered.forEach((row) => {
      const bucket = groups.get(row.name) || [];
      bucket.push(row);
      groups.set(row.name, bucket);
    });
    return Array.from(groups.entries())
      .sort(([a], [b]) => String(a).localeCompare(String(b), "en", { numeric: true }))
      .map(([name, rows]) => [
        name,
        [...rows].sort((a, b) => {
          const branchResult = String(a.branch_name || "").localeCompare(String(b.branch_name || ""));
          if (branchResult) return branchResult;
          return (parseBusinessDate(a.created_at)?.getTime() ?? 0) - (parseBusinessDate(b.created_at)?.getTime() ?? 0);
        }),
      ]);
  }, [filtered]);

  // A single branch is in view when an admin picks a branch or the user is
  // branch-scoped staff; then every utility is listed in one table. "All
  // Branches" staff viewing All Branches get the admin layout with branches.
  const singleBranchView = Boolean(branchFilter)
    || (!isAdministrator && !(hasAllBranchAccess && allBranchesSelected));
  const singleBranchRows = useMemo(
    () => groupedByName.flatMap(([, rows]) => rows),
    [groupedByName],
  );

  const renderTable = (rows, firstColumn) => (
    <div className="-mx-6 overflow-x-auto border-b border-slate-200">
      <table className="w-full min-w-[900px] text-left text-xs sm:text-sm whitespace-nowrap">
        <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
          <tr>
            <th className="p-3">{firstColumn === "utility" ? "Utility" : "Branch"}</th>
            <th className="p-3 text-center">Stock</th>
            <th className="p-3 text-center">Health Status</th>
            {isAdministrator && <th className="p-3 text-center">Original Price</th>}
            <th className="p-3 text-center">Retail Price</th>
            <th className="p-3 text-center">Date Created</th>
          </tr>
        </thead>
        <tbody className="font-medium text-slate-700">
          {rows.map((row) => {
            const health = utilityHealth(row.stock_quantity);
            return (
              <tr
                key={`${row.branch_id}-${row.utility_id}`}
                onClick={() => openDetails(row)}
                className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors cursor-pointer"
              >
                <td className="p-3">
                  {firstColumn === "utility" ? (
                    <span className="font-bold text-slate-800">{row.name || "-"}</span>
                  ) : (
                    <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                      {row.branch_name || "Unknown Branch"}
                    </span>
                  )}
                </td>
                <td className="p-3 text-center font-black">{row.stock_quantity}</td>
                <td className="p-3 text-center">
                  <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black uppercase ${healthBadgeClass(health)}`}>
                    {health}
                  </span>
                </td>
                {isAdministrator && <td className="p-3 text-center text-slate-500">{formatCurrency(row.original_price)}</td>}
                <td className="p-3 text-center text-red-600">{formatCurrency(row.retail_price)}</td>
                <td className="p-3 text-center">{formatDateLocale(row.created_at)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderMobileCards = (rows, titleField) => (
    <div className={`-mx-6 divide-y divide-slate-200 border-slate-200 ${titleField === "utility" ? "border-y" : "border-b"}`}>
      {rows.map((row) => (
        <button
          key={`${row.branch_id}-${row.utility_id}`}
          type="button"
          onClick={() => openDetails(row)}
          className="block w-full bg-white px-6 py-3 text-left active:bg-slate-50"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-bold text-slate-800">
                {titleField === "utility" ? (row.name || "-") : (row.branch_name || "Unknown Branch")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Retail · <span className="font-semibold text-red-600">{formatCurrency(row.retail_price)}</span>
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end">
              <span className="text-lg font-black leading-none text-slate-900">{row.stock_quantity}</span>
              <span className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${healthBadgeClass(utilityHealth(row.stock_quantity))}`}>
                {utilityHealth(row.stock_quantity)}
              </span>
            </div>
          </div>
        </button>
      ))}
    </div>
  );

  const openAdd = () => {
    setEditing(null);
    setForm({
      ...emptyForm,
      branchId: branchFilter || (isAdministrator ? branches[0]?.branch_id : staffBranchId) || "",
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      name: row.name,
      originalPrice: String(row.original_price),
      retailPrice: String(row.retail_price),
      stockQuantity: String(row.stock_quantity),
      branchId: row.branch_id || "",
    });
    setModalOpen(true);
  };

  const openDetails = (row) => {
    setMobileDetail({
      title: "Utility Details",
      details: [
        { label: "Utility", value: row.name || "-" },
        { label: "Stock", value: row.stock_quantity },
        { label: "Health", value: utilityHealth(row.stock_quantity) },
        { label: "Retail Price", value: formatCurrency(row.retail_price) },
        { label: "Original Price", value: isAdministrator ? formatCurrency(row.original_price) : null },
        { label: "Date Created", value: formatDateLocale(row.created_at) },
        { label: "Branch", value: row.branch_name || "Unknown Branch", accent: true },
      ],
      onDelete: isAdministrator ? () => { setMobileDetail(null); setDeleteTarget(row); } : null,
      onEdit: isAdministrator ? () => { setMobileDetail(null); openEdit(row); } : null,
      onAddStock: isAdministrator && !row.is_archived ? () => { setMobileDetail(null); setAddStockTarget(row); } : null,
    });
  };

  const save = async (event) => {
    event.preventDefault();
    const stock = Number(form.stockQuantity);
    const original = Number(form.originalPrice);
    const retail = Number(form.retailPrice);
    if (!String(form.name).trim()) return showToast("Validation Error", "Utility name is required.", "error");
    if (!form.branchId) return showToast("Validation Error", "Branch is required.", "error");
    if (!Number.isInteger(stock) || stock < 0) return showToast("Validation Error", "Stock must be a whole number of 0 or more.", "error");
    if (!Number.isFinite(original) || original < 0 || !Number.isFinite(retail) || retail < 0) return showToast("Validation Error", "Prices cannot be negative.", "error");

    try {
      setSaving(true);
      const existing = utilities.find((row) => row.name.toLowerCase() === form.name.trim().toLowerCase());
      if (editing) {
        await api.updateUtility(editing.utility_id, { name: form.name.trim(), stockQuantity: stock, originalPrice: original, retailPrice: retail, branchId: form.branchId, originalBranchId: editing.branch_id });
        showToast("Utility Updated", "Utility inventory updated successfully.");
      } else {
        await api.createUtility({ utilityId: existing?.utility_id || null, name: form.name.trim(), stockQuantity: stock, originalPrice: original, retailPrice: retail, branchId: form.branchId });
        showToast("Utility Added", "Utility inventory added successfully.");
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast("Save Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const archive = async () => {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      await api.archiveUtility(deleteTarget.utility_id);
      showToast("Utility Archived", "Utility removed from active holdings.");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading && !utilities.length) return <PageSkeleton label="Loading utilities" />;

  return (
    <div className="space-y-6">
      <UtilityInventoryOverview utilities={utilities} branchFilter={branchFilter} />

      <section className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-bold text-slate-900">Quick Catalog Interactive Filters</h2>
          <p className="text-xs text-slate-400">All filters work together</p>
        </div>
        <div className={`grid grid-cols-1 gap-3 ${showBranchFilter ? "lg:grid-cols-3" : "lg:grid-cols-2"} lg:items-end`}>
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span className="mb-1 block">Utility</span>
            <select
              value={utilityFilter}
              onChange={(e) => setUtilityFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case"
            >
              <option value="">All Utilities</option>
              {utilityNames.map((name) => <option key={name} value={name}>{name}</option>)}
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
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}
              </select>
            </label>
          )}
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

        {(utilityFilter || (showBranchFilter && branchFilter) || stockTierFilter) && (
          <button
            type="button"
            onClick={() => {
              setUtilityFilter("");
              if (showBranchFilter) setBranchFilter("");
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
            <h2 className="text-base font-bold text-slate-900">Catalog Action Controls</h2>
            <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTransferOpen(true)}
              disabled={branches.length < 2}
              title={branches.length < 2 ? "At least two branches are needed to transfer stock" : undefined}
              className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs px-3 py-2.5 rounded-xl disabled:opacity-50"
            >
              <div className="flex items-center justify-center gap-1.5">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                  <path d="M4 7h11m0 0-3-3m3 3-3 3M16 13H5m0 0 3-3m-3 3 3 3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Transfer Stock
              </div>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3 py-2.5 rounded-xl"
            >
              <div className="flex items-center justify-center gap-1.5">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                  <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                </svg>  
                Add Utility
              </div>
            </button>
            </div>
          </div>
        </section>
      )}

      <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">Utilities Holdings</h2>
          <p className="text-xs text-slate-400">
            {singleBranchView
              ? "All utilities stocked at the selected branch."
              : "Utilities are grouped by item so stock across branches is easy to compare."}
          </p>
        </div>

        {singleBranchView ? (
          singleBranchRows.length > 0 && (
            isMobile ? renderMobileCards(singleBranchRows, "utility") : renderTable(singleBranchRows, "utility")
          )
        ) : (
          groupedByName.map(([name, rows]) => (
            <div key={name}>
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h3 className="text-base font-black text-slate-800 border-l-4 border-red-600 pl-3">{name}</h3>
              </div>
              <div className="pt-4">
                {isMobile ? (
                  <div className="-mt-4">{renderMobileCards(rows, "branch")}</div>
                ) : (
                  renderTable(rows, "branch")
                )}
              </div>
            </div>
          ))
        )}

        {groupedByName.length === 0 && (
          <p className="text-center text-slate-400 py-8">No utilities match the selected filters.</p>
        )}
      </section>

      {modalOpen && <Modal title={editing ? "Edit Utility" : "Add Utility"} onClose={() => setModalOpen(false)} size="compact" compact footer={<><button type="button" onClick={() => setModalOpen(false)} className={modalSecondaryButtonClass}>Cancel</button><button type="submit" form="utility-form" disabled={saving} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
              <ButtonLabel loading={saving} loadingText="Saving...">Save</ButtonLabel>
            </button></>}>
        <form id="utility-form" onSubmit={save} className="space-y-3">
          <div>
            <label htmlFor="utility-name" className={modalLabelClass}>Utility name</label>
            <input id="utility-name" list="utility-name-options" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={modalFieldClass} />
            <datalist id="utility-name-options">{[...new Set(utilities.map((row) => row.name))].map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          <div>
            <label htmlFor="utility-branch" className={modalLabelClass}>Branch</label>
            <select
              id="utility-branch"
              value={form.branchId}
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
              disabled={!isAdministrator}
              className={!isAdministrator ? modalDisabledFieldClass : modalFieldClass}
            >
              <option value="">Select Branch</option>
              {isAdministrator
                ? branches.map((branch) => <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>)
                : <option value={staffBranchId || ""}>Current Branch</option>}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="utility-original-price" className={modalLabelClass}>Original Price</label>
              <input id="utility-original-price" type="number" min="0" step="0.01" value={form.originalPrice} onChange={(e) => setForm({ ...form, originalPrice: e.target.value })} className={modalFieldClass} />
            </div>
            <div>
              <label htmlFor="utility-retail-price" className={modalLabelClass}>Retail Price</label>
              <input id="utility-retail-price" type="number" min="0" step="0.01" value={form.retailPrice} onChange={(e) => setForm({ ...form, retailPrice: e.target.value })} className={modalFieldClass} />
            </div>
          </div>
          <div>
            <label htmlFor="utility-stock" className={modalLabelClass}>Stock</label>
            <input id="utility-stock" type="number" min="0" step="1" value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} className={modalFieldClass} />
          </div>
        </form>
      </Modal>}

      {deleteTarget && <Modal title="Archive Utility" onClose={() => setDeleteTarget(null)} footer={<><button type="button" onClick={() => setDeleteTarget(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold">Cancel</button><button type="button" disabled={saving} onClick={archive} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"><ButtonLabel loading={saving} loadingText="Deleting...">Delete</ButtonLabel></button></>}><p className="text-sm text-slate-600">Archive <strong>{deleteTarget.name}</strong> for this branch?</p></Modal>}
      {mobileDetail && <InventoryDetailModal title={mobileDetail.title} onClose={() => setMobileDetail(null)} details={mobileDetail.details} onDelete={mobileDetail.onDelete} onEdit={mobileDetail.onEdit} onAddStock={mobileDetail.onAddStock} />}

      {isAdministrator && addStockTarget && (
        <AddStockModal
          itemName={addStockTarget.name}
          branchName={addStockTarget.branch_name}
          currentStock={addStockTarget.stock_quantity}
          onSubmit={(quantity) => api.addUtilityStock(addStockTarget.utility_id, { quantity, branchId: addStockTarget.branch_id })}
          onAdded={loadData}
          onClose={() => setAddStockTarget(null)}
        />
      )}

      {isAdministrator && transferOpen && (
        <TransferStockModal
          branches={branches}
          defaultFromBranchId={branchFilter || ""}
          itemTypeLabel="Utility"
          loadItems={loadTransferUtilities}
          onTransfer={({ itemId, fromBranchId, toBranchId, quantity }) =>
            api.transferUtilityStock(itemId, { fromBranchId, toBranchId, quantity })
          }
          onTransferred={loadData}
          onClose={() => setTransferOpen(false)}
        />
      )}
    </div>
  );
}
