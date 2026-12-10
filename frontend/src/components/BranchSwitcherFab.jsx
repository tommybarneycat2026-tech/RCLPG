import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Folder from "./Folder";
import { useAuth } from "../context/AuthContext";
import useIsMobile from "../hooks/useIsMobile";
import ZoomThroughTransition from "./ZoomThroughTransition";
import "./BranchSwitcherFab.css";

const ALL_BRANCHES_ID = "";

// Card typography is sized in folder units (px per 1.0 of Folder `size`) so it
// stays proportional to the paper however large the folder is rendered.
function BranchCard({ name, location, active, unit }) {
  return (
    <div
      className={`flex h-full flex-col ${active ? "bg-red-50" : "bg-white"}`}
      style={{ padding: 15 * unit }}
    >
      <span
        className={`font-bold uppercase tracking-wider ${active ? "text-red-600" : "text-slate-400"}`}
        style={{ fontSize: 12.5 * unit }}
      >
        {active ? "Current" : "Switch to"}
      </span>
      <span
        className="line-clamp-3 break-words font-black leading-tight text-slate-900"
        style={{ fontSize: 22.5 * unit, marginTop: 7.5 * unit }}
      >
        {name}
      </span>
      {location && (
        <span className="mt-auto truncate font-medium text-slate-500" style={{ fontSize: 13.75 * unit }}>
          {location}
        </span>
      )}
    </div>
  );
}

// Book-mode folder geometry (see Folder.jsx measureFolder): 180 wide, 20 tab + 232 body tall.
const FOLDER_W = 180;
const FOLDER_H = 252;
const MOVE_MS = 450; // corner <-> center travel
const CLOSE_MS = 550; // time for the book cover to settle shut before travelling back
const CENTER_SCALE = 1.3;
// How much larger the folder and its papers get at the center.
const OPEN_SCALE = 3;
// Corner icon size, in Folder `size` units (about 79px wide on desktop, 65px on mobile).
const ICON_SIZE = { desktop: 0.8 * 0.55, mobile: 0.72 * 0.5 };

// The folder is rendered at exactly the size it shows at in the center (never larger),
// and only shrunk for the corner icon. Oversized layers scaled down are what made
// phones drop frames, so the render size is capped by what fits the viewport.
const fitFolderSize = (isMobile) => {
  if (typeof window === "undefined") return 1;
  const max = (isMobile ? 0.72 : 0.8) * OPEN_SCALE * CENTER_SCALE;
  const fit = Math.min(
    (window.innerWidth - 32) / (FOLDER_W * 2),
    (window.innerHeight - 64) / (FOLDER_H * 1.1),
  );
  return Math.round(Math.max(0.5, Math.min(max, fit)) * 100) / 100;
};
// Branch-switch zoom-through of the chosen card: 24 frames at 30 fps = 0.8 s.
const ZOOM_FRAMES = 24;
const ZOOM_MS = (ZOOM_FRAMES / 30) * 1000;
// Screen wash after the zoom: white -> red while the folder closes and returns hidden
// underneath it, a short hold, then the red slowly fades to reveal the page.
const WASH_RED = "#f00000"; // same red as the folder
const WASH_TO_RED_MS = CLOSE_MS + MOVE_MS; // matches the folder's hidden close + return
const WASH_HOLD_MS = 150;
const WASH_REVEAL_MS = 900;
// Cards shown at once in the opened folder; more than this turns the row into a carousel.
const CAROUSEL_VISIBLE = 3;
const SWIPE_PX = 40;
// Above this many carousel positions the dots give way to a "1–3 of N" counter.
const MAX_DOTS = 8;
// The idle icon can be dragged anywhere on screen; its offset from the bottom-right
// corner is remembered between visits.
const FAB_POS_KEY = "rclpg_branch_fab_pos";
const DRAG_PX = 6; // movement before a press on the icon becomes a drag
const SNAP_MS = 380; // slide to the nearest edge after a drop

const readFabPos = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(FAB_POS_KEY) || "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { x: saved.x, y: saved.y };
  } catch {
    // Ignore a corrupt saved position.
  }
  return { x: 0, y: 0 };
};

