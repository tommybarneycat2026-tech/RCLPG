import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import ModalOverlay from './ModalOverlay';
import { getManilaYear } from '../utils/dates';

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

export default function DownloadSalesLogModal({ open = true, onClose, onSuccess }) {
  const { showToast } = useToast();
  const [period, setPeriod] = useState('today');
  const [monthValue, setMonthValue] = useState('');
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

  const handleDownload = async () => {
    try {
      setLoading(true);
      const params = { period };

      if (period === 'monthly') {
        if (!monthValue) {
          showToast('Month Required', 'Please select a month.', 'error');
          return;
        }
        params.startDate = `${monthValue}-01`;
      }

      if (period === 'yearly') {
        if (!yearValue) {
          showToast('Year Required', 'Please select a year.', 'error');
          return;
        }
        params.startDate = `${yearValue}-01-01`;
      }

      if (period === 'single') {
        if (!singleDate) {
          showToast('Date Required', 'Please select a date.', 'error');
          return;
        }
        params.startDate = singleDate;
      }

      if (period === 'custom') {
        if (!startDate || !endDate) {
          showToast('Date Range Required', 'Select both start and end dates.', 'error');
          return;
        }
        if (startDate > endDate) {
          showToast('Invalid Range', 'Start date cannot be after end date.', 'error');
          return;
        }
        params.startDate = startDate;
        params.endDate = endDate;
      }

      if (period === 'first_half' || period === 'second_half') {
        params.startDate = yearValue ? `${yearValue}-01-01` : '';
      }

      params.format = 'pdf';
      const { blob, filename } = await api.downloadSalesLog(params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      showToast('Log Ready', 'Sales log downloaded successfully.');
      onSuccess?.();
      onClose?.();
    } catch (err) {
      showToast('Download Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalOverlay open={open} onClose={onClose} closeDisabled={loading} labelledBy="download-log-title" size="md">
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
        <h2 id="download-log-title" className="text-lg font-bold text-slate-900 pr-8">
          Download Sales Log
        </h2>
        <p className="text-xs text-slate-500">
          Export the Customer & Sales Log to PDF for the selected period.
        </p>

        <fieldset className="space-y-2">
          <legend className="sr-only">Report period</legend>
          {PERIODS.map((item) => (
            <label key={item.value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="sales-log-period"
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
            <label htmlFor="log-month" className="block text-xs font-bold uppercase text-slate-500 mb-1">
              Month
            </label>
            <input
              id="log-month"
              type="month"
              value={monthValue}
              onChange={(e) => setMonthValue(e.target.value)}
              className="w-full text-sm p-2.5 border border-slate-200 rounded-xl"
            />
          </div>
        )}

         {period === 'yearly' && (
            <div>
              <label htmlFor="log-year" className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Year
              </label>
              <input
                id="log-year"
                type="number"
                min="2000"
                max="2100"
                value={yearValue}
                onChange={(e) => setYearValue(e.target.value)}
                className="w-full text-sm p-2.5 border border-slate-200 rounded-xl"
              />
            </div>
          )}

          {period === 'single' && (
            <div>
              <label htmlFor="log-single-date" className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Date
              </label>
              <input
                id="log-single-date"
                type="date"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                className="w-full text-sm p-2.5 border border-slate-200 rounded-xl"
              />
            </div>
          )}

          {period === 'custom' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="log-start-date" className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Start Date
                </label>
                <input
                  id="log-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full text-sm p-2.5 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="log-end-date" className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  End Date
                </label>
                <input
                  id="log-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full text-sm p-2.5 border border-slate-200 rounded-xl"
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
              {loading ? 'Generating...' : 'Download Log'}
            </button>
          </div>
      </div>
    </ModalOverlay>
  );
}
