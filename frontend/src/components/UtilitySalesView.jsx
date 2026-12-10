import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { PageSkeleton } from "./ui/skeletons";
import { ButtonLabel, PaginationButton } from "./ui/ButtonSpinner";
import Modal from "./Modal";
import ResponsiveDetailModal from "./ResponsiveDetailModal";
import RecordUtilitySaleModal from "./RecordUtilitySaleModal";
import DownloadPeriodModal from "./DownloadPeriodModal";
import useIsMobile from "../hooks/useIsMobile";
import { subscribeRealtime } from "../utils/realtime";
import { detailDeleteButtonClass, detailEditButtonClass } from "./DetailGrid";
import { formatDateLocale, formatDateTimeLocale } from "../utils/dates";

export default function UtilitySalesView() {
  const { isAdministrator, hasAllBranchAccess } = useAuth();
  const { showToast } = useToast();
  const isMobile = useIsMobile();
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [utilityName, setUtilityName] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [mobileDetail, setMobileDetail] = useState(null);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getUtilitySales({ page, limit: 10, date, customerName, utilityName });
      setSales(res.data || []);
      setPagination(res.pagination || { totalPages: 1, total: 0 });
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
        { label: "Date", value: row.date_created ? formatDateTimeLocale(row.date_created) : "-" },
        { label: "Utility", value: row.utility_name || "-" },
        { label: "Customer", value: row.customer_name || "Walk-in" },
        { label: "Type", value: row.customer_type_name || "-" },
        { label: "Quantity", value: row.sale_quantity ?? "-" },
        { label: "Unit Price", value: row.unit_price === null || row.unit_price === undefined || row.unit_price === "" ? "-" : formatCurrency(row.unit_price) },
        { label: "Total", value: row.total_amount === null || row.total_amount === undefined || row.total_amount === "" ? "-" : formatCurrency(row.total_amount), highlight: true },
        { label: "Branch", value: row.branch_name || "-" },
      ],
      layout: "grid",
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
      setDeleting(true);
      await api.deleteUtilitySale(deleteTarget.utility_sale_id);
      showToast("Utility Sale Deleted", "Sale deleted and stock restored.");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast("Delete Failed", err.message, "error");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !sales.length) return <PageSkeleton label="Loading utility sales" />;

  return (
    <section className="space-y-4 rounded-xl  bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Utility Sales</h2>
          <p className="text-xs text-slate-400">
            {pagination.total ?? 0} {(pagination.total ?? 0) === 1 ? "utility sale" : "utility sales"} total
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {(isAdministrator || hasAllBranchAccess) && (
            <button
              type="button"
              onClick={() => setDownloadModalOpen(true)}
              className="flex w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 sm:w-auto"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7M3 7l9 7 9-7M4 11h16" />
              </svg>
              Download PDF
            </button>
          )}
          <button
            type="button"
            onClick={() => { setEditingSale(null); setSaleModalOpen(true); }}
            className="flex w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 sm:w-auto"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
            </svg>
            Record Utility Sale
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>
        <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Customer</span><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>
        <label className="min-w-0 text-[11px] font-bold uppercase tracking-wider text-slate-500"><span className="mb-1 block">Utility</span><input value={utilityName} onChange={(e) => setUtilityName(e.target.value)} placeholder="Utility name" className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm normal-case" /></label>
      </div>

      {isMobile ? (
        <div className={`-mx-4 sm:-mx-6 divide-y divide-slate-200 border-t border-slate-200 ${pagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 overflow-hidden rounded-b-xl"}`}>{sales.map((row) => (
          <button key={row.utility_sale_id} type="button" onClick={() => openDetails(row)} className="block w-full cursor-pointer bg-white px-4 py-3 text-left active:bg-slate-50 sm:px-6">
            <div className="flex justify-between"><span className="font-bold text-slate-800">{row.utility_name}</span><span className="font-black text-red-600">{formatCurrency(row.total_amount)}</span></div>
            <p className="mt-2 text-[11px] text-slate-500">{row.customer_name || "Walk-in"} · Qty {row.sale_quantity} · {formatDateLocale(row.date_created)}</p>
          </button>
        ))}{!sales.length && <p className="py-8 text-center text-sm text-slate-400">No utility sales found.</p>}</div>
      ) : (
        <div className={`-mx-4 sm:-mx-6 overflow-x-auto ${pagination.totalPages > 1 ? "" : "-mb-4 sm:-mb-6 rounded-b-xl"}`}><table className="w-full min-w-[760px] text-left text-xs sm:text-sm whitespace-nowrap">
          <thead className="bg-red-500 font-bold uppercase tracking-wider text-slate-100"><tr>
            <th className="w-[18%] p-3">Date</th>
            <th className="w-[18%] p-3">Utility</th>
            <th className="w-[24%] p-3">Customer</th>
            <th className="w-[10%] p-3 text-center">Qty</th>
            <th className="w-[15%] p-3 text-center">Unit Price</th>
            <th className="w-[15%] p-3 text-center">Total</th>
          </tr></thead>
          <tbody className="font-medium text-slate-700">{sales.map((row) => (
            <tr key={row.utility_sale_id} onClick={() => openDetails(row)} className="cursor-pointer odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80">
              <td className="p-3">{formatDateTimeLocale(row.date_created)}</td>
              <td className="p-3 font-bold">{row.utility_name}</td>
              <td className="p-3">{row.customer_name || "Walk-in"}</td>
              <td className="p-3 text-center">{row.sale_quantity}</td>
              <td className="p-3 text-center">{formatCurrency(row.unit_price)}</td>
              <td className="p-3 text-center font-black text-red-600">{formatCurrency(row.total_amount)}</td>
            </tr>
          ))}{!sales.length && <tr><td colSpan={6} className="py-8 text-center text-slate-400">No utility sales found.</td></tr>}</tbody>
        </table></div>
      )}

      {pagination.totalPages > 1 && <div className={`-mx-4 sm:-mx-6 -mb-4 sm:-mb-6 rounded-b-xl flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:px-6 !mt-0`}><PaginationButton loading={loading} disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-xl border px-3 py-2 disabled:opacity-50">Previous</PaginationButton><span>Page {page} of {pagination.totalPages}</span><PaginationButton loading={loading} disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-xl border px-3 py-2 disabled:opacity-50">Next</PaginationButton></div>}

      {saleModalOpen && <RecordUtilitySaleModal open={saleModalOpen} editingSale={editingSale} onClose={() => { setSaleModalOpen(false); setEditingSale(null); }} onSuccess={loadData} />}
      {deleteTarget && <Modal title="Delete Utility Sale" onClose={() => setDeleteTarget(null)} footer={<><button type="button" onClick={() => setDeleteTarget(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold">Cancel</button><button type="button" onClick={deleteSale} disabled={deleting} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"><ButtonLabel loading={deleting} loadingText="Deleting...">Confirm Delete</ButtonLabel></button></>}><p className="text-sm text-slate-600">Delete this utility sale and restore <strong>{deleteTarget.sale_quantity}</strong> stock?</p></Modal>}
      {downloadModalOpen && (
        <DownloadPeriodModal
          open={downloadModalOpen}
          onClose={() => setDownloadModalOpen(false)}
          onDownload={(params) => api.downloadUtilitySales({ ...params, customerName, utilityName })}
          title="Download Utility Sales"
          description="Export Utility Sales to PDF for the selected branch and period. Customer and Utility filters on this page are also applied."
          successTitle="Utility Sales Ready"
          successMessage="Utility sales downloaded successfully."
          idPrefix="download-utility"
        />
      )}
      {mobileDetail && (
        <ResponsiveDetailModal
          title={mobileDetail.title}
          onClose={() => setMobileDetail(null)}
          details={mobileDetail.details}
          footer={mobileDetail.footer}
          layout="grid"
          footerClassName="mt-4 flex justify-end gap-2"
        />
      )}
    </section>
  );
}
