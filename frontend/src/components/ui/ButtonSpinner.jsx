import { useEffect, useRef, useState } from "react";

const cn = (...classes) => classes.filter(Boolean).join(" ");

// Small circular spinner that inherits the button's text color.
export function ButtonSpinner({ className }) {
  return (
    <svg
      className={cn("h-4 w-4 shrink-0 animate-spin", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// Button content that shows a spinner (and optional loading text) while a request is in flight.
// Usage: <button disabled={saving}><ButtonLabel loading={saving} loadingText="Saving...">Save</ButtonLabel></button>
export function ButtonLabel({ loading = false, loadingText, children }) {
  return (
    <span className="inline-flex items-center justify-center gap-2" aria-live="polite">
      {loading && <ButtonSpinner />}
      <span>{loading && loadingText ? loadingText : children}</span>
    </span>
  );
}

// Previous/Next pagination button. Shows a spinner on the button that was clicked
// while `loading` is true for the page fetch it triggered.
export function PaginationButton({ loading = false, onClick, disabled, children, ...props }) {
  const [pending, setPending] = useState(false);
  const sawLoading = useRef(false);

  useEffect(() => {
    if (!pending) return undefined;
    if (loading) {
      sawLoading.current = true;
      return undefined;
    }
    if (sawLoading.current) {
      sawLoading.current = false;
      setPending(false);
      return undefined;
    }
    // The click never started a fetch (e.g. client-side paging); drop the pending flag.
    const timer = setTimeout(() => setPending(false), 400);
    return () => clearTimeout(timer);
  }, [pending, loading]);

  const busy = pending && loading;

  return (
    <button
      type="button"
      {...props}
      onClick={(event) => {
        if (busy) return; // ignore repeat clicks while the page is loading
        sawLoading.current = false;
        setPending(true);
        onClick?.(event);
      }}
      disabled={disabled}
      aria-busy={busy || undefined}
    >
      <ButtonLabel loading={busy}>{children}</ButtonLabel>
    </button>
  );
}

export default ButtonSpinner;
