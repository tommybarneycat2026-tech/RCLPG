import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import ModalOverlay from "./ModalOverlay";

export default function Modal({ open = true, title, children, onClose, footer, size = 'md', compact = false }) {
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (open) setIsClosing(false);
  }, [open]);

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => onClose?.(), 200);
  };

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <ModalOverlay open={open} onClose={handleClose} size={size} className="font-sans font-normal text-slate-700">
      <div
        className={`w-full transition-opacity duration-200 ${compact ? 'p-4 sm:p-5 space-y-3' : 'p-4 sm:p-6 space-y-4'} ${isClosing ? 'opacity-0' : 'opacity-100'}`}
      >
        {compact ? (
          title && <div className="mb-3 pr-8"><h2 className="text-lg font-bold text-slate-900">{title}</h2></div>
        ) : (
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-lg font-bold text-slate-900">{title}</h2>
            <button
              type="button"
              onClick={handleClose}
              className="text-slate-400 hover:text-slate-600 text-xl font-bold"
              aria-label="Close modal"
            >
              &times;
            </button>
          </div>
        )}
        {compact && (
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-3 right-3 text-slate-400 hover:text-slate-600 text-xl font-bold leading-none"
            aria-label="Close modal"
          >
            &times;
          </button>
        )}
        <div>{children}</div>
        {footer && (
          <div className={compact ? 'flex justify-end gap-2 mt-4' : 'flex justify-end gap-2 pt-2'}>
            {footer}
          </div>
        )}
      </div>
    </ModalOverlay>,
    document.body,
  );
}
