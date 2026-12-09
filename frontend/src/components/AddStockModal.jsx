import { useState } from "react";
import Modal from "./Modal";
import { useToast } from "../context/ToastContext";
import { ButtonLabel } from "./ui/ButtonSpinner";
import {
  modalFieldClass,
  modalInfoBoxClass,
  modalLabelClass,
  modalSecondaryButtonClass,
  modalSuccessButtonClass,
} from "./formStyles";

// Adds received stock to one inventory item (LPG product or utility) in one branch.
// `onSubmit(quantity)` performs the API call; the modal handles validation and feedback.
export default function AddStockModal({ itemName, branchName, currentStock, onSubmit, onClose, onAdded }) {
  const { showToast } = useToast();
  const [quantity, setQuantity] = useState("");
  const [saving, setSaving] = useState(false);

  const amount = Number(quantity);
  const valid = quantity !== "" && Number.isInteger(amount) && amount >= 1;
  const current = Number(currentStock || 0);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!valid) {
      showToast("Validation Error", "Enter a whole number of at least 1.", "error");
      return;
    }
    try {
      setSaving(true);
      await onSubmit(amount);
      showToast("Stock Added", `Added ${amount} to ${itemName}. New stock: ${current + amount}.`);
      onAdded?.();
      onClose();
    } catch (err) {
      showToast("Add Stock Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Add Stock" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className={modalInfoBoxClass}>
          <p className="font-bold text-slate-900">{itemName}</p>
          {branchName && <p className="text-xs text-green-600 font-semibold mt-0.5">{branchName}</p>}
          <p className="mt-1 text-xs text-slate-500">
            Current stock: <span className="font-bold text-slate-800">{current}</span>
          </p>
        </div>

        <label className="block">
          <span className={modalLabelClass}>Quantity to add</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={modalFieldClass}
            placeholder="e.g. 10"
            autoFocus
            required
          />
        </label>

        <div className="rounded-xl border border-green-100 bg-green-50 p-3 text-right">
          <p className="text-[11px] font-bold uppercase text-green-700">New stock</p>
          <p className="text-xl font-black text-green-700">{valid ? current + amount : current}</p>
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={modalSecondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={!valid || saving} className={modalSuccessButtonClass}>
            <ButtonLabel loading={saving} loadingText="Adding…">Add Stock</ButtonLabel>
          </button>
        </div>
      </form>
    </Modal>
  );
}
