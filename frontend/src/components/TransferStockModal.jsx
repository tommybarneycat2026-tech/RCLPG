import { useEffect, useMemo, useState } from "react";
import Modal from "./Modal";
import { useToast } from "../context/ToastContext";
import { ButtonLabel } from "./ui/ButtonSpinner";
import {
  modalFieldClass,
  modalDisabledFieldClass,
  modalInfoBoxClass,
  modalLabelClass,
  modalSecondaryButtonClass,
  modalSuccessButtonClass,
} from "./formStyles";

// True when the item matches the chosen values of the first `fieldCount` fields.
function matchesSelections(item, fields, selections, fieldCount) {
  return fields
    .slice(0, fieldCount)
    .every((field) => String(item.attrs?.[field.key]) === String(selections[field.key]));
}

// Moves stock of one inventory item (LPG product or utility) from one branch to
// another. `loadItems(branchId)` resolves to [{ id, label, stock }] for the source
// branch; `onTransfer({ itemId, fromBranchId, toBranchId, quantity })` performs the
// API call. The modal handles selection, validation and feedback.
//
// With `selectorFields` ([{ key, label, formatOption?, sortValue? }]) the item is
// picked through one dropdown per attribute instead of a single list: each item
// then carries `attrs` keyed by those fields, and each dropdown only offers values
// that still match the earlier choices. When several items share every attribute
// (e.g. LPG batches), a final "Batch" dropdown uses each item's `batchLabel`.
//
// With `loadDestinations(item, toBranchId)` (resolving to [{ id, label }]) the user
// also picks which record in the destination branch receives the stock, through a
// "Transfer To" dropdown; the choice is passed to `onTransfer` as `destinationId`.
// `newDestinationLabel` adds an option (id "new") to stock it as a new record.
export default function TransferStockModal({
  branches = [],
  defaultFromBranchId = "",
  itemTypeLabel = "Item",
  selectorFields = null,
  loadItems,
  loadDestinations = null,
  newDestinationLabel = "",
  onTransfer,
  onTransferred,
  onClose,
}) {
  const { showToast } = useToast();
  const [fromBranchId, setFromBranchId] = useState(defaultFromBranchId || "");
  const [toBranchId, setToBranchId] = useState("");
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemId, setItemId] = useState("");
  const [selections, setSelections] = useState({});
  const [quantity, setQuantity] = useState("");
  const [saving, setSaving] = useState(false);
  const useFieldSelectors = Array.isArray(selectorFields) && selectorFields.length > 0;

  useEffect(() => {
    let cancelled = false;
    setItemId("");
    setSelections({});
    setItems([]);
    if (!fromBranchId) return undefined;
    setItemsLoading(true);
    Promise.resolve(loadItems(fromBranchId))
      .then((rows) => { if (!cancelled) setItems(Array.isArray(rows) ? rows : []); })
      .catch((err) => { if (!cancelled) showToast("Load Failed", err.message, "error"); })
      .finally(() => { if (!cancelled) setItemsLoading(false); });
    return () => { cancelled = true; };
  }, [fromBranchId, loadItems, showToast]);

  // Options for each attribute dropdown, limited to items matching earlier choices.
  const fieldOptions = useMemo(() => {
    if (!useFieldSelectors) return [];
    return selectorFields.map((field, index) => {
      const values = new Map();
      items
        .filter((item) => matchesSelections(item, selectorFields, selections, index))
        .forEach((item) => {
          const value = item.attrs?.[field.key];
          if (value !== undefined && value !== null) values.set(String(value), value);
        });
      return Array.from(values.entries())
        .sort(([, a], [, b]) => {
          if (field.sortValue) return field.sortValue(a) - field.sortValue(b);
          return String(a).localeCompare(String(b), "en", { numeric: true });
        })
        .map(([key, value]) => ({ key, label: field.formatOption ? field.formatOption(value) : String(value) }));
    });
  }, [items, selections, useFieldSelectors, selectorFields]);

  const allFieldsChosen = useFieldSelectors
    && selectorFields.every((field) => selections[field.key] !== undefined && selections[field.key] !== "");
  const matchingItems = useMemo(
    () => (allFieldsChosen
      ? items.filter((item) => matchesSelections(item, selectorFields, selections, selectorFields.length))
      : []),
    [items, selections, selectorFields, allFieldsChosen],
  );

  const selectedItem = useMemo(() => {
    if (useFieldSelectors) {
      if (matchingItems.length === 1) return matchingItems[0];
      return matchingItems.find((item) => String(item.id) === String(itemId)) || null;
    }
    return items.find((item) => String(item.id) === String(itemId)) || null;
  }, [useFieldSelectors, matchingItems, items, itemId]);

  // Records in the destination branch that can receive the selected item.
  const [destinations, setDestinations] = useState([]);
  const [destinationsLoading, setDestinationsLoading] = useState(false);
  const [destinationId, setDestinationId] = useState("");
  const [showAllDestinations, setShowAllDestinations] = useState(false);
  const selectedItemId = selectedItem?.id ?? "";

  useEffect(() => {
    let cancelled = false;
    setDestinations([]);
    setDestinationId("");
    if (!loadDestinations || !selectedItemId || !toBranchId) return undefined;
    setDestinationsLoading(true);
    Promise.resolve(loadDestinations(selectedItem, toBranchId))
      .then((rows) => {
        if (cancelled) return;
        const list = Array.isArray(rows) ? rows : [];
        setDestinations(list);
        // With exactly one record and no "new" option there is nothing to choose.
        if (list.length === 1 && !newDestinationLabel) setDestinationId(String(list[0].id));
      })
      .catch((err) => { if (!cancelled) showToast("Load Failed", err.message, "error"); })
      .finally(() => { if (!cancelled) setDestinationsLoading(false); });
    return () => { cancelled = true; };
    // selectedItem is tracked through selectedItemId so a new object with the same id does not reload.
  }, [loadDestinations, selectedItemId, toBranchId, newDestinationLabel, showToast]);

  const destinationChoices = useMemo(() => {
    if (!loadDestinations) return [];
    // Records without stock are listed only when "View all products" is ticked.
    const list = destinations
      .filter((d) => showAllDestinations || Number(d.stock || 0) > 0)
      .map((d) => ({ id: String(d.id), label: d.label }));
    const hasSameRecord = destinations.some((d) => String(d.id) === String(selectedItemId));
    if (newDestinationLabel && !hasSameRecord) list.push({ id: "new", label: newDestinationLabel });
    return list;
  }, [loadDestinations, destinations, newDestinationLabel, selectedItemId, showAllDestinations]);

  const hiddenEmptyDestinations = showAllDestinations
    ? 0
    : destinations.filter((d) => Number(d.stock || 0) <= 0).length;

  const handleShowAllDestinationsChange = (checked) => {
    setShowAllDestinations(checked);
    // Unticking hides 0-stock records, so drop a choice that is no longer listed.
    if (!checked) {
      const chosen = destinations.find((d) => String(d.id) === String(destinationId));
      if (chosen && Number(chosen.stock || 0) <= 0) setDestinationId("");
    }
  };

  const needsDestination = Boolean(loadDestinations && selectedItem && toBranchId);
  const destinationValid = !needsDestination
    || (!destinationsLoading && destinationChoices.some((choice) => choice.id === destinationId));

  const handleFieldChange = (index, value) => {
    const next = {};
    selectorFields.slice(0, index).forEach((field) => { next[field.key] = selections[field.key]; });
    next[selectorFields[index].key] = value;
    setSelections(next);
    setItemId("");
    setQuantity("");
  };
  const fromBranch = branches.find((b) => String(b.branch_id) === String(fromBranchId));
  const toBranch = branches.find((b) => String(b.branch_id) === String(toBranchId));
  const destinationOptions = branches.filter((b) => String(b.branch_id) !== String(fromBranchId));

  const available = Number(selectedItem?.stock || 0);
  const amount = Number(quantity);
  const quantityValid = quantity !== "" && Number.isInteger(amount) && amount >= 1 && amount <= available;
  const valid = Boolean(fromBranchId && toBranchId && selectedItem && quantityValid && destinationValid);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!fromBranchId || !toBranchId) {
      showToast("Validation Error", "Select both a source and a destination branch.", "error");
      return;
    }
    if (!selectedItem) {
      showToast(
        "Validation Error",
        useFieldSelectors && matchingItems.length > 1
          ? "Select which batch to transfer."
          : `Select a ${itemTypeLabel.toLowerCase()} to transfer.`,
        "error",
      );
      return;
    }
    if (!destinationValid) {
      showToast("Validation Error", "Select where the stock should be transferred to.", "error");
      return;
    }
    if (!quantityValid) {
      showToast("Validation Error", `Enter a whole number between 1 and ${available}.`, "error");
      return;
    }
    try {
      setSaving(true);
      await onTransfer({
        itemId: selectedItem.id,
        fromBranchId,
        toBranchId,
        quantity: amount,
        destinationId: needsDestination ? destinationId : null,
      });
      showToast(
        "Stock Transferred",
        `Moved ${amount} of ${selectedItem.label} from ${fromBranch?.name || "source"} to ${toBranch?.name || "destination"}.`,
      );
      onTransferred?.();
      onClose();
    } catch (err) {
      showToast("Transfer Failed", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Transfer Stock" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={modalLabelClass}>From Branch</span>
            <select
              value={fromBranchId}
              onChange={(e) => {
                setFromBranchId(e.target.value);
                if (e.target.value === toBranchId) setToBranchId("");
              }}
              className={modalFieldClass}
              required
            >
              <option value="">Select Branch</option>
              {branches.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>{b.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={modalLabelClass}>To Branch</span>
            <select
              value={toBranchId}
              onChange={(e) => setToBranchId(e.target.value)}
              disabled={!fromBranchId}
              className={!fromBranchId ? modalDisabledFieldClass : modalFieldClass}
              required
            >
              <option value="">Select Branch</option>
              {destinationOptions.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>{b.name}</option>
              ))}
            </select>
          </label>
        </div>

        {useFieldSelectors ? (
          <>
            {fromBranchId && !itemsLoading && !items.length && (
              <p className="text-xs font-semibold text-red-600">No stock available in this branch.</p>
            )}
            <div className={`grid grid-cols-1 gap-3 ${selectorFields.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
              {selectorFields.map((field, index) => {
                const previousChosen = selectorFields
                  .slice(0, index)
                  .every((prev) => selections[prev.key] !== undefined && selections[prev.key] !== "");
                const disabled = !fromBranchId || itemsLoading || !items.length || !previousChosen;
                return (
                  <label key={field.key} className="block">
                    <span className={modalLabelClass}>{field.label}</span>
                    <select
                      value={selections[field.key] ?? ""}
                      onChange={(e) => handleFieldChange(index, e.target.value)}
                      disabled={disabled}
                      className={disabled ? modalDisabledFieldClass : modalFieldClass}
                      required
                    >
                      <option value="">{itemsLoading ? "Loading…" : `Select ${field.label}`}</option>
                      {fieldOptions[index]?.map((option) => (
                        <option key={option.key} value={option.key}>{option.label}</option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
            {matchingItems.length > 1 && (
              <label className="block">
                <span className={modalLabelClass}>Items From {fromBranch?.name || "source branch"}</span>
                <select
                  value={itemId}
                  onChange={(e) => { setItemId(e.target.value); setQuantity(""); }}
                  className={modalFieldClass}
                  required
                >
                  <option value="">Select {fromBranch?.name || "source branch"} Product</option>
                  {matchingItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.batchLabel || item.label} — {item.stock} in stock
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
        <label className="block">
          <span className={modalLabelClass}>{itemTypeLabel}</span>
          <select
            value={itemId}
            onChange={(e) => { setItemId(e.target.value); setQuantity(""); }}
            disabled={!fromBranchId || itemsLoading}
            className={!fromBranchId || itemsLoading ? modalDisabledFieldClass : modalFieldClass}
            required
          >
            <option value="">
              {itemsLoading
                ? "Loading…"
                : fromBranchId && !items.length
                  ? "No stock available in this branch"
                  : `Select ${itemTypeLabel}`}
            </option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} — {item.stock} in stock
              </option>
            ))}
          </select>
        </label>
        )}

        {selectedItem && (
          <div className={modalInfoBoxClass}>
            <p className="font-bold text-slate-900">{selectedItem.label}</p>
            <p className="mt-1 text-xs text-slate-500">
              Available in {fromBranch?.name || "source branch"}:{" "}
              <span className="font-bold text-slate-800">{available}</span>
            </p>
          </div>
        )}

        {loadDestinations && selectedItem && (
          <label className="block">
            <span className={modalLabelClass}>
              Transfer To{toBranch ? ` (${toBranch.name})` : ""}
            </span>
            <select
              value={destinationId}
              onChange={(e) => setDestinationId(e.target.value)}
              disabled={!toBranchId || destinationsLoading}
              className={!toBranchId || destinationsLoading ? modalDisabledFieldClass : modalFieldClass}
              required
            >
              <option value="">
                {!toBranchId
                  ? "Select a destination branch first"
                  : destinationsLoading
                    ? "Loading…"
                    : "Select where the stock goes"}
              </option>
              {destinationChoices.map((choice) => (
                <option key={choice.id} value={choice.id}>{choice.label}</option>
              ))}
            </select>
            {toBranchId && !destinationsLoading && destinations.length === 0 && (
              <span className="mt-1 block text-xs text-slate-500">
                {toBranch?.name || "The destination branch"} has no matching record yet.
              </span>
            )}
            {toBranchId && !destinationsLoading && hiddenEmptyDestinations > 0 && (
              <span className="mt-1 block text-xs text-slate-500">
                {hiddenEmptyDestinations} record{hiddenEmptyDestinations === 1 ? "" : "s"} with 0 stock hidden.
              </span>
            )}
          </label>
        )}

        {loadDestinations && selectedItem && (
          <label className="-mt-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
            <input
              type="checkbox"
              checked={showAllDestinations}
              onChange={(e) => handleShowAllDestinationsChange(e.target.checked)}
              disabled={!toBranchId}
            />
            View all products
          </label>
        )}

        <label className="block">
          <span className={modalLabelClass}>Quantity to transfer</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max={available || undefined}
            step="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            disabled={!selectedItem}
            className={!selectedItem ? modalDisabledFieldClass : modalFieldClass}
            placeholder="e.g. 5"
            required
          />
          {selectedItem && quantity !== "" && !quantityValid && (
            <span className="mt-1 block text-xs font-semibold text-red-600">
              Enter a whole number between 1 and {available}.
            </span>
          )}
        </label>

        {selectedItem && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-right">
              <p className="text-[11px] font-bold uppercase text-red-700">{fromBranch?.name || "Source"} after</p>
              <p className="text-xl font-black text-red-700">{quantityValid ? available - amount : available}</p>
            </div>
            <div className="rounded-xl border border-green-100 bg-green-50 p-3 text-right">
              <p className="text-[11px] font-bold uppercase text-green-700">Moving to {toBranch?.name || "destination"}</p>
              <p className="text-xl font-black text-green-700">+{quantityValid ? amount : 0}</p>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={modalSecondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={!valid || saving} className={modalSuccessButtonClass}>
            <ButtonLabel loading={saving} loadingText="Transferring…">Transfer Stock</ButtonLabel>
          </button>
        </div>
      </form>
    </Modal>
  );
}
