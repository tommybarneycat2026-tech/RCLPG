import { PaginationButton } from "./ui/ButtonSpinner";

// Full-width pagination footer for tables that sit flush inside a card.
export default function TablePagination({ page, totalPages, totalItems, pageSize, onPageChange, loading = false }) {
  if (totalPages <= 1) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:gap-3 sm:px-6">
      <PaginationButton
        loading={loading}
        onClick={() => onPageChange(Math.max(page - 1, 1))}
        disabled={page <= 1}
        className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
      >
        Previous
      </PaginationButton>
      <div className="whitespace-nowrap text-center">
        Page {page} of {totalPages}
        <span className="hidden sm:inline text-slate-400"> · {start}–{end} of {totalItems}</span>
      </div>
      <PaginationButton
        loading={loading}
        onClick={() => onPageChange(Math.min(page + 1, totalPages))}
        disabled={page >= totalPages}
        className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
      >
        Next
      </PaginationButton>
    </div>
  );
}
