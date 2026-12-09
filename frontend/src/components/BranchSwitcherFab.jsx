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

// Floating bottom-right branch switcher for administrators.
// Stages: idle (small icon in the corner) -> centering (travels to the middle of
// the screen and scales up) -> open (book opens, branch cards spread out)
// -> closing (book shuts) -> returning (travels back to the corner) -> idle.
// Picking another branch adds "switching" between open and closing: the folder stays
// open while a copy of the chosen card zooms through the screen from where it sits.
// A full-screen "wash" layer (above the folder, below the zooming card) runs alongside:
// zoom (fades to white) -> red (folder closes and returns, hidden) -> reveal -> gone.
export default function BranchSwitcherFab() {
  const { isAdministrator, branches, selectedBranchId, switchBranch } = useAuth();
  const isMobile = useIsMobile();
  const [stage, setStage] = useState("idle");
  const [offset, setOffset] = useState({ x: 0, y: 0, scale: 1 });
  const [switching, setSwitching] = useState(null); // { item, rect } of the card zooming through
  const [wash, setWash] = useState(null); // null | "zoom" | "red" | "reveal"
  const anchorRef = useRef(null);
  const timerRef = useRef(0);
  const washTimerRef = useRef(0);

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

  if (!isAdministrator || branches.length === 0) return null;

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
        className={`pointer-events-none fixed bottom-4 right-4 sm:bottom-6 sm:right-6 ${raised ? "z-[90]" : "z-30"}`}
        title={stage === "idle" ? "Switch branch" : undefined}
      >
        <div
          className="pointer-events-auto transition-transform ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{
            transform,
            transformOrigin: "center",
            transitionDuration: `${MOVE_MS}ms`,
            willChange: raised ? "transform" : undefined,
          }}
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
          open={stage === "open" || stage === "switching"}
          onOpenChange={handleOpenChange}
          onItemClick={handleItemClick}
        />
        </div>
      </div>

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
