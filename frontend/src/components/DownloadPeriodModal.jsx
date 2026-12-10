import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import ModalOverlay from './ModalOverlay';
import DownloadBranchSelect, { getDefaultDownloadBranch } from './DownloadBranchSelect';
import { getManilaYear, todayInManila } from '../utils/dates';

const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'first_half', label: 'First Half (Jan–Jun)' },
  { value: 'second_half', label: 'Second Half (Jul–Dec)' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'single', label: 'Custom Date' },
  { value: 'custom', label: 'Custom Date Range' },
];

const fieldClass = 'w-full text-sm p-2.5 border border-slate-200 rounded-xl';
const labelClass = 'block text-xs font-bold uppercase text-slate-500 mb-1';

/**
 * Shared PDF download modal with period/date filters.
 * `onDownload(periodParams)` must resolve to `{ blob, filename }`.
 */
export default function DownloadPeriodModal({
  open = true,
  onClose,
  onSuccess,
  onDownload,
  title = 'Download',
  description = 'Export to PDF for the selected period.',
  successTitle = 'Download Ready',
  successMessage = 'File downloaded successfully.',
  idPrefix = 'download-period',
  downloadLabel = 'Download PDF',
  initialBranchId = '',
}) {
  const { showToast } = useToast();
  const { canSwitchBranch, selectedBranchId } = useAuth();
  const [branchId, setBranchId] = useState(() => getDefaultDownloadBranch(initialBranchId, selectedBranchId));
  const [period, setPeriod] = useState('today');
  const [monthValue, setMonthValue] = useState(() => todayInManila().slice(0, 7));
  const [yearValue, setYearValue] = useState(String(getManilaYear()));
  const [singleDate, setSingleDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !loading) onClose?.();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const buildParams = () => {
    const params = { period };
    // Staff branch scope is enforced by the server; only administrators and
    // "All Branches" staff choose.
    if (canSwitchBranch) params.branchId = branchId;

    if (period === 'monthly') {
      if (!monthValue) {
        showToast('Month Required', 'Please select a month.', 'error');
        return null;
      }
      params.startDate = `${monthValue}-01`;
    }

    if (period === 'yearly' || period === 'first_half' || period === 'second_half') {
      if (!/^\d{4}$/.test(String(yearValue))) {
        showToast('Year Required', 'Please enter a valid year.', 'error');
        return null;
      }
      params.startDate = `${yearValue}-01-01`;
    }

    if (period === 'single') {
      if (!singleDate) {
        showToast('Date Required', 'Please select a date.', 'error');
        return null;
      }
      params.startDate = singleDate;
    }

    if (period === 'custom') {
      if (!startDate || !endDate) {
        showToast('Date Range Required', 'Select both start and end dates.', 'error');
        return null;
      }
      if (startDate > endDate) {
        showToast('Invalid Range', 'Start date cannot be after end date.', 'error');
        return null;
      }
      params.startDate = startDate;
      params.endDate = endDate;
    }

    return params;
  };

  const handleDownload = async () => {
    const params = buildParams();
    if (!params) return;

    try {
      setLoading(true);
      const { blob, filename } = await onDownload(params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      showToast(successTitle, successMessage);
      onSuccess?.();
      onClose?.();
    } catch (err) {
      showToast('Download Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const titleId = `${idPrefix}-title`;
  const showYear = period === 'yearly' || period === 'first_half' || period === 'second_half';

  return (
    <ModalOverlay open={open} onClose={onClose} closeDisabled={loading} labelledBy={titleId} size="md">
      <div className="relative p-6 space-y-4">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="absolute top-3 right-3 text-slate-400 hover:text-slate-600 text-xl font-bold disabled:opacity-50"
          aria-label="Close modal"
        >
          &times;
        </button>
        <h2 id={titleId} className="text-lg font-bold text-slate-900 pr-8">
          {title}
        </h2>
        <p className="text-xs text-slate-500">{description}</p>

        <DownloadBranchSelect
          id={`${idPrefix}-branch`}
          value={branchId}
          onChange={setBranchId}
          labelClass={labelClass}
          fieldClass={fieldClass}
        />

        <fieldset className="space-y-2">
          <p className={labelClass}>Period</p>
          <legend className="sr-only">Report period</legend>
          {PERIODS.map((item) => (
            <label key={item.value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${idPrefix}-period`}
                value={item.value}
                checked={period === item.value}
                onChange={() => setPeriod(item.value)}
              />
              {item.label}
            </label>
          ))}
        </fieldset>

        {period === 'monthly' && (
          <div>
            <label htmlFor={`${idPrefix}-month`} className={labelClass}>Month</label>
            <input
              id={`${idPrefix}-month`}
              type="month"
              value={monthValue}
              onChange={(e) => setMonthValue(e.target.value)}
              className={fieldClass}
            />
          </div>
        )}

        {showYear && (
          <div>
            <label htmlFor={`${idPrefix}-year`} className={labelClass}>Year</label>
            <input
              id={`${idPrefix}-year`}
              type="number"
              min="2000"
              max="2100"
              value={yearValue}
              onChange={(e) => setYearValue(e.target.value)}
              className={fieldClass}
            />
          </div>
        )}

        {period === 'single' && (
          <div>
            <label htmlFor={`${idPrefix}-single-date`} className={labelClass}>Date</label>
            <input
              id={`${idPrefix}-single-date`}
              type="date"
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value)}
              className={fieldClass}
            />
          </div>
        )}

        {period === 'custom' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-start-date`} className={labelClass}>Start Date</label>
              <input
                id={`${idPrefix}-start-date`}
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-end-date`} className={labelClass}>End Date</label>
              <input
                id={`${idPrefix}-end-date`}
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={fieldClass}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={loading} className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleDownload}
            className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold disabled:opacity-60"
          >
            {loading ? 'Generating...' : downloadLabel}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
