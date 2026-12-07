// src/components/DetailGrid.jsx
var detailGridClass = "grid grid-cols-2 gap-x-6 gap-y-3";
var detailLabelClass = "mb-1 text-xs font-semibold uppercase text-slate-500";
var detailValueClass = "text-sm text-slate-700";
var detailHighlightValueClass = "text-sm font-bold text-red-600";
var detailDeleteButtonClass = "flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700";
var detailEditButtonClass = "flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700";
function DetailItem({ label, value, highlight = false }) {
  return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("p", { className: detailLabelClass }, label), /* @__PURE__ */ React.createElement("p", { className: highlight ? detailHighlightValueClass : detailValueClass }, value ?? "-"));
}
function DetailGrid({ details = [] }) {
  return /* @__PURE__ */ React.createElement("div", { className: detailGridClass }, details.map((item) => /* @__PURE__ */ React.createElement(
    DetailItem,
    {
      key: item.label,
      label: item.label,
      value: item.value === null || item.value === void 0 || item.value === "" ? "-" : item.value,
      highlight: item.highlight
    }
  )));
}
export {
  DetailItem,
  DetailGrid as default,
  detailDeleteButtonClass,
  detailEditButtonClass,
  detailGridClass,
  detailHighlightValueClass,
  detailLabelClass,
  detailValueClass
};
