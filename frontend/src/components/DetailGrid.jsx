export const detailGridClass = "grid grid-cols-2 gap-x-6 gap-y-3";

export const detailLabelClass = "mb-1 text-xs font-semibold uppercase text-slate-500";

export const detailValueClass = "text-sm text-slate-700";

export const detailHighlightValueClass = "text-sm font-bold text-red-600";

export const detailDeleteButtonClass = "flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700";

export const detailEditButtonClass = "flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700";

export function DetailItem({ label, value, highlight = false }) {
  return (
    <div>
      <p className={detailLabelClass}>{label}</p>
      <p className={highlight ? detailHighlightValueClass : detailValueClass}>{value ?? "-"}</p>
    </div>
  );
}

export default function DetailGrid({ details = [] }) {
  return (
    <div className={detailGridClass}>
      {details.map((item) => (
        <DetailItem
          key={item.label}
          label={item.label}
          value={item.value === null || item.value === undefined || item.value === "" ? "-" : item.value}
          highlight={item.highlight}
        />
      ))}
    </div>
  );
}
