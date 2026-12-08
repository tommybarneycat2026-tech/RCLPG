import Modal from "./Modal";

// Inventory row details, styled after the Customer Details modal:
// compact modal, two-column label/value grid, solid action buttons.
// `details` entries: { label, value, accent?: boolean, full?: boolean }.
// Entries whose value is null/undefined are skipped.
export default function InventoryDetailModal({ title, details = [], onClose, onDelete, onEdit }) {
  const visibleDetails = details.filter((item) => item.value !== null && item.value !== undefined);

  return (
    <Modal open={true} title={title} onClose={onClose} size="lg" compact>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        {visibleDetails.map((item) => (
          <div key={item.label} className={item.full ? "col-span-2" : undefined}>
            <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{item.label}</p>
            <p className={item.accent ? "text-sm text-green-600 font-bold" : "text-sm text-slate-700"}>
              {item.value === "" ? "-" : item.value}
            </p>
          </div>
        ))}
      </div>

      {(onDelete || onEdit) && (
        <div className="mt-4 flex justify-end gap-2">
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              Delete
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700"
            >
              Edit
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
