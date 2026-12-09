import { useEffect } from "react";
import { createPortal } from "react-dom";

let openOverlayCount = 0;
let previousBodyOverflow = "";

export default function ModalOverlay({ open = true, children, onClose, closeDisabled = false, labelledBy, size = "md", className = "" }) {
  useEffect(() => {
    if (!open) return undefined;

    if (openOverlayCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openOverlayCount += 1;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !closeDisabled) onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      openOverlayCount = Math.max(0, openOverlayCount - 1);
      if (openOverlayCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [open, closeDisabled, onClose]);

  if (!open || typeof document === "undefined") return null;

  const sizeClass = size === "compact"
    ? "max-w-xl"
    : size === "lg"
      ? "max-w-2xl"
      : size === "xl"
        ? "max-w-3xl"
        : "max-w-lg";

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex h-dvh items-center justify-center overflow-hidden bg-slate-900/50 p-4 motion-safe:animate-modal-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose?.();
      }}
    >
      <div
        className={`relative w-full ${sizeClass} max-h-[90dvh] overflow-y-auto rounded-xl bg-white shadow-xl motion-safe:animate-modal-panel-in font-sans font-normal text-slate-700 ${className}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
