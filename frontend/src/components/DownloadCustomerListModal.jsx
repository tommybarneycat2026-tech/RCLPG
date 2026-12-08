import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ModalOverlay from './ModalOverlay';
import DownloadBranchSelect, { getBranchLabel, getDefaultDownloadBranch } from './DownloadBranchSelect';

const fieldClass = 'w-full text-sm p-2.5 border border-slate-200 rounded-xl disabled:bg-slate-100 disabled:text-slate-400';
const labelClass = 'block text-xs font-bold uppercase text-slate-500 mb-1';

/**
 * Customer List PDF download. Filters: Branch, Customer, Location
 * (Province, City / Municipality, Barangay) and Customer Type.
 * `initialFilters` pre-fills the form from the Customer List view.
 */
export default function DownloadCustomerListModal({
  open = true,
  onClose,
  customerTypes = [],
  includeArchived = false,
  initialFilters = {},
}) {
  const { showToast } = useToast();
  const { isAdministrator, branches, selectedBranchId } = useAuth();
  const [branchId, setBranchId] = useState(() => getDefaultDownloadBranch(initialFilters.branchId, selectedBranchId));
  const [customer, setCustomer] = useState(initialFilters.customer || '');
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [provinceCode, setProvinceCode] = useState(initialFilters.provinceCode || '');
  const [municipalityCode, setMunicipalityCode] = useState(initialFilters.municipalityCode || '');
  const [barangayCode, setBarangayCode] = useState(initialFilters.barangayCode || '');
  const [customerTypeId, setCustomerTypeId] = useState(initialFilters.customerTypeId || '');
  const [provinces, setProvinces] = useState([]);
  const [municipalities, setMunicipalities] = useState([]);
  const [barangays, setBarangays] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !loading) onClose?.();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onClose]);

  useEffect(() => {
    let active = true;
    api.getProvinces()
      .then((data) => { if (active) setProvinces(data || []); })
      .catch(() => { if (active) setProvinces([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!provinceCode) {
      setMunicipalities([]);
      return undefined;
    }
    api.getMunicipalities(provinceCode)
      .then((data) => { if (active) setMunicipalities(data || []); })
      .catch(() => { if (active) setMunicipalities([]); });
    return () => { active = false; };
  }, [provinceCode]);

  useEffect(() => {
    let active = true;
    if (!municipalityCode) {
      setBarangays([]);
      return undefined;
    }
    api.getBarangays(municipalityCode)
      .then((data) => { if (active) setBarangays(data || []); })
      .catch(() => { if (active) setBarangays([]); });
    return () => { active = false; };
  }, [municipalityCode]);

  // Customer options cascade from the Branch dropdown. Staff are scoped to
  // their own branch by the server, so no branchId is sent for them.
  useEffect(() => {
    let active = true;
    const params = { includeArchived: String(includeArchived) };
    if (isAdministrator) params.branchId = branchId || 'all';

    setCustomersLoading(true);
    api.getCustomers(params)
      .then((response) => {
        if (!active) return;
        const rows = response?.data || [];
        setCustomers(rows);
        // Keep the selection only if it still exists in this branch. The
        // initial value may be the page's search text, so match an exact name too.
        setCustomer((current) => {
          if (!current) return '';
          const match = rows.find((item) => item.customer_id === current)
            || rows.find((item) => item.name?.toLowerCase() === current.toLowerCase());
          return match?.customer_id || '';
        });
      })
      .catch(() => { if (active) setCustomers([]); })
      .finally(() => { if (active) setCustomersLoading(false); });

    return () => { active = false; };
  }, [branchId, includeArchived, isAdministrator]);

  if (!open) return null;

  const buildFilterSummary = () => {
    const parts = [];
    parts.push(`Branch: ${isAdministrator ? getBranchLabel(branchId, branches) : 'Assigned Branch'}`);
    const selectedCustomer = customers.find((item) => item.customer_id === customer);
    if (selectedCustomer) parts.push(`Customer: "${selectedCustomer.name}"`);
    const locationParts = [
      barangays.find((item) => item.code === barangayCode)?.name,
      municipalities.find((item) => item.code === municipalityCode)?.name,
      provinces.find((item) => item.code === provinceCode)?.name,
    ].filter(Boolean);
    if (locationParts.length) parts.push(`Location: ${locationParts.join(', ')}`);
    const typeName = customerTypes.find((type) => type.customer_type_id === customerTypeId)?.name;
    parts.push(`Type: ${typeName || 'All Types'}`);
    return parts.join(' | ').slice(0, 300);
  };

  const handleDownload = async () => {
    const params = {
      includeArchived: String(includeArchived),
      filterSummary: buildFilterSummary(),
    };
    if (isAdministrator) params.branchId = branchId;
    if (customer) params.customerId = customer;
    if (provinceCode) params.provinceCode = provinceCode;
    if (municipalityCode) params.municipalityCode = municipalityCode;
    if (barangayCode) params.barangayCode = barangayCode;
    if (customerTypeId) params.customerTypeId = customerTypeId;

    try {
      setLoading(true);
      const { blob, filename } = await api.downloadCustomerList(params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      showToast('Customer List Ready', 'Customer list downloaded successfully.');
      onClose?.();
    } catch (err) {
      showToast('Download Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const titleId = 'download-customers-title';
  // With "All Branches", names can repeat across branches, so show the branch.
  const showCustomerBranch = isAdministrator && (!branchId || branchId === 'all');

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
        <h2 id={titleId} className="text-lg font-bold text-slate-900 pr-8">Download Customer List</h2>
        <p className="text-xs text-slate-500">
          Export {includeArchived ? 'archived' : 'active'} customers to PDF using the filters below.
        </p>

        <DownloadBranchSelect
          id="download-customers-branch"
          value={branchId}
          onChange={(value) => { setBranchId(value); setCustomer(''); }}
          labelClass={labelClass}
          fieldClass={fieldClass}
        />

        <div>
          <label htmlFor="download-customers-customer" className={labelClass}>Customer</label>
          <select
            id="download-customers-customer"
            value={customer}
            disabled={customersLoading}
            onChange={(e) => setCustomer(e.target.value)}
            className={`${fieldClass} truncate`}
          >
            <option value="">{customersLoading ? 'Loading customers...' : 'All Customers'}</option>
            {customers.map((item) => (
              <option key={item.customer_id} value={item.customer_id}>
                {item.name}{showCustomerBranch && item.branch_name ? ` — ${item.branch_name}` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="download-customers-province" className={labelClass}>Province</label>
            <select
              id="download-customers-province"
              value={provinceCode}
              onChange={(e) => { setProvinceCode(e.target.value); setMunicipalityCode(''); setBarangayCode(''); }}
              className={`${fieldClass} truncate`}
            >
              <option value="">All Provinces</option>
              {provinces.map((province) => (
                <option key={province.code} value={province.code}>{province.name}</option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="download-customers-municipality" className={labelClass}>City / Municipality</label>
            <select
              id="download-customers-municipality"
              value={municipalityCode}
              disabled={!provinceCode}
              onChange={(e) => { setMunicipalityCode(e.target.value); setBarangayCode(''); }}
              className={`${fieldClass} truncate`}
            >
              <option value="">All</option>
              {municipalities.map((municipality) => (
                <option key={municipality.code} value={municipality.code}>{municipality.name}</option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="download-customers-barangay" className={labelClass}>Barangay</label>
            <select
              id="download-customers-barangay"
              value={barangayCode}
              disabled={!municipalityCode}
              onChange={(e) => setBarangayCode(e.target.value)}
              className={`${fieldClass} truncate`}
            >
              <option value="">All</option>
              {barangays.map((barangay) => (
                <option key={barangay.code} value={barangay.code}>
                  {barangay.name}{barangay.sub_municipality ? ` (${barangay.sub_municipality})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="download-customers-type" className={labelClass}>Type</label>
          <select
            id="download-customers-type"
            value={customerTypeId}
            onChange={(e) => setCustomerTypeId(e.target.value)}
            className={fieldClass}
          >
            <option value="">All Types</option>
            {customerTypes.map((type) => (
              <option key={type.customer_type_id} value={type.customer_type_id}>{type.name}</option>
            ))}
          </select>
        </div>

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
            {loading ? 'Generating...' : 'Download PDF'}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
