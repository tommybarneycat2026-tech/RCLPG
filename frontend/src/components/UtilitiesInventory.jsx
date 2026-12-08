import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import LoadingSpinner from "./LoadingSpinner";
import Modal from "./Modal";
import ResponsiveDetailModal from "./ResponsiveDetailModal";
import useIsMobile from "../hooks/useIsMobile";
import { subscribeRealtime } from "../utils/realtime";
import { formatDateLocale, parseBusinessDate } from "../utils/dates";
import { modalLabelClass, modalFieldClass, modalSecondaryButtonClass, modalSuccessButtonClass, modalDisabledFieldClass } from "./formStyles";

const emptyForm = { name: "", originalPrice: "", retailPrice: "", stockQuantity: "0", branchId: "" };
const utilityFieldClass = "mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-700 normal-case";

export default function UtilitiesInventory() {
  const { isAdministrator, branches, admin } = useAuth();
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const [utilities, setUtilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [sort, setSort] = useState({ field: "name", direction: "asc" });
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [mobileDetail, setMobileDetail] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const pageSize = 10;

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getUtilities({ search });
      setUtilities(res.data || []);
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, showToast]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => subscribeRealtime("utilities:changed", loadData), [loadData]);

  const filtered = useMemo(() => {
    const rows = utilities.filter((row) => !branchFilter || String(row.branch_id) === String(branchFilter));
    const field = sort.field;
    return [...rows].sort((a, b) => {
      const av = field === "original_price" || field === "retail_price" || field === "stock_quantity"
        ? Number(a[field] || 0)
        : field === "created_at" ? (parseBusinessDate(a.created_at)?.getTime() ?? 0) : String(a[field] || a.name || "");
      const bv = field === "original_price" || field === "retail_price" || field === "stock_quantity"
        ? Number(b[field] || 0)
        : field === "created_at" ? (parseBusinessDate(b.created_at)?.getTime() ?? 0) : String(b[field] || b.name || "");
      const result = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv), "en", { numeric: true });
      return sort.direction === "asc" ? result : -result;
    });
  }, [utilities, branchFilter, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [search, branchFilter]);
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);

  const handleSort = (field) => setSort((prev) => ({ field, direction: prev.field === field && prev.direction === "asc" ? "desc" : "asc" }));

  const openAdd = () => {
    setEditing(null);
    setForm({
      ...emptyForm,
      branchId: branchFilter || (isAdministrator ? branches[0]?.branch_id : admin?.branchId) || "",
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
        { label: "Utility", value: row.name },
        { label: "Branch", value: row.branch_name || "-" },
        { label: "Original Price", value: formatCurrency(row.original_price) },
        { label: "Retail Price", value: formatCurrency(row.retail_price) },
        { label: "Stock", value: row.stock_quantity },
        { label: "Date Created", value: formatDateLocale(row.created_at) },
      ],
      footer: isAdministrator ? (
        <>
          <button type="button" onClick={() => { setMobileDetail(null); setDeleteTarget(row); }} className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600">Delete</button>
          <button type="button" onClick={() => { setMobileDetail(null); openEdit(row); }} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white">Edit</button>
        </>
      ) : null,
    });
  };

  const save = async (event) => {
    event.preventDefault();
    const stock = Number(form.stockQuantity);
    const original = Number(form.originalPrice);
    const retail = Number(form.retailPrice);
    if (!String(form.name).trim()) return showToast("Validation Error", "Utility name is required.", "error");
    if (!form.branchId) return showToast("Validation Error", "Branch is required.", "error");
    if (!Number.isInteger(stock) || stock < 0) return showToast("Validation Error", "Stock must be a whole number >= 0.", "error");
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

  if (loading && !utilities.length) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold uppercase text-slate-500"><span className="mb-1 block">Search Utility</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Utility name" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" />
          </label>
          {isAdministrator && (
            <label className="text-xs font-bold uppercase text-slate-500"><span className="mb-1 block">Branch</span>
              <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case">
                <option value="">All Branches</option>{branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}
              </select>
            </label>
          )}
        </div>
        {isAdministrator && <button type="button" onClick={openAdd} className="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700">Add Utility</button>}
      </div>

      {isMobile ? (
        <div className="space-y-2">{paged.map((row) => (
          <button key={`${row.branch_id}-${row.utility_id}`} type="button" onClick={() => openDetails(row)} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm">
            <div className="flex justify-between"><span className="font-bold text-slate-800">{row.name}</span><span className="font-black">{row.stock_quantity}</span></div>
            <p className="mt-2 text-[11px] text-slate-500">Retail: {formatCurrency(row.retail_price)} · {row.branch_name}</p>
          </button>
        ))}{!paged.length && <p className="py-8 text-center text-sm text-slate-400">No utilities found.</p>}</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm"><table className="w-full min-w-[900px] text-left text-xs sm:text-sm whitespace-nowrap">
          <thead className="bg-red-500 font-bold uppercase tracking-wider text-slate-100"><tr>
            <th className="cursor-pointer p-3" onClick={() => handleSort("name")}>Utility</th>
            {isAdministrator && <th className="p-3 text-center">Branch</th>}
            <th className="cursor-pointer p-3 text-center" onClick={() => handleSort("original_price")}>Original Price</th>
            <th className="cursor-pointer p-3 text-center" onClick={() => handleSort("retail_price")}>Retail Price</th>
            <th className="cursor-pointer p-3 text-center" onClick={() => handleSort("stock_quantity")}>Stock</th>
            <th className="cursor-pointer p-3 text-center" onClick={() => handleSort("created_at")}>Date Created</th>
            {isAdministrator && <th className="p-3 text-center">Actions</th>}
          </tr></thead>
          <tbody className="font-medium text-slate-700">{paged.map((row) => (
            <tr key={`${row.branch_id}-${row.utility_id}`} onClick={() => openDetails(row)} className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80">
              <td className="p-3 font-bold text-slate-800">{row.name}</td>
              {isAdministrator && <td className="p-3 text-center">{row.branch_name}</td>}
              <td className="p-3 text-center">{formatCurrency(row.original_price)}</td>
              <td className="p-3 text-center text-red-600">{formatCurrency(row.retail_price)}</td>
              <td className="p-3 text-center font-black">{row.stock_quantity}</td>
              <td className="p-3 text-center">{formatDateLocale(row.created_at)}</td>
              {isAdministrator && <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={() => openEdit(row)} className="mr-2 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold">Edit</button>
                <button type="button" onClick={() => setDeleteTarget(row)} className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-bold text-red-600">Delete</button>
              </td>}
            </tr>
          ))}{!paged.length && <tr><td colSpan={isAdministrator ? 7 : 5} className="py-8 text-center text-slate-400">No utilities found.</td></tr>}</tbody>
        </table></div>
      )}

      {filtered.length > pageSize && <div className="flex items-center justify-between text-xs"><button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-xl border px-3 py-2 disabled:opacity-50">Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-xl border px-3 py-2 disabled:opacity-50">Next</button></div>}

      {modalOpen && <Modal title={editing ? "Edit Utility" : "Add Utility"} onClose={() => setModalOpen(false)} size="compact" compact footer={<><button type="button" onClick={() => setModalOpen(false)} className={modalSecondaryButtonClass}>Cancel</button><button type="submit" form="utility-form" disabled={saving} className={modalSuccessButtonClass}>{saving ? "Saving..." : "Save"}</button></>}>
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
                : <option value={admin?.branchId || ""}>Current Branch</option>}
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

      {deleteTarget && <Modal title="Archive Utility" onClose={() => setDeleteTarget(null)} footer={<><button type="button" onClick={() => setDeleteTarget(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold">Cancel</button><button type="button" disabled={saving} onClick={archive} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">{saving ? "Deleting..." : "Delete"}</button></>}><p className="text-sm text-slate-600">Archive <strong>{deleteTarget.name}</strong> for this branch?</p></Modal>}
      {mobileDetail && <ResponsiveDetailModal title={mobileDetail.title} onClose={() => setMobileDetail(null)} details={mobileDetail.details} footer={mobileDetail.footer} />}
    </div>
  );
}
