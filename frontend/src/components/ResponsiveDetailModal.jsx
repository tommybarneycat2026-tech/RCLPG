import Modal from "./Modal";
import DetailGrid from "./DetailGrid";

export default function ResponsiveDetailModal({ title, onClose, details = [], footer, layout = "boxed", highlightLabel, footerClassName }) {
  const gridDetails = highlightLabel
    ? details.map((item) => ({ ...item, highlight: item.label === highlightLabel }))
    : details;

  return (
    <Modal title={title} onClose={onClose} size="lg" compact={layout === "grid"}>
      {layout === "grid" ? (
        <DetailGrid details={gridDetails} />
      ) : (
        <dl className="space-y-2 text-sm">
          {details.map((item) => (
            <div key={item.label} className="flex flex-col gap-1 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-start sm:justify-between">
              <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{item.label}</dt>
              <dd className="text-sm font-semibold text-slate-800">
                {item.value === null || item.value === undefined || item.value === "" ? "—" : item.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {footer && (
        <div className={footerClassName || "flex flex-wrap justify-end gap-2 pt-2"}>
          {footer}
        </div>
      )}
    </Modal>
  );
}
