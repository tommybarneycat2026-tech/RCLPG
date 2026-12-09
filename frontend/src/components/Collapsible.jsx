// Shared expand/collapse animation used by every collapsible section so they
// all look and feel the same on desktop and mobile. The grid-rows 0fr -> 1fr
// transition animates the real content height (no max-height cap), so short
// and tall sections move at the same pace and long content is never clipped.
export const COLLAPSE_ICON_CLASS = "transition-transform duration-300 ease-in-out";

export default function Collapsible({ open, id, className = "", children }) {
  return (
    <div
      id={id}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
      aria-hidden={!open}
      inert={open ? undefined : ""}
    >
      <div className={`min-h-0 overflow-hidden ${className}`}>{children}</div>
    </div>
  );
}
