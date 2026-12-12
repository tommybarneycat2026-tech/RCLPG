import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((title, message, type = 'success') => {
    // crypto.randomUUID only exists in secure contexts (HTTPS / localhost);
    // fall back so a toast never throws when the app is opened over plain HTTP.
    const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setToasts((prev) => [...prev, { id, title, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        // Above modal overlays (z-[100]) so errors raised inside a modal are visible.
        className="fixed top-28 left-4 right-4 z-[200] space-y-2 pointer-events-none sm:left-auto sm:w-full sm:max-w-sm"
        aria-live="polite"
        aria-atomic="true"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`p-4 rounded-xl shadow-lg border flex items-start space-x-3 pointer-events-auto ${
              toast.type === 'success'
                ? 'bg-white border-l-4 border-emerald-500 border-slate-100'
                : 'bg-white border-l-4 border-red-500 border-slate-100'
            }`}
            role="status"
          >
            <div className="flex-1 min-w-0">
              <h3 className="text-xs font-bold text-slate-900 break-words">{toast.title}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5 break-words">{toast.message}</p>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
