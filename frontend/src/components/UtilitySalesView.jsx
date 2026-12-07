import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import LoadingSpinner from "./LoadingSpinner";
import Modal from "./Modal";
import RecordUtilitySaleModal from "./RecordUtilitySaleModal";
import useIsMobile from "../hooks/useIsMobile";
import { subscribeRealtime } from "../utils/realtime";
import { DetailGrid, detailDeleteButtonClass, detailEditButtonClass } from "./DetailGrid";

export default function UtilitySalesView() {
  const { isAdministrator } = useAuth();
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [utilityName, setUtilityName] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1 });
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [mobileDetail, setMobileDetail] = useState(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getUtilitySales({ page, limit: 10, date, customerName, utilityName });
      setSales(res.data || []);
      setPagination(res.pagination || { totalPages: 1 });
    } catch (err) {
      showToast("Load Failed", err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [page, date, customerName, utilityName, showToast]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => subscribeRealtime("utility_sales:changed", loadData), [loadData]);
  useEffect(() => subscribeRealtime("utilities:changed", loadData), [loadData]);
  useEffect(() => setPage(1), [date, customerName, utilityName]);

  const openDetails = (row) => {
    setMobileDetail({
      title: "Utility Sale Details",
      details: [
        { label: "Date", value: row.date_created ? new Date(row.date_created).toLocaleString() : "-" },
        { label: "Utility", value: row.utility_name || "-" },
        { label: "Customer", value: row.customer_name || "Walk-in" },
        { label: "Type", value: row.customer_type_name || "-" },
        { label: "Quantity", value: row.sale_quantity ?? "-" },
        { label: "Unit Price", value: formatCurrency(row.unit_price) },
        { label: "Total", value: formatCurrency(row.total_amount), highlight: true },
        { label: "Branch", value: row.branch_name || "-" },
      ],
      footer: isAdministrator ? (
        <>
          <button type="button" onClick={() => { setMobileDetail(null); setDeleteTarget(row); }} className={detailDeleteButtonClass}>Delete</button>
          <button type="button" onClick={() => { setMobileDetail(null); setEditingSale(row); setSaleModalOpen(true); }} className={detailEditButtonClass}>Edit</button>
        </>
      ) : null,
    });
  };

  const deleteSale = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteUtilitySale(deleteTarget.utility_sale_id);
      showToast("Utility Sale Deleted", "Sale deleted and stock restored.");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    }
  };

  if (loading && !sales.length) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid flex-1 gap-3 md:grid-cols-3">
          <label className="text-xs font-bold uppercase text-slate-500"><span className="mb-1 block">Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" /></label>
          <label className="text-xs font-bold uppercase text-slate-500"><span className="mb-1 block">Customer</span><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>
          <label className="text-xs font-bold uppercase text-slate-500"><span className="mb-1 block">Utility</span><input value={utilityName} onChange={(e) => setUtilityName(e.target.value)} placeholder="Utility name" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>
        </div>
        <button type="button" onClick={() => { setEditingSale(null); setSaleModalOpen(true); }} className="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700">Record Utility Sale</button>
      </div>

      {isMobile ? (
        <div className="space-y-2">{sales.map((row) => (
          <button key={row.utility_sale_id} type="button" onClick={() => openDetails(row)} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm">
            <div className="flex justify-between"><span className="font-bold text-slate-800">{row.utility_name}</span><span className="font-black text-red-600">{formatCurrency(row.total_amount)}</span></div>
            <p className="mt-2 text-[11px] text-slate-500">{row.customer_name || "Walk-in"} · Qty {row.sale_quantity} · {new Date(row.date_created).toLocaleDateString()}</p>
          </button>
        ))}{!sales.length && <p className="py-8 text-center text-sm text-slate-400">No utility sales found.</p>}</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm"><table className="w-full min-w-[900px] text-left text-xs sm:text-sm whitespace-nowrap">
          <thead className="bg-red-500 font-bold uppercase tracking-wider text-slate-100"><tr><th className="p-3">Date</th><th className="p-3">Utility</th><th className="p-3">Customer</th><th className="p-3">Type</th><th className="p-3 text-center">Qty</th><th className="p-3 text-center">Unit Price</th><th className="p-3 text-center">Total</th>{isAdministrator && <th className="p-3 text-center">Actions</th>}</tr></thead>
          <tbody className="font-medium text-slate-700">{sales.map((row) => (
            <tr key={row.utility_sale_id} onClick={() => openDetails(row)} className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80"><td className="p-3">{new Date(row.date_created).toLocaleString()}</td><td className="p-3 font-bold">{row.utility_name}</td><td className="p-3">{row.customer_name || "Walk-in"}</td><td className="p-3">{row.customer_type_name || "-"}</td><td className="p-3 text-center">{row.sale_quantity}</td><td className="p-3 text-center">{formatCurrency(row.unit_price)}</td><td className="p-3 text-center font-black text-red-600">{formatCurrency(row.total_amount)}</td>{isAdministrator && <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}><button type="button" onClick={() => { setEditingSale(row); setSaleModalOpen(true); }} className="mr-2 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold">Edit</button><button type="button" onClick={() => setDeleteTarget(row)} className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-bold text-red-600">Delete</button></td>}</tr>
          ))}{!sales.length && <tr><td colSpan={isAdministrator ? 8 : 7} className="py-8 text-center text-slate-400">No utility sales found.</td></tr>}</tbody>
        </table></div>
      )}

      {pagination.totalPages > 1 && <div className="flex items-center justify-between text-xs"><button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-xl border px-3 py-2 disabled:opacity-50">Previous</button><span>Page {page} of {pagination.totalPages}</span><button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-xl border px-3 py-2 disabled:opacity-50">Next</button></div>}

      {saleModalOpen && <RecordUtilitySaleModal open={saleModalOpen} editingSale={editingSale} onClose={() => { setSaleModalOpen(false); setEditingSale(null); }} onSuccess={loadData} />}
      {deleteTarget && <Modal title="Delete Utility Sale" onClose={() => setDeleteTarget(null)} footer={<><button type="button" onClick={() => setDeleteTarget(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold">Cancel</button><button type="button" onClick={deleteSale} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Confirm Delete</button></>}><p className="text-sm text-slate-600">Delete this utility sale and restore <strong>{deleteTarget.sale_quantity}</strong> stock?</p></Modal>}
      {mobileDetail && (
        <Modal
          open={true}
          title={mobileDetail.title}
          onClose={() => setMobileDetail(null)}
          size="lg"
          compact
        >
          <DetailGrid details={mobileDetail.details} />
          {mobileDetail.footer && (
            <div className="mt-4 flex justify-end gap-2">
              {mobileDetail.footer}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
