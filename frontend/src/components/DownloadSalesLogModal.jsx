import { api } from '../api/client';
import DownloadPeriodModal from './DownloadPeriodModal';

export default function DownloadSalesLogModal({ open = true, onClose, onSuccess }) {
  return (
    <DownloadPeriodModal
      open={open}
      onClose={onClose}
      onSuccess={onSuccess}
      onDownload={(params) => api.downloadSalesLog({ ...params, format: 'pdf' })}
      title="Download Sales Log"
      description="Export the Customer & Sales Log to PDF for the selected branch and period."
      successTitle="Log Ready"
      successMessage="Sales log downloaded successfully."
      downloadLabel="Download Log"
      idPrefix="download-log"
    />
  );
}
