import { useEffect, useState } from "react";
import { Autocomplete } from "@mantine/core";
import { api, formatCurrency } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import Modal from "./Modal";
import { formatDateISO, formatDateLocale, todayInManila } from "../utils/dates";
import { ButtonLabel } from "./ui/ButtonSpinner";

const labelClass = "block text-[11px] font-bold uppercase text-slate-500 mb-1";
const inputClass = "w-full text-sm p-2.5 border border-slate-200 rounded-xl";

// Administrator-only, matching the PUT /expenses/:id route.
// Opens whenever `expense` (the row being edited) is set.
export default function EditExpenseModal({ expense, onClose, onSuccess }) {
  const { showToast } = useToast();
  const { branches } = useAuth();
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [branchId, setBranchId] = useState("");
  const [confirmData, setConfirmData] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!expense) return;
    setName(expense.expenses || "");
    setAmount(String(expense.amount ?? ""));
    setDate(formatDateISO(expense.date));
    setBranchId(expense.branch_id || "");
    setConfirmData(null);
    api
      .getExpenseCategories()
      .then((res) => setCategories(res.data || []))
      .catch(() => setCategories([]));
  }, [expense]);

  const handleReview = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    const parsedAmount = Number(amount);

    if (!trimmed) {
      showToast("Validation Error", "Please enter an expense category.", "error");
      return;
    }
    if (amount === "" || Number.isNaN(parsedAmount) || parsedAmount < 0) {
      showToast("Validation Error", "Please enter a valid non-negative amount.", "error");
      return;
    }
    if (!date) {
      showToast("Validation Error", "Please select a date.", "error");
      return;
    }
    if (!branchId) {
      showToast("Validation Error", "Please select a branch.", "error");
      return;
    }

    setConfirmData({ expenses: trimmed, amount: parsedAmount, date, branchId });
  };

  const commitUpdate = async () => {
    if (!confirmData) return;
    try {
      setSaving(true);
      await api.updateExpense(expense.expenses_id, confirmData);
      showToast("Expense Updated", "The expense has been updated successfully.");
      setConfirmData(null);
      onClose();
      onSuccess?.();
    } catch (err) {
      showToast("Update Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (!expense) return null;

  return (
    <>
      <Modal title="Edit Expense" onClose={onClose}>
        <form onSubmit={handleReview} className="space-y-4">
          <Autocomplete
            label="Expense"
            placeholder="Select or type expense"
            data={categories}
            value={name}
            onChange={setName}
            limit={10}
            withAsterisk
            classNames={{
              label: "text-[11px] font-bold uppercase text-slate-500 mb-1",
            }}
          />

          <div>
            <label htmlFor="edit-expense-amount" className={labelClass}>
              Amount
            </label>
            <input
              id="edit-expense-amount"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "-" || e.key === "e") e.preventDefault();
              }}
              className={inputClass}
              placeholder="0.00"
              required
            />
          </div>

          <div>
            <label htmlFor="edit-expense-date" className={labelClass}>
              Date
            </label>
            <input
              id="edit-expense-date"
              type="date"
              value={date}
              max={todayInManila()}
              onChange={(e) => setDate(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          <div>
            <label htmlFor="edit-expense-branch" className={labelClass}>
              Branch
            </label>
            <select
              id="edit-expense-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className={inputClass}
              required
            >
              <option value="">Select Branch</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-white text-sm font-bold bg-red-600 hover:bg-red-700"
            >
              Review Changes
            </button>
          </div>
        </form>
      </Modal>

      {confirmData && (
        <Modal
          title="Confirm Expense Update"
          onClose={() => setConfirmData(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setConfirmData(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={commitUpdate}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700"
              >
                <ButtonLabel loading={saving} loadingText="Saving...">Confirm</ButtonLabel>
              </button>
            </>
          }
        >
          <dl className="text-sm space-y-2">
            <div className="flex justify-between">
              <dt className="text-slate-500">Expense</dt>
              <dd className="font-semibold">{confirmData.expenses}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Amount</dt>
              <dd className="font-semibold text-red-600">
                {formatCurrency(confirmData.amount)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Date</dt>
              <dd>
                {formatDateLocale(confirmData.date, "en-PH", {
                  weekday: "short",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Branch</dt>
              <dd className="font-semibold">
                {branches.find((branch) => branch.branch_id === confirmData.branchId)?.name
                  || "Selected Branch"}
              </dd>
            </div>
          </dl>
        </Modal>
      )}
    </>
  );
}
