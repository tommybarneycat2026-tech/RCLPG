import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, formatCurrency } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { ModalBodySkeleton, PageSkeleton } from '../components/ui/skeletons';
import Modal from '../components/Modal';
import ResponsiveDetailModal from '../components/ResponsiveDetailModal';
import DownloadCreditLogModal from '../components/DownloadCreditLogModal';
import { subscribeRealtime } from '../utils/realtime';
import useDebounce from '../hooks/useDebounce';
import useIsMobile from '../hooks/useIsMobile';
import { formatDateISO, formatDateTimeLocale, parseBusinessDate } from '../utils/dates';
import { ButtonLabel } from '../components/ui/ButtonSpinner';
import { formatWeightLabel } from "../utils/weightClass";

function CreditStatusBadge({ status }) {
  const isPaid = status === 'Paid';
  return (
    <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black uppercase ${isPaid ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
      {status}
    </span>
  );
}

function CreditDetailModal({ saleId, readOnly, onClose, onSettled }) {
  const { showToast } = useToast();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [amountToPay, setAmountToPay] = useState('');
  const [confirmSettlement, setConfirmSettlement] = useState(null);
  const [saving, setSaving] = useState(false);
  const [isManaging, setIsManaging] = useState(!readOnly);

  const loadSummary = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getCreditSummary(saleId);
      setSummary(res.data);
    } catch (err) {
      showToast('Load Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [saleId, showToast]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    const unsubscribe = subscribeRealtime('credits:changed', () => {
      loadSummary();
    });

    return () => unsubscribe();
  }, [loadSummary]);

  const handleSettlementRequest = () => {
    const amount = Number(amountToPay);
    if (!amount || amount <= 0) {
      showToast('Invalid Amount', 'Enter a valid payment amount.', 'error');
      return;
    }
    if (amount > summary.remaining_credit) {
      showToast('Invalid Amount', 'Payment exceeds remaining balance.', 'error');
      return;
    }
    setConfirmSettlement({
      amount,
      remainingBefore: summary.remaining_credit,
      remainingAfter: Number((summary.remaining_credit - amount).toFixed(2)),
    });
  };

  const commitSettlement = async () => {
    if (!confirmSettlement) return;
    try {
      setSaving(true);
      await api.createCreditPayment(saleId, confirmSettlement.amount);
      showToast('Payment Recorded', 'Installment saved successfully.');
      setConfirmSettlement(null);
      setAmountToPay('');
      onClose?.();
      onSettled?.();
    } catch (err) {
      showToast('Payment Failed', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const title = isManaging ? 'Manage Credit' : 'View Credit';

  return (
    <>
      <Modal
        title={title}
        onClose={onClose}
        size="lg"
        footer={
          !loading && summary && !isManaging && summary.remaining_credit > 0 ? (
            <button
              type="button"
              onClick={() => setIsManaging(true)}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              Manage Credit
            </button>
          ) : null
        }
      >
        {loading || !summary ? (
          <ModalBodySkeleton fields={8} columns={1} label="Loading credit details" />
        ) : (
          <div className="space-y-4">
            <dl className="text-sm space-y-2 bg-slate-50 p-4 rounded-xl">
              <div className="flex justify-between"><dt className="text-slate-500">Branch</dt><dd className="font-semibold">{summary.branch_name || '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Customer Name</dt><dd className="font-semibold">{summary.customer_name}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Type</dt><dd className="font-semibold">{summary.customer_type_name || '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Phone Number</dt><dd>{summary.phone_number || '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Invoice Reference</dt><dd className="font-mono text-xs">{summary.sale_id}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Product Details</dt><dd>{summary.product_details}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Total Cost</dt><dd className="font-bold">{formatCurrency(summary.total_cost)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Total Paid</dt><dd className="font-bold text-emerald-600">{formatCurrency(summary.total_paid)}</dd></div>
              <div className="flex justify-between border-t pt-2"><dt className="font-bold">Remaining Credit</dt><dd className="font-black text-red-600">{formatCurrency(summary.remaining_credit)}</dd></div>
            </dl>

            <div>
              <h3 className="text-xs font-bold uppercase text-slate-500 mb-2">Payment History</h3>
              <div className="overflow-x-auto border border-slate-100 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-3">Date Paid</th>
                      <th className="p-3 text-right">Balance Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.payment_history.map((row) => (
                      <tr key={row.credit_id}>
                        <td className="p-3">{formatDateTimeLocale(row.date_paid)}</td>
                        <td className="p-3 text-right font-bold">{formatCurrency(row.balance_paid)}</td>
                      </tr>
                    ))}
                    {summary.payment_history.length === 0 && (
                      <tr><td colSpan={2} className="p-3 text-center text-slate-400">No payments recorded.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {isManaging && summary.remaining_credit > 0 && (
              <div className="space-y-3 border-t pt-4">
                <div>
                  <label htmlFor="amount-to-pay" className="block text-xs font-bold uppercase text-slate-500 mb-1">Amount To Pay Now</label>
                  <input
                    id="amount-to-pay"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={summary.remaining_credit}
                    value={amountToPay}
                    onChange={(e) => setAmountToPay(e.target.value)}
                    className="w-full text-sm p-3 border border-slate-200 rounded-xl"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSettlementRequest}
                  className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 rounded-xl text-sm"
                >
                  Confirm Settlement
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {confirmSettlement && summary && (
        <Modal
          title="Confirm Settlement"
          onClose={() => setConfirmSettlement(null)}
          footer={
            <>
              <button type="button" onClick={() => setConfirmSettlement(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold">Cancel</button>
              <button type="button" disabled={saving} onClick={commitSettlement} className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold">
                <ButtonLabel loading={saving} loadingText="Processing...">Confirm Payment</ButtonLabel>
              </button>
            </>
          }
        >
          <dl className="text-sm space-y-2">
            <div className="flex justify-between"><dt className="text-slate-500">Customer Name</dt><dd className="font-semibold">{summary.customer_name}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Invoice Reference</dt><dd className="font-mono text-xs">{summary.sale_id}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Amount Being Paid</dt><dd className="font-bold text-red-600">{formatCurrency(confirmSettlement.amount)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Remaining Before Payment</dt><dd>{formatCurrency(confirmSettlement.remainingBefore)}</dd></div>
            <div className="flex justify-between border-t pt-2"><dt className="font-bold">Remaining After Payment</dt><dd className="font-black">{formatCurrency(confirmSettlement.remainingAfter)}</dd></div>
          </dl>
        </Modal>
      )}
    </>
  );
}

export default function CreditLogsPage() {
  const { showToast } = useToast();
  const { isAdministrator, hasAllBranchAccess, branches, selectedBranchId } = useAuth();
  const allBranchesSelected = !selectedBranchId || selectedBranchId === 'all';
  // Branch filter is only for administrators viewing All Branches (page remounts on branch switch).
  const showBranchFilter = isAdministrator && allBranchesSelected;
  const [credits, setCredits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [searchTermInput, setSearchTermInput] = useState('');
  const searchTerm = useDebounce(searchTermInput, 300);
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('');
  const [weightClassFilter, setWeightClassFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState(isAdministrator && !allBranchesSelected ? selectedBranchId : '');
  const pageSize = 10;
  const [activeModal, setActiveModal] = useState(null);
  const [mobileDetail, setMobileDetail] = useState(null);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [sortConfig, setSortConfig] = useState({ field: 'customer_name', direction: 'asc' });
  const isMobile = useIsMobile();
  const { user } = useAuth();

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getCredits();
      setCredits(res.data);
    } catch (err) {
      showToast('Load Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const unsubscribeCredits = subscribeRealtime('credits:changed', () => {
      loadData();
    });
    const unsubscribeSales = subscribeRealtime('sales:changed', () => {
      loadData();
    });

    return () => {
      unsubscribeCredits();
      unsubscribeSales();
    };
  }, [loadData]);

  const filteredCredits = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return credits.filter((row) => {
      // One search box covers customer name, phone number, and product.
      const matchesSearch = !query || [row.customer_name, row.phone_number, row.product_details]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));

      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'paid' ? row.credit_status === 'Paid' : row.credit_status !== 'Paid');

      const matchesDate = !dateFilter
        || formatDateISO(row.date_created) === dateFilter;

      const matchesBrand = !brandFilter || String(row.brand || '').toLowerCase() === brandFilter.toLowerCase();
      const matchesWeight = !weightClassFilter || String(row.weight_class || '') === String(weightClassFilter);
      const matchesBranch = !branchFilter
        || String(row.branch_id || '') === String(branchFilter);

      return matchesSearch && matchesStatus && matchesDate && matchesBrand && matchesWeight && matchesBranch;
    });
  }, [credits, dateFilter, searchTerm, statusFilter, brandFilter, weightClassFilter, branchFilter]);

  const sortedCredits = useMemo(() => {
    const field = sortConfig.field;
    const direction = sortConfig.direction;
    return [...filteredCredits].sort((left, right) => {
      let leftValue = left[field];
      let rightValue = right[field];
      if (field === 'date_created') {
        leftValue = left.date_created ? (parseBusinessDate(left.date_created)?.getTime() ?? 0) : 0;
        rightValue = right.date_created ? (parseBusinessDate(right.date_created)?.getTime() ?? 0) : 0;
      } else if (['total_amount', 'total_paid', 'remaining_credit'].includes(field)) {
        leftValue = Number(leftValue || 0);
        rightValue = Number(rightValue || 0);
      } else {
        leftValue = String(leftValue || '').toLowerCase();
        rightValue = String(rightValue || '').toLowerCase();
      }
      if (leftValue === rightValue) return 0;
      const comparison = leftValue < rightValue ? -1 : 1;
      return direction === 'asc' ? comparison : -comparison;
    });
  }, [filteredCredits, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(sortedCredits.length / pageSize));
  const pagedCredits = sortedCredits.slice((page - 1) * pageSize, page * pageSize);

  const handleSort = (field) => {
    setSortConfig((previous) => previous.field === field
      ? { field, direction: previous.direction === 'asc' ? 'desc' : 'asc' }
      : { field, direction: 'asc' });
    setPage(1);
  };

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  useEffect(() => {
    setPage(1);
  }, [dateFilter, searchTerm, statusFilter, brandFilter, weightClassFilter, branchFilter]);

  const brandOptions = [...new Set(credits.map((row) => row.brand).filter(Boolean))];
  const weightOptions = [...new Set(credits.map((row) => String(row.weight_class)).filter(Boolean))];
  const branchOptions = [...new Set(credits.map((row) => row.branch).filter(Boolean))];

  const openCreditDetails = (row) => {
    setMobileDetail({
      title: 'Credit Details',
      details: [
        { label: 'Branch', value: row.branch_name || '-' },
        { label: 'Customer Name', value: row.customer_name },
        { label: 'Type', value: row.customer_type_name || '-' },
        { label: 'Phone Number', value: row.phone_number || '-' },
        { label: 'Product Details', value: row.product_details },
        { label: 'Product Price', value: formatCurrency(row.total_amount) },
        { label: 'Total Paid', value: formatCurrency(row.total_paid) },
        { label: 'Remaining Credit', value: formatCurrency(row.remaining_credit) },
        { label: 'Credit Status', value: row.credit_status },
      ],
      footer: (
        <button
          type="button"
          onClick={() => {
            setMobileDetail(null);
            setActiveModal({ saleId: row.sale_id, readOnly: true });
          }}
          className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white"
        >
          {row.remaining_credit > 0 ? 'Manage Credit' : 'View Credit'}
        </button>
      ),
    });
  };

  if (loading && !credits.length) return <PageSkeleton label="Loading credit logs" />;

  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Customer Credit Register</h2>
          <p className="text-xs text-red-600 font-bold uppercase tracking-wider">UTANG DESK</p>
          <p className="text-xs text-slate-400">Track outstanding balances, installment payments, and customer credit status</p>
        </div>
        {(isAdministrator || hasAllBranchAccess) && (
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <button
            type="button"
            onClick={() => setDownloadOpen(true)}
            className="flex w-full shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50 sm:w-auto"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7M3 7l9 7 9-7M4 11h16" />
            </svg>
            Download PDF
          </button>
        </div>
        )}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end justify-end">
        <label className="text-xs font-bold uppercase tracking-wider text-slate-500 md:w-44">
          <span className="mb-1 block">Date</span>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
          />
        </label>
        <label className="text-xs font-bold uppercase tracking-wider text-slate-500 md:w-44">
          <span className="mb-1 block">Credit Status</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
          >
            <option value="all">All</option>
            <option value="unpaid">Unpaid</option>
            <option value="paid">Paid</option>
          </select>
        </label>
        {isMobile && (
          <>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
              <span className="mb-1 block">Brand</span>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                <option value="">All Brands</option>
                {brandOptions.map((brand) => (
                  <option key={brand} value={brand}>{brand}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
              <span className="mb-1 block">Weight Class</span>
              <select
                value={weightClassFilter}
                onChange={(e) => setWeightClassFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                <option value="">All Weights</option>
                {weightOptions.map((weight) => (
                  <option key={weight} value={weight}>{formatWeightLabel(weight)}</option>
                ))}
              </select>
            </label>
          </>
        )}
        {showBranchFilter && (
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 md:w-48">
            <span className="mb-1 block">Branch</span>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            >
              <option value="">All Branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="text-xs font-bold uppercase tracking-wider text-slate-500 md:w-72">
          <span className="mb-1 block">Search</span>
          <input
            type="text"
            value={searchTermInput}
            onChange={(e) => setSearchTermInput(e.target.value)}
            placeholder="Customer, number, product"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
          />
        </label>
      </div>

      {isMobile ? (
        <div className={`-mx-6 divide-y divide-slate-200 border-t border-slate-200 ${filteredCredits.length > pageSize ? "" : "-mb-6 overflow-hidden rounded-b-xl"}`}>
          {pagedCredits.map((row) => (
            <button
              key={row.sale_id}
              type="button"
              onClick={() => openCreditDetails(row)}
              className="block w-full bg-white px-6 py-3 text-left active:bg-slate-50"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold text-slate-800">{row.customer_name}</span>
                <span className="font-black text-red-600">{formatCurrency(row.remaining_credit)}</span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{row.product_details}</p>
            </button>
          ))}
          {filteredCredits.length === 0 && (
            <p className="p-4 text-center text-sm text-slate-400">
              {credits.length === 0 ? 'No credit sales recorded.' : 'No matching credit sales found.'}
            </p>
          )}
        </div>
      ) : (
        <div className={`-mx-6 overflow-x-auto ${filteredCredits.length > pageSize ? "" : "-mb-6 rounded-b-xl"}`}>
          <table className="w-full min-w-[900px] text-left text-xs sm:text-sm whitespace-nowrap">
            <thead className="bg-red-500 text-slate-100 font-bold uppercase tracking-wider">
              <tr>
                <th className="p-3 cursor-pointer" onClick={() => handleSort('branch_name')}>Branch{sortConfig.field === 'branch_name' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                <th className="p-3 cursor-pointer" onClick={() => handleSort('customer_name')}>Customer Name{sortConfig.field === 'customer_name' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                <th className="p-3 cursor-pointer" onClick={() => handleSort('product_details')}>Product Details{sortConfig.field === 'product_details' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                <th className="p-3 cursor-pointer text-center" onClick={() => handleSort('total_amount')}>Product Price{sortConfig.field === 'total_amount' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                <th className="p-3 cursor-pointer text-center" onClick={() => handleSort('total_paid')}>Total Paid{sortConfig.field === 'total_paid' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                <th className="p-3 cursor-pointer text-center" onClick={() => handleSort('remaining_credit')}>Remaining Credit{sortConfig.field === 'remaining_credit' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                <th className="p-3 cursor-pointer text-center" onClick={() => handleSort('credit_status')}>Credit Status{sortConfig.field === 'credit_status' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                {false && (
                  <th className="p-3 cursor-pointer" onClick={() => handleSort('date_created')}>Date Created{sortConfig.field === 'date_created' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}</th>
                )}
              </tr>
            </thead>
            <tbody className="font-medium text-slate-600">
              {pagedCredits.map((row) => (
                <tr
                  key={row.sale_id}
                  className="odd:bg-white even:bg-slate-50/70 hover:bg-slate-100/80 transition-colors cursor-pointer"
                  onClick={() => setActiveModal({ saleId: row.sale_id, readOnly: true })}
                >
                  <td className="p-3 font-bold text-slate-800">{row.branch_name || '-'}</td>
                  <td className="p-3 font-bold text-slate-800">{row.customer_name}</td>
                  <td className="p-3">{row.product_details}</td>
                  <td className="p-3 text-center">{formatCurrency(row.total_amount)}</td>
                  <td className="p-3 text-center text-emerald-600 font-bold">{formatCurrency(row.total_paid)}</td>
                  <td className="p-3 text-center text-red-600 font-extrabold">{formatCurrency(row.remaining_credit)}</td>
                  <td className="p-3 text-center"><CreditStatusBadge status={row.credit_status} /></td>
                </tr>
              ))}
              {filteredCredits.length === 0 && (
                <tr><td colSpan={7} className="text-center py-8 text-slate-400">{credits.length === 0 ? 'No credit sales recorded.' : 'No matching credit sales found.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {filteredCredits.length > pageSize && (
        <div className="-mx-6 -mb-6 rounded-b-xl flex items-center justify-between gap-3 px-6 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 !mt-0">
          <button
            type="button"
            onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
            disabled={page <= 1}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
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

      {mobileDetail && (
        <ResponsiveDetailModal
          title={mobileDetail.title}
          onClose={() => setMobileDetail(null)}
          details={mobileDetail.details}
          footer={mobileDetail.footer}
        />
      )}

      {activeModal && (
        <CreditDetailModal
          saleId={activeModal.saleId}
          readOnly={activeModal.readOnly}
          onClose={() => setActiveModal(null)}
          onSettled={loadData}
        />
      )}
      {downloadOpen && (
        <DownloadCreditLogModal initialBranchId={branchFilter} onClose={() => setDownloadOpen(false)} />
      )}
    </div>
  );
}