// Where the icon may go, as offsets from its home in the bottom-right corner. The anchor
// sits there with a 16px margin (24px from the sm breakpoint) and the icon fills its
// bottom-right area. Every edge keeps that same margin, and the top edge is the bottom
// of the sticky app header so the icon can never sit over it.
const fabBounds = (isMobile) => {
  const margin = window.innerWidth >= 640 ? 24 : 16;
  const iconScale = isMobile ? ICON_SIZE.mobile : ICON_SIZE.desktop;
  const iconW = FOLDER_W * iconScale;
  const iconH = FOLDER_H * iconScale;
  const header = document.querySelector("header");
  const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  return {
    minX: Math.min(0, 2 * margin + iconW - window.innerWidth),
    maxX: 0,
    minY: Math.min(0, headerBottom + 2 * margin + iconH - window.innerHeight),
    maxY: 0,
  };
};

// Keeps the icon on screen and below the header (used while dragging).
const clampFabPos = (pos, isMobile) => {
  if (typeof window === "undefined") return pos;
  const b = fabBounds(isMobile);
  return {
    x: Math.min(b.maxX, Math.max(b.minX, pos.x)),
    y: Math.min(b.maxY, Math.max(b.minY, pos.y)),
  };
};

// Moves the icon flush against whichever edge (left, right, top below the header,
// bottom) is nearest, keeping its position along that edge.
const snapFabPos = (pos, isMobile) => {
  if (typeof window === "undefined") return pos;
  const b = fabBounds(isMobile);
  const c = clampFabPos(pos, isMobile);
  const edges = [
    { gap: c.x - b.minX, pos: { x: b.minX, y: c.y } },
    { gap: b.maxX - c.x, pos: { x: b.maxX, y: c.y } },
    { gap: c.y - b.minY, pos: { x: c.x, y: b.minY } },
    { gap: b.maxY - c.y, pos: { x: c.x, y: b.maxY } },
  ];
  return edges.reduce((best, edge) => (edge.gap < best.gap ? edge : best)).pos;
};

