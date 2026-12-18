import { useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import Modal from "./Modal";
import { useAuth } from "../context/AuthContext";
import { modalLabelClass, modalFieldClass, modalDisabledFieldClass, modalSecondaryButtonClass, modalSuccessButtonClass, modalInfoBoxClass, modalLiveTotalClass } from "./formStyles";
import { ButtonLabel } from "./ui/ButtonSpinner";

export default function RecordUtilitySaleModal({ open, onClose, onSuccess, editingSale = null }) {
  const { canSwitchBranch, branches, staffBranchId } = useAuth();
  const { showToast } = useToast();
  // Administrators and "All Branches" staff choose the branch; assigned staff are fixed to theirs.
  const canChooseBranch = Boolean(canSwitchBranch);
  const [branchId, setBranchId] = useState(editingSale?.branch_id || staffBranchId || (canChooseBranch ? branches[0]?.branch_id : "") || "");
  const [utilities, setUtilities] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [utilityId, setUtilityId] = useState(editingSale?.utility_id || "");
  const [quantity, setQuantity] = useState(editingSale ? String(editingSale.sale_quantity) : "1");
  const [unitPrice, setUnitPrice] = useState(editingSale ? String(editingSale.unit_price) : "");
  const [customerId, setCustomerId] = useState(editingSale?.customer_id || "");
  const [customerName, setCustomerName] = useState(editingSale?.customer_name || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBranchId(editingSale?.branch_id || staffBranchId || (canChooseBranch ? branches[0]?.branch_id : "") || "");
  }, [open, editingSale, staffBranchId, canChooseBranch, branches]);

  useEffect(() => {
    if (!open || !branchId) return;
    Promise.all([api.getUtilities({ branchId }), api.getCustomers({ limit: 100, branchId })])
      .then(([utilityRes, customerRes]) => {
        setUtilities(editingSale ? (utilityRes.data || []) : (utilityRes.data || []).filter((row) => Number(row.stock_quantity) > 0));
        setCustomers(customerRes.data || []);
      })
      .catch((err) => showToast("Load Failed", err.message, "error"));
  }, [open, editingSale, branchId, showToast]);

  useEffect(() => {
    if (!editingSale && utilityId) {
      const selected = utilities.find((row) => row.utility_id === utilityId);
      if (selected) setUnitPrice(String(selected.retail_price));
    }
  }, [utilityId, utilities, editingSale]);

  const selectedUtility = utilities.find((row) => row.utility_id === utilityId);
  const total = useMemo(() => Number(quantity || 0) * Number(unitPrice || 0), [quantity, unitPrice]);

  const submit = async (event) => {
    event.preventDefault();
    const qty = Number(quantity);
    const price = Number(unitPrice);
    if (!utilityId) return showToast("Validation Error", "Please select a utility.", "error");
    if (!branchId) return showToast("Validation Error", canChooseBranch ? "Please select a branch." : "Choose a specific branch from the branch switcher first.", "error");
    if (!Number.isInteger(qty) || qty <= 0) return showToast("Validation Error", "Quantity must be a positive whole number.", "error");
    if (!Number.isFinite(price) || price < 0) return showToast("Validation Error", "Unit price cannot be negative.", "error");
    if (!editingSale && selectedUtility && qty > Number(selectedUtility.stock_quantity)) return showToast("Insufficient Stock", `Only ${selectedUtility.stock_quantity} available.`, "error");

    try {
      setSaving(true);
      const body = { utilityId, quantity: qty, unitPrice: price, customerId: customerId || null, customerName: customerId ? "" : customerName.trim(), branchId };
      if (editingSale) await api.updateUtilitySale(editingSale.utility_sale_id, body);
      else await api.createUtilitySale(body);
      showToast(editingSale ? "Utility Sale Updated" : "Utility Sale Recorded", editingSale ? "Utility sale updated successfully." : "Utility sale recorded successfully.");
      onSuccess?.();
      onClose();
    } catch (err) {
      showToast("Save Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Modal
      title={editingSale ? "Edit Utility Sale" : "Record Utility Sale"}
      onClose={onClose}
      size="compact"
      compact
      footer={
        <>
          <button type="button" onClick={onClose} className={modalSecondaryButtonClass}>Cancel</button>
          <button type="submit" form="utility-sale-form" disabled={saving} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
            <ButtonLabel loading={saving} loadingText="Saving...">Save</ButtonLabel>
          </button>
        </>
      }
    >
      <form id="utility-sale-form" onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="utility-sale-branch" className={modalLabelClass}>Branch</label>
          <select
            id="utility-sale-branch"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setUtilityId("");
              setCustomerId("");
              setCustomerName("");
            }}
            disabled={!canChooseBranch}
            className={!canChooseBranch ? modalDisabledFieldClass : modalFieldClass}
          >
            <option value="">Select Branch</option>
            {branches.map((branch) => <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>)}
            {!canChooseBranch && staffBranchId && !branches.length && (
              <option value={staffBranchId}>Current Branch</option>
            )}
          </select>
        </div>
        <div>
          <label htmlFor="utility-sale-utility" className={modalLabelClass}>Utility</label>
          <select id="utility-sale-utility" value={utilityId} onChange={(e) => setUtilityId(e.target.value)} className={modalFieldClass}>
            <option value="">Select Utility</option>{utilities.map((row) => <option key={row.utility_id} value={row.utility_id}>{row.name}</option>)}
          </select>
        </div>
        {selectedUtility && (
          <div className={modalInfoBoxClass}>
            <span className="font-bold text-slate-500">Stock Available:</span>
            <span className="ml-2 font-black text-slate-700">{selectedUtility.stock_quantity}</span>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="utility-sale-quantity" className={modalLabelClass}>Quantity</label>
            <input id="utility-sale-quantity" type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={modalFieldClass} />
          </div>
          <div>
            <label htmlFor="utility-sale-unit-price" className={modalLabelClass}>Unit Price</label>
            <input id="utility-sale-unit-price" type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className={modalFieldClass} />
          </div>
        </div>
        <div>
          <label htmlFor="utility-sale-customer" className={modalLabelClass}>Customer</label>
          <select id="utility-sale-customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={modalFieldClass}><option value="">Walk-in / No Customer</option>{customers.map((customer) => <option key={customer.customer_id} value={customer.customer_id}>{customer.name}</option>)}</select>
        </div>
        {!customerId && (
          <div>
            <label htmlFor="utility-sale-walk-in-name" className={modalLabelClass}>Walk-in Name (optional)</label>
            <input id="utility-sale-walk-in-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" className={modalFieldClass} />
          </div>
        )}
        <div className={modalLiveTotalClass}>
          <span className="text-[11px] font-bold uppercase text-red-500">Live Total</span>
          <div className="text-lg font-black text-red-600">{formatCurrency(total)}</div>
        </div>
      </form>
    </Modal>
  );
}
