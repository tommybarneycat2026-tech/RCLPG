import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Collapsible, { COLLAPSE_ICON_CLASS } from "./Collapsible";

const items = [
  { view: "lpg", label: "LPG Tanks" },
  { view: "utilities", label: "Utilities" },
];

function Chevron({ open }) {
  return (
    <svg
      className={`h-4 w-4 ${COLLAPSE_ICON_CLASS} ${open ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function DesktopInventoryNavDropdown({ navClass }) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const closeTimerRef = useRef(null);
  const active = location.pathname.startsWith("/inventory");
  const viewParam = new URLSearchParams(location.search).get("view");
  const selectedView = active
    ? (viewParam === "utilities" ? "utilities" : "lpg")
    : null;

  useEffect(() => setOpen(false), [location.pathname, location.search]);
  useEffect(() => () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  }, []);

  const openMenu = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setOpen(true);
  };

  const closeMenuAfterHover = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 180);
  };

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onMouseEnter={openMenu}
      onMouseLeave={closeMenuAfterHover}
    >
      <button
        type="button"
        className={`${navClass({ isActive: active })} inline-flex items-center gap-1.5`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={openMenu}
      >
        Inventory Catalog
        <Chevron open={open} />
      </button>

      {open && (
        <div
          role="menu"
          onMouseEnter={openMenu}
          onMouseLeave={closeMenuAfterHover}
          className="absolute left-0 top-full w-[170px] rounded-xl border border-slate-200 bg-white p-1 shadow-lg z-50"
        >
          {items.map((item) => (
            <Link
              key={item.view}
              role="menuitem"
              to={`/inventory?view=${item.view}`}
              className={`block rounded-lg px-3 py-2 text-sm font-semibold ${selectedView === item.view ? "bg-red-50 text-red-600" : "text-slate-700 hover:bg-slate-100"}`}
              onClick={() => setOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function MobileInventoryNavDropdown({ onNavigate }) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const active = location.pathname.startsWith("/inventory");
  const viewParam = new URLSearchParams(location.search).get("view");
  const selectedView = active
    ? (viewParam === "utilities" ? "utilities" : "lpg")
    : null;

  useEffect(() => setOpen(false), [location.pathname, location.search]);

  return (
    <div>
      <button
        type="button"
        className={`flex w-full min-h-[40px] items-center justify-between rounded-xl px-3 py-3 text-sm ${active ? "bg-red-50 font-bold text-red-600" : "font-semibold text-slate-600 hover:bg-slate-100"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        Inventory Catalog
        <Chevron open={open} />
      </button>
      <Collapsible open={open}>
        <div className="mt-1 space-y-1 pl-3" role="menu">
          {items.map((item) => (
            <Link
              key={item.view}
              role="menuitem"
              to={`/inventory?view=${item.view}`}
              className={`flex min-h-[40px] items-center rounded-lg px-3 py-3 text-sm font-semibold ${selectedView === item.view ? "bg-red-50 text-red-600" : "text-slate-700 hover:bg-slate-100"}`}
              onClick={onNavigate}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </Collapsible>
    </div>
  );
}