// Floating bottom-right branch switcher for administrators.
// Stages: idle (small icon in the corner) -> centering (travels to the middle of
// the screen and scales up) -> open (book opens, branch cards spread out)
// -> closing (book shuts) -> returning (travels back to the corner) -> idle.
// Picking another branch adds "switching" between open and closing: the folder stays
// open while a copy of the chosen card zooms through the screen from where it sits.
// A full-screen "wash" layer (above the folder, below the zooming card) runs alongside:
// zoom (fades to white) -> red (folder closes and returns, hidden) -> reveal -> gone.
export default function BranchSwitcherFab() {
  const { canSwitchBranch, branches, refreshBranches, selectedBranchId, switchBranch } = useAuth();
  const isMobile = useIsMobile();
  const [stage, setStage] = useState("idle");
  const [offset, setOffset] = useState({ x: 0, y: 0, scale: 1 });
  const [switching, setSwitching] = useState(null); // { item, rect } of the card zooming through
  const [wash, setWash] = useState(null); // null | "zoom" | "red" | "reveal"
  const [carouselStart, setCarouselStart] = useState(0); // first card shown in the open row
  const anchorRef = useRef(null);
  const timerRef = useRef(0);
  const washTimerRef = useRef(0);
  const swipeRef = useRef(null); // { id, x, y, moved } while a pointer is down on the folder
  const suppressClickRef = useRef(false);
  const [fabPos, setFabPos] = useState(() => clampFabPos(readFabPos(), isMobile));
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null); // { id, x, y, origin, moved } while the idle icon is pressed
  const snapUntilRef = useRef(0); // end of the current snap-to-edge slide

  // Keep the icon on an edge, on screen and below the header when the viewport or
  // icon size changes (also settles a saved position once the header has mounted).
  useEffect(() => {
    const reclamp = () => setFabPos((current) => {
      if (dragRef.current?.moved) return current;
      const next = snapFabPos(current, isMobile);
      return next.x === current.x && next.y === current.y ? current : next;
    });
    reclamp();
    window.addEventListener("resize", reclamp);
    return () => window.removeEventListener("resize", reclamp);
  }, [isMobile]);

  // Remember where the icon was dropped (not every frame of the drag).
  useEffect(() => {
    if (dragging) return;
    try {
      localStorage.setItem(FAB_POS_KEY, JSON.stringify(fabPos));
    } catch {
      // Position just isn't remembered if storage is unavailable.
    }
  }, [fabPos, dragging]);

  const [size, setSize] = useState(() => fitFolderSize(isMobile));
  const folderW = FOLDER_W * size;
  const folderH = FOLDER_H * size;

  // Re-fit the render size to the viewport, but only while parked in the corner so
  // the folder never changes geometry mid-animation.
  const stageRef = useRef(stage);
  stageRef.current = stage;
  useEffect(() => {
    const refit = () => {
      if (stageRef.current === "idle") setSize(fitFolderSize(isMobile));
    };
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, [isMobile, stage]);

  // Distance from the corner anchor to the viewport center, and how large the folder
  // can get while the opened book spread (twice the folder width) still fits on screen.
  const measureCenter = useCallback(() => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setOffset({
      x: vw / 2 - (rect.left + rect.width / 2),
      y: vh / 2 - (rect.top + rect.height / 2),
      scale: Math.min(1, (vw - 32) / (folderW * 2), (vh - 64) / (folderH * 1.1)),
    });
  }, [folderW, folderH]);

  const schedule = (next, delay) => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setStage(next), delay);
  };

  const requestOpen = () => {
    if (stage !== "idle" || wash) return;
    // Still sliding to an edge: the travel to the center would start from a moving spot.
    if (performance.now() < snapUntilRef.current) return;
    // Pick up branches added, renamed or deactivated since the list was last loaded.
    refreshBranches?.();
    // Open the carousel on the current branch's card.
    const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId));
    setCarouselStart(Math.max(0, Math.min(activeIndex - 1, items.length - CAROUSEL_VISIBLE)));
    measureCenter();
    setStage("centering");
    schedule("open", MOVE_MS);
  };

  const closeFolder = (onReturned) => {
    setStage("closing");
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setStage("returning");
      timerRef.current = window.setTimeout(() => {
        setStage("idle");
        onReturned?.();
      }, MOVE_MS);
    }, CLOSE_MS);
  };

  // Called once the folder is back in the corner (the screen is fully red by then).
  const revealPage = () => {
    window.clearTimeout(washTimerRef.current);
    washTimerRef.current = window.setTimeout(() => {
      setWash("reveal");
      washTimerRef.current = window.setTimeout(() => setWash(null), WASH_REVEAL_MS);
    }, WASH_HOLD_MS);
  };

  const requestClose = () => {
    if (stage === "open") {
      closeFolder();
    } else if (stage === "centering") {
      // Clicked away before the book opened: just travel back.
      setStage("returning");
      schedule("idle", MOVE_MS);
    }
  };

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
      window.clearTimeout(washTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (stage === "idle") return undefined;
    window.addEventListener("resize", measureCenter);
    return () => window.removeEventListener("resize", measureCenter);
  }, [stage, measureCenter]);

  const activeId = selectedBranchId && selectedBranchId !== "all" ? selectedBranchId : ALL_BRANCHES_ID;

  const items = useMemo(() => {
    const options = [
      { id: ALL_BRANCHES_ID, name: "All Branches", location: "Combined view" },
      ...branches.map((branch) => ({
        id: branch.branch_id,
        name: branch.name,
        location: branch.status === "inactive" ? "Inactive" : branch.location || "",
      })),
    ];
    return options.map((option) => ({
      ...option,
      title: option.name,
      content: (
        <BranchCard name={option.name} location={option.location} active={option.id === activeId} unit={size} />
      ),
    }));
  }, [branches, activeId, size]);

  const hasCarousel = items.length > CAROUSEL_VISIBLE;
  const maxStart = Math.max(0, items.length - CAROUSEL_VISIBLE);
  const start = Math.min(carouselStart, maxStart);
  const carousel = useMemo(
    () => (hasCarousel ? { start, visible: CAROUSEL_VISIBLE } : null),
    [hasCarousel, start],
  );
  const canBrowse = hasCarousel && stage === "open";

  const shiftCarousel = useCallback(
    (delta) => setCarouselStart((current) => Math.max(0, Math.min(maxStart, Math.min(current, maxStart) + delta))),
    [maxStart],
  );

  // Folder's own Escape/outside-click closing is turned off (so the carousel controls
  // can be used without closing it); Escape and the arrow keys are handled here.
  const keyActionsRef = useRef({});
  keyActionsRef.current = { canBrowse, shiftCarousel, close: () => requestClose() };
  useEffect(() => {
    if (stage === "idle") return undefined;
    const onKey = (event) => {
      const actions = keyActionsRef.current;
      if (event.key === "Escape") {
        actions.close();
      } else if (actions.canBrowse && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        actions.shiftCarousel(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [stage]);

  // Swipe (touch) or drag (mouse) across the open folder to move the carousel.
  const handleSwipeDown = (event) => {
    suppressClickRef.current = false;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (stage === "idle" && !wash) {
      dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: fabPos, moved: false };
      return;
    }
    if (!canBrowse) return;
    swipeRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };

  // Dragging the idle icon: follows the pointer 1:1 and stays on screen.
  const handleDragMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return false;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_PX) return true;
      drag.moved = true;
      setDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Without capture the drag still works while the pointer stays over the icon.
      }
    }
    setFabPos(clampFabPos({ x: drag.origin.x + dx, y: drag.origin.y + dy }, isMobile));
    return true;
  };

  const endDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return false;
    dragRef.current = null;
    if (drag.moved) {
      // Dropping the icon must not also open the folder.
      suppressClickRef.current = true;
      setDragging(false);
      setFabPos((current) => snapFabPos(current, isMobile));
      snapUntilRef.current = performance.now() + SNAP_MS;
    }
    return true;
  };

  const handleSwipeMove = (event) => {
    if (handleDragMove(event)) return;
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== event.pointerId || swipe.moved) return;
    if (Math.abs(event.clientX - swipe.x) > 10) {
      swipe.moved = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is only a nicety so the swipe can end outside the folder.
      }
    }
  };

  const handleSwipeUp = (event) => {
    if (endDrag(event)) return;
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== event.pointerId) return;
    swipeRef.current = null;
    if (!swipe.moved) return;
    // A swipe never counts as a click on a card or on the folder.
    suppressClickRef.current = true;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) shiftCarousel(dx < 0 ? 1 : -1);
  };

  const handleClickCapture = (event) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.stopPropagation();
    event.preventDefault();
  };

  if (!canSwitchBranch || branches.length === 0) return null;

  // Same on-screen icon size as before, expressed against the rendered folder size.
  const closedScale = (isMobile ? ICON_SIZE.mobile : ICON_SIZE.desktop) / size;
  const atCenter = stage === "centering" || stage === "open" || stage === "switching" || stage === "closing";
  const raised = stage !== "idle" || wash !== null;
  // Scaling is around the center, so the idle icon is nudged back into the corner.
  const transform = atCenter
    ? `translate(${offset.x}px, ${offset.y}px) scale(${offset.scale})`
    : `translate(${(folderW * (1 - closedScale)) / 2}px, ${(folderH * (1 - closedScale)) / 2}px) scale(${closedScale})`;

  const handleOpenChange = (next) => {
    if (next) requestOpen();
    else requestClose();
  };

  const handleItemClick = (item, index) => {
    if (stage !== "open") return;
    const card = anchorRef.current?.querySelector(`[data-folder-item="${index}"]`);
    if (item.id === activeId || !card) {
      requestClose();
      if (item.id !== activeId) switchBranch(item.id);
      return;
    }
    // Keep the folder open and zoom a copy of the chosen card from its on-screen spot.
    // The branch switches right away so the page's data reloads during the zoom.
    const { left, top, width, height } = card.getBoundingClientRect();
    window.clearTimeout(timerRef.current);
    setSwitching({ item, rect: { left, top, width, height } });
    setWash("zoom");
    setStage("switching");
    switchBranch(item.id);
  };

  const handleZoomComplete = () => {
    setSwitching(null);
    // White -> red starts now; the folder closes and returns hidden under it, then the
    // red fades away to reveal the page.
    setWash("red");
    closeFolder(revealPage);
  };

  return (
    <>
      {/* A full-screen backdrop blur is expensive on phones, so mobile gets a plain dim. */}
      <div
        className={`fixed inset-0 z-[80] transition-opacity ease-out ${
          isMobile ? "bg-slate-950/50" : "bg-slate-950/40 backdrop-blur-[2px]"
        } ${
          atCenter ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        style={{ transitionDuration: `${MOVE_MS}ms` }}
        aria-hidden="true"
        onClick={requestClose}
      />
      {wash && (
        <div
          className={`fixed inset-0 z-[100] ${wash === "zoom" ? "branch-wash-fade-in" : ""}`}
          style={{
            backgroundColor: wash === "red" || wash === "reveal" ? WASH_RED : "#ffffff",
            opacity: wash === "reveal" ? 0 : 1,
            transition: `background-color ${WASH_TO_RED_MS}ms ease-in-out, opacity ${WASH_REVEAL_MS}ms ease-out`,
            animationDuration: `${ZOOM_MS}ms`,
          }}
          aria-hidden="true"
        />
      )}
      <div
        ref={anchorRef}
        className={`pointer-events-none fixed bottom-4 right-4 sm:bottom-6 sm:right-6 ${raised || dragging ? "z-[90]" : "z-30"}`}
        style={{
          transform: `translate(${fabPos.x}px, ${fabPos.y}px)`,
          // Follows the pointer 1:1 while dragging, then glides to the nearest edge.
          transition: dragging ? "none" : `transform ${SNAP_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        }}
        title={stage === "idle" && !dragging ? "Switch branch (drag to move)" : undefined}
      >
        <div
          className="pointer-events-auto transition-transform ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{
            transform,
            transformOrigin: "center",
            transitionDuration: `${MOVE_MS}ms`,
            willChange: raised ? "transform" : undefined,
            // Idle: the icon can be dragged (no page scroll on touch). Open: swipe the carousel.
            touchAction: canBrowse || stage === "idle" ? "none" : undefined,
            cursor: dragging ? "grabbing" : undefined,
          }}
          onPointerDown={handleSwipeDown}
          onPointerMove={handleSwipeMove}
          onPointerUp={handleSwipeUp}
          onPointerCancel={(event) => {
            swipeRef.current = null;
            if (dragRef.current?.moved) endDrag(event);
            dragRef.current = null;
          }}
          onClickCapture={handleClickCapture}
        >
        <Folder
          className={isMobile ? "branch-folder-lite" : ""}
          label="Branches"
          items={items}
          mode="book"
          variant="matte"
          layout="row"
          color="#f00000"
          theme="dark"
          size={size}
          intro={false}
          draggable={false}
          zoomOnClick={false}
          closeOnOutsideClick={false}
          maxItems={Infinity}
          carousel={carousel}
          open={stage === "open" || stage === "switching"}
          onOpenChange={handleOpenChange}
          onItemClick={handleItemClick}
        />
        </div>
      </div>

      {hasCarousel && (
        <div
          className={`fixed inset-x-0 bottom-4 z-[95] flex justify-center px-4 transition-all duration-300 ease-out sm:bottom-6 ${
            canBrowse ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
          }`}
          aria-hidden={!canBrowse}
        >
          <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-slate-900/80 px-2 py-1.5 text-white shadow-lg">
            <button
              type="button"
              onClick={() => shiftCarousel(-1)}
              disabled={start === 0}
              tabIndex={canBrowse ? 0 : -1}
              className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
              aria-label="Previous branches"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5" aria-hidden="true">
                <path d="M12.5 4.5 7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {maxStart + 1 <= MAX_DOTS ? (
              <div className="flex items-center gap-1.5" role="group" aria-label="Branch pages">
                {Array.from({ length: maxStart + 1 }, (_, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => setCarouselStart(index)}
                    tabIndex={canBrowse ? 0 : -1}
                    className={`h-2 rounded-full transition-all duration-300 ease-out ${
                      index === start ? "w-6 bg-white" : "w-2 bg-white/40 hover:bg-white/70"
                    }`}
                    aria-label={`Show branches ${index + 1} to ${index + CAROUSEL_VISIBLE}`}
                    aria-current={index === start ? "true" : undefined}
                  />
                ))}
              </div>
            ) : (
              <span className="min-w-[5.5rem] text-center text-xs font-bold tabular-nums">
                {start + 1}–{start + CAROUSEL_VISIBLE} of {items.length}
              </span>
            )}
            <button
              type="button"
              onClick={() => shiftCarousel(1)}
              disabled={start >= maxStart}
              tabIndex={canBrowse ? 0 : -1}
              className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
              aria-label="Next branches"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5" aria-hidden="true">
                <path d="M7.5 4.5 13 10l-5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {switching && (() => {
        // The zoom component centers its content; shift the copy onto the original card
        // and zoom around the card's own center so it grows from where it was picked.
        const { rect, item } = switching;
        const dx = rect.left + rect.width / 2 - window.innerWidth / 2;
        const dy = rect.top + rect.height / 2 - window.innerHeight / 2;
        return (
          <div className="fixed inset-0 z-[120]" role="status" aria-live="polite">
            <span className="sr-only">Switching to {item.name}</span>
            <ZoomThroughTransition
              background="transparent"
              durationInFrames={ZOOM_FRAMES}
              transformOrigin={`${rect.width / 2 + dx}px ${rect.height / 2 + dy}px`}
              onComplete={handleZoomComplete}
            >
              <div
                className={`overflow-hidden rounded-xl ${isMobile ? "shadow-lg" : "shadow-2xl"}`}
                style={{ width: rect.width, height: rect.height, transform: `translate(${dx}px, ${dy}px)` }}
              >
                <BranchCard
                  name={item.name}
                  location={item.location}
                  active={false}
                  unit={rect.width / (FOLDER_W * 0.8)}
                />
              </div>
            </ZoomThroughTransition>
          </div>
        );
      })()}
    </>
  );
}
