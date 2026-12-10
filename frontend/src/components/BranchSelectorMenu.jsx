import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import useIsMobile from "../hooks/useIsMobile";
import "./BranchSelectorMenu.css";

const ALL_BRANCHES_ID = "";

// Branch switch: a red circle grows from the picked card until it covers the screen,
// then the red fades into a dim backdrop and a "You are now in …" modal pops up.
const CIRCLE_RED = "#dc2626";
const CIRCLE_GROW_MS = 1400;
const RED_FADE_MS = 500;
const REVEAL_MS = 300;
// Open/close of the panel.
const PANEL_MS = 320;
const CARD_STAGGER_MS = 45;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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

// Mobile card: one row (icon, name/location/counts, badges) so several branches fit on screen.
function BranchCardBodyCompact({ item, active }) {
  const inactive = item.status === "inactive";
  const hasCounts = Number.isFinite(item.staffCount) || Number.isFinite(item.customerCount);
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          active ? "bg-red-600 text-white" : "bg-slate-100 text-slate-500"
        }`}
      >
        <BranchIcon />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-black leading-snug text-slate-900">{item.name}</span>
        <span className="flex min-w-0 items-center gap-1 text-xs font-medium leading-snug text-slate-500">
          {item.id !== ALL_BRANCHES_ID && <PinIcon />}
          <span className="truncate">{item.location || (item.id === ALL_BRANCHES_ID ? "Combined view" : "No location set")}</span>
        </span>
        {hasCounts && (
          <span className="text-[11px] font-semibold leading-snug text-slate-400">
            {item.staffCount ?? 0} staff · {item.customerCount ?? 0} customers
          </span>
        )}
      </span>
      {(active || inactive) && (
        <span className="flex shrink-0 flex-col items-end gap-1">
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
      )}
    </div>
  );
}

// Panel of branch cards (one per row of the branches table, plus "All Branches").
// Picking another branch grows a red circle from the card until it fills the screen,
// then the selector closes, the red fades to a dim backdrop and a confirmation modal shows.
export default function BranchSelectorPanel({ open, onClose }) {
  const { canSwitchBranch, branches, refreshBranches, selectedBranchId, switchBranch } = useAuth();
  const isMobile = useIsMobile();
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  // { item, x, y, phase: "grow" | "modal" | "reveal" } while a branch switch plays.
  const [transition, setTransition] = useState(null);
  const timersRef = useRef([]);
  const closeBtnRef = useRef(null);
  const circleRef = useRef(null);
  const continueBtnRef = useRef(null);
  // Latest values for callbacks that must not restart the circle animation effect.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const transitionRef = useRef(transition);
  transitionRef.current = transition;

  const activeId = selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : ALL_BRANCHES_ID;

  const later = (fn, ms) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  useEffect(() => () => timersRef.current.forEach((id) => window.clearTimeout(id)), []);

  const phase = transition?.phase;
  const originX = transition?.x;
  const originY = transition?.y;

  // Grow the red circle from the picked card until it covers every corner of the screen.
  useEffect(() => {
    if (phase !== "grow" || !circleRef.current) return undefined;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const radius = Math.ceil(Math.hypot(Math.max(originX, w - originX), Math.max(originY, h - originY))) + 2;
    const at = `at ${originX}px ${originY}px`;
    const animation = circleRef.current.animate(
      [{ clipPath: `circle(0px ${at})` }, { clipPath: `circle(${radius}px ${at})` }],
      { duration: prefersReducedMotion() ? 1 : CIRCLE_GROW_MS, easing: "cubic-bezier(0.55, 0, 0.35, 1)", fill: "forwards" },
    );
    // Once the screen is fully red, close the selector behind it and show the modal.
    animation.onfinish = () => {
      setTransition((t) => (t ? { ...t, phase: "modal" } : t));
      onCloseRef.current();
    };
    return () => animation.cancel();
  }, [phase, originX, originY]);

  const finishTransition = () => {
    if (phase !== "modal") return;
    setTransition((t) => (t ? { ...t, phase: "reveal" } : t));
    later(() => setTransition(null), REVEAL_MS);
  };

  useEffect(() => {
    if (phase !== "modal") return undefined;
    continueBtnRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        finishTransition();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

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
      // The selector stays open while the circle grows; ignore Escape until it is done.
      if (event.key === "Escape" && !transitionRef.current) onClose();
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

  if (!canSwitchBranch) return null;

  const handlePick = (item, event) => {
    if (transition) return;
    if (sameId(item.id, activeId)) {
      onClose();
      return;
    }
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    setTransition({ item, x: left + width / 2, y: top + height / 2, phase: "grow" });
    // Switch right away so the page's data reloads behind the red circle.
    // The selector stays open until the circle covers the screen.
    switchBranch(item.id);
  };

  return (
    <>
      {mounted && (
        <div
          // Mobile: full-screen so the backdrop also covers the header. Desktop: drops down below the header.
          className={`fixed z-[60] ${isMobile ? "inset-0 h-dvh" : "inset-x-0 bottom-0 top-24"}`}
          role="dialog"
          aria-modal="true"
          aria-label="Branch Selector"
        >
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
          <div
            className={`pointer-events-none relative mx-auto ${
              isMobile ? "flex h-full items-center p-3" : "max-w-7xl px-3 pt-3 sm:px-6 lg:px-8"
            }`}
          >
            <div
              className={`pointer-events-auto ml-auto flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl transition-all xl:max-w-6xl ${
                isMobile ? "max-h-full origin-center" : "max-h-[calc(100vh-7.5rem)] origin-top-right"
              } ${
                visible ? "translate-y-0 scale-100 opacity-100" : "-translate-y-4 scale-95 opacity-0"
              }`}
              style={{ transitionDuration: `${PANEL_MS}ms`, transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)" }}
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
              <div className="grid min-h-0 grid-cols-1 gap-2 overflow-y-auto overscroll-contain p-3 sm:grid-cols-2 sm:gap-3 sm:p-5 lg:grid-cols-4">
                {items.map((item, index) => {
                  const active = sameId(item.id, activeId);
                  return (
                    <button
                      key={item.id || "all"}
                      type="button"
                      onClick={(event) => handlePick(item, event)}
                      aria-current={active ? "true" : undefined}
                      style={{ animationDelay: `${80 + Math.min(index, 12) * CARD_STAGGER_MS}ms` }}
                      className={`branch-selector-card-in rounded-xl border text-left ${isMobile ? "p-3" : "min-h-[140px] p-4"} transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 ${
                        active
                          ? "border-red-300 bg-red-50 ring-1 ring-red-200"
                          : "border-slate-200 bg-white hover:border-red-200"
                      } ${item.status === "inactive" ? "opacity-75" : ""}`}
                    >
                      {isMobile ? (
                        <BranchCardBodyCompact item={item} active={active} />
                      ) : (
                        <BranchCardBody item={item} active={active} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {transition && (
        <div
          className="fixed inset-0 z-[100]"
          style={{
            opacity: transition.phase === "reveal" ? 0 : 1,
            transition: `opacity ${REVEAL_MS}ms ease-out`,
            pointerEvents: transition.phase === "reveal" ? "none" : "auto",
          }}
        >
          {/* Dim backdrop behind the modal: the page stays half visible through it. */}
          <div
            className={`absolute inset-0 ${isMobile ? "bg-slate-950/50" : "bg-slate-950/40 backdrop-blur-[2px]"}`}
            style={{
              opacity: transition.phase === "grow" ? 0 : 1,
              transition: `opacity ${RED_FADE_MS}ms ease-out`,
            }}
            aria-hidden="true"
          />
          {/* Red circle: grows over the open selector, then fades out once it covers the screen. */}
          <div
            ref={circleRef}
            className="absolute inset-0"
            style={{
              backgroundColor: CIRCLE_RED,
              clipPath: transition.phase === "grow" ? `circle(0px at ${transition.x}px ${transition.y}px)` : "none",
              opacity: transition.phase === "grow" ? 1 : 0,
              transition: `opacity ${RED_FADE_MS}ms ease-out`,
            }}
            aria-hidden="true"
          />
          {transition.phase === "grow" && (
            <span className="sr-only" role="status" aria-live="polite">
              Switching to {transition.item.name}
            </span>
          )}
          {transition.phase !== "grow" && (
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="branch-switch-title"
                className="branch-selector-modal-pop w-full max-w-sm rounded-xl border border-red-200 bg-white p-6 text-center shadow-2xl"
              >
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <BranchIcon className="h-7 w-7" />
                </span>
                <p className="mt-4 text-sm font-semibold uppercase tracking-wider text-slate-500">You are now in</p>
                <h2 id="branch-switch-title" className="mt-1 break-words text-2xl font-black text-slate-900">
                  {transition.item.name} Branch
                </h2>
                {transition.item.location && (
                  <p className="mt-1 text-xs font-medium text-slate-500">{transition.item.location}</p>
                )}
                <button
                  ref={continueBtnRef}
                  type="button"
                  onClick={finishTransition}
                  className={`mt-6 w-full rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 ${
                    isMobile ? "min-h-[44px]" : ""
                  }`}
                >
                  Continue
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
