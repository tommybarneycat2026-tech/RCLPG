import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import useIsMobile from "../hooks/useIsMobile";
import ZoomThroughTransition from "./ZoomThroughTransition";
import "./BranchSelectorMenu.css";

const ALL_BRANCHES_ID = "";

// Branch-switch zoom-through of the chosen card: 24 frames at 30 fps = 0.8 s.
const ZOOM_FRAMES = 24;
const ZOOM_MS = (ZOOM_FRAMES / 30) * 1000;
// Screen wash after the zoom: white -> red, a short hold, then the red fades to reveal the page.
const WASH_RED = "#f00000";
const WASH_TO_RED_MS = 600;
const WASH_HOLD_MS = 150;
const WASH_REVEAL_MS = 900;
// Open/close slide of the panel.
const PANEL_MS = 220;

const sameId = (a, b) => String(a ?? "") === String(b ?? "");

function BranchIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`${className} shrink-0`} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 18s6-5.33 6-10A6 6 0 0 0 4 8c0 4.67 6 10 6 10Zm0-7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

// Distinguished header button that opens the branch cards panel.
export function BranchSelectorButton({ open, onClick, fullWidth = false, currentName }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={`inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm ring-1 ring-red-700/20 transition hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 ${
        open ? "bg-red-700" : ""
      } ${fullWidth ? "min-h-[44px] w-full justify-between" : ""}`}
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <BranchIcon />
        <span className="flex min-w-0 flex-col items-start leading-tight">
          <span>Branch Selector</span>
          {currentName && <span className="truncate text-[11px] font-semibold text-red-100">{currentName}</span>}
        </span>
      </span>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}

