import { useEffect, useMemo, useState } from "react";
import { api, formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import Modal from "./Modal";

export default function RecordUtilitySaleModal({ open, onClose, onSuccess, editingSale = null }) {
  const { showToast } = useToast();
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
    Promise.all([api.getUtilities(), api.getCustomers({ limit: 100 })])
      .then(([utilityRes, customerRes]) => {
        setUtilities(editingSale ? (utilityRes.data || []) : (utilityRes.data || []).filter((row) => Number(row.stock_quantity) > 0));
        setCustomers(customerRes.data || []);
      })
      .catch((err) => showToast("Load Failed", err.message, "error"));
  }, [open, editingSale, showToast]);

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
    if (!Number.isInteger(qty) || qty <= 0) return showToast("Validation Error", "Quantity must be a positive whole number.", "error");
    if (!Number.isFinite(price) || price < 0) return showToast("Validation Error", "Unit price cannot be negative.", "error");
    if (!editingSale && selectedUtility && qty > Number(selectedUtility.stock_quantity)) return showToast("Insufficient Stock", `Only ${selectedUtility.stock_quantity} available.`, "error");

    try {
      setSaving(true);
      const body = { utilityId, quantity: qty, unitPrice: price, customerId: customerId || null, customerName: customerId ? "" : customerName.trim() };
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
    <Modal title={editingSale ? "Edit Utility Sale" : "Record Utility Sale"} onClose={onClose} size="lg" footer={<><button type="button" onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold">Cancel</button><button type="submit" form="utility-sale-form" disabled={saving} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">{saving ? "Saving..." : "Save"}</button></>}>
      <form id="utility-sale-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2 text-xs font-bold uppercase text-slate-500">Utility
          <select value={utilityId} onChange={(e) => setUtilityId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm">
            <option value="">Select Utility</option>{utilities.map((row) => <option key={row.utility_id} value={row.utility_id}>{row.name}</option>)}
          </select>
        </label>
        {selectedUtility && <div className="sm:col-span-2 rounded-xl bg-slate-50 p-3 text-sm"><span className="font-bold text-slate-500">Stock Available:</span> <span className="ml-2 font-black">{selectedUtility.stock_quantity}</span></div>}
        <label className="text-xs font-bold uppercase text-slate-500">Quantity<input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm" /></label>
        <label className="text-xs font-bold uppercase text-slate-500">Unit Price<input type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm" /></label>
        <label className="text-xs font-bold uppercase text-slate-500">Customer<select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm"><option value="">Walk-in / No Customer</option>{customers.map((customer) => <option key={customer.customer_id} value={customer.customer_id}>{customer.name}</option>)}</select></label>
        {!customerId && <label className="text-xs font-bold uppercase text-slate-500">Walk-in Name (optional)<input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm normal-case" /></label>}
        <div className="sm:col-span-2 rounded-xl border border-red-100 bg-red-50 p-3 text-right"><span className="text-xs font-bold uppercase text-red-500">Live Total</span><div className="text-xl font-black text-red-600">{formatCurrency(total)}</div></div>
      </form>
    </Modal>
  );
}