function BranchCardBody({ item, active }) {
  const inactive = item.status === "inactive";
  const hasCounts = Number.isFinite(item.staffCount) || Number.isFinite(item.customerCount);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-2">
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
            active ? "bg-red-600 text-white" : "bg-slate-100 text-slate-500"
          }`}
        >
          <BranchIcon />
        </span>
        <span className="flex flex-wrap justify-end gap-1">
          {active && (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Current
            </span>
          )}
          {inactive && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              Inactive
            </span>
          )}
        </span>
      </div>
      <span className="mt-3 line-clamp-2 break-words text-base font-black leading-tight text-slate-900">{item.name}</span>
      <span className="mt-1 flex items-center gap-1 truncate text-xs font-medium text-slate-500">
        {item.id !== ALL_BRANCHES_ID && <PinIcon />}
        <span className="truncate">{item.location || (item.id === ALL_BRANCHES_ID ? "Combined view" : "No location set")}</span>
      </span>
      {hasCounts && (
        <span className="mt-auto pt-3 text-[11px] font-semibold text-slate-400">
          {item.staffCount ?? 0} staff · {item.customerCount ?? 0} customers
        </span>
      )}
    </div>
  );
}

// Panel of branch cards (one per row of the branches table, plus "All Branches").
// Picking another branch zooms a copy of the card through the screen, washes it
// white -> red, then fades the red away to reveal the page for the new branch.
export default function BranchSelectorPanel({ open, onClose }) {
  const { isAdministrator, branches, refreshBranches, selectedBranchId, switchBranch } = useAuth();
  const isMobile = useIsMobile();
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [switching, setSwitching] = useState(null); // { item, rect } of the card zooming through
  const [wash, setWash] = useState(null); // null | "zoom" | "red" | "reveal"
  const timersRef = useRef([]);
  const closeBtnRef = useRef(null);

  const activeId = selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : ALL_BRANCHES_ID;

  const later = (fn, ms) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  useEffect(() => () => timersRef.current.forEach((id) => window.clearTimeout(id)), []);

  // Mount, then slide in on the next frame; slide out before unmounting.
  useEffect(() => {
    if (open) {
      setMounted(true);
      refreshBranches?.();
      const frame = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setVisible(false);
    const id = window.setTimeout(() => setMounted(false), PANEL_MS);
    return () => window.clearTimeout(id);
  }, [open, refreshBranches]);

  useEffect(() => {
    if (!open) return undefined;
    closeBtnRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const items = useMemo(
    () => [
      { id: ALL_BRANCHES_ID, name: "All Branches", location: "Combined view of every branch" },
      ...branches.map((branch) => ({
        id: branch.branch_id,
        name: branch.name,
        location: branch.location || "",
        status: branch.status,
        staffCount: branch.staff_count,
        customerCount: branch.customer_count,
      })),
    ],
    [branches],
  );

  if (!isAdministrator) return null;

  const handlePick = (item, event) => {
    if (switching || wash) return;
    if (sameId(item.id, activeId)) {
      onClose();
      return;
    }
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    setSwitching({ item, rect: { left, top, width, height } });
    setWash("zoom");
    // Switch right away so the page's data reloads during the zoom.
    switchBranch(item.id);
    onClose();
  };

  const handleZoomComplete = () => {
    setSwitching(null);
    setWash("red");
    later(() => {
      setWash("reveal");
      later(() => setWash(null), WASH_REVEAL_MS);
    }, WASH_TO_RED_MS + WASH_HOLD_MS);
  };

  return (
    <>
      {mounted && (
        <div className="fixed inset-x-0 bottom-0 top-24 z-[60]" role="dialog" aria-modal="true" aria-label="Branch Selector">
          <button
            type="button"
            className={`absolute inset-0 h-full w-full cursor-default transition-opacity ease-out ${
              isMobile ? "bg-slate-950/50" : "bg-slate-950/40 backdrop-blur-[2px]"
            } ${visible ? "opacity-100" : "opacity-0"}`}
            style={{ transitionDuration: `${PANEL_MS}ms` }}
            aria-label="Close branch selector"
            tabIndex={-1}
            onClick={onClose}
          />
          <div className="pointer-events-none relative mx-auto max-w-7xl px-3 pt-3 sm:px-6 lg:px-8">
            <div
              className={`pointer-events-auto ml-auto flex max-h-[calc(100vh-7.5rem)] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl transition-all ease-out xl:max-w-6xl ${
                visible ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
              }`}
              style={{ transitionDuration: `${PANEL_MS}ms` }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
                <div>
                  <p className="text-sm font-black text-slate-900">Branch Selector</p>
                  <p className="text-xs text-slate-500">Choose which branch's data to view</p>
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  aria-label="Close branch selector"
                  onClick={onClose}
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
                {items.map((item) => {
                  const active = sameId(item.id, activeId);
                  return (
                    <button
                      key={item.id || "all"}
                      type="button"
                      onClick={(event) => handlePick(item, event)}
                      aria-current={active ? "true" : undefined}
                      className={`min-h-[140px] rounded-xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 ${
                        active
                          ? "border-red-300 bg-red-50 ring-1 ring-red-200"
                          : "border-slate-200 bg-white hover:border-red-200"
                      } ${item.status === "inactive" ? "opacity-75" : ""}`}
                    >
                      <BranchCardBody item={item} active={active} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {wash && (
        <div
          className={`fixed inset-0 z-[100] ${wash === "zoom" ? "branch-selector-wash-fade-in" : ""}`}
          style={{
            backgroundColor: wash === "red" || wash === "reveal" ? WASH_RED : "#ffffff",
            opacity: wash === "reveal" ? 0 : 1,
            transition: `background-color ${WASH_TO_RED_MS}ms ease-in-out, opacity ${WASH_REVEAL_MS}ms ease-out`,
            animationDuration: `${ZOOM_MS}ms`,
          }}
          aria-hidden="true"
        />
      )}

      {switching && (() => {
        // The zoom component centers its content; shift the copy onto the original card
        // and zoom around the card's own center so it grows from where it was picked.
        const { rect, item } = switching;
        const dx = rect.left + rect.width / 2 - window.innerWidth / 2;
        const dy = rect.top + rect.height / 2 - window.innerHeight / 2;
        return (
          <div className="pointer-events-none fixed inset-0 z-[120]" role="status" aria-live="polite">
            <span className="sr-only">Switching to {item.name}</span>
            <ZoomThroughTransition
              background="transparent"
              durationInFrames={ZOOM_FRAMES}
              transformOrigin={`${rect.width / 2 + dx}px ${rect.height / 2 + dy}px`}
              onComplete={handleZoomComplete}
            >
              <div
                className={`overflow-hidden rounded-xl border border-slate-200 bg-white p-4 ${isMobile ? "shadow-lg" : "shadow-2xl"}`}
                style={{ width: rect.width, height: rect.height, transform: `translate(${dx}px, ${dy}px)` }}
              >
                <BranchCardBody item={item} active={false} />
              </div>
            </ZoomThroughTransition>
          </div>
        );
      })()}
    </>
  );
}
