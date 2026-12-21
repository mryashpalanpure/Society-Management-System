import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircleIcon, AlertTriangleIcon, CloseIcon } from './Icons';

const ToastContext = createContext({
  show: () => {},
  success: () => {},
  error: () => {},
});

let nextToastId = 1;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message, tone = 'success', duration = 3500) => {
      const id = nextToastId++;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss],
  );

  const success = useCallback((message) => show(message, 'success'), [show]);
  const error = useCallback((message) => show(message, 'error', 5000), [show]);

  return (
    <ToastContext.Provider value={{ show, success, error }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 bottom-4 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-full sm:max-w-sm"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-dropdown ${
              t.tone === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {t.tone === 'error' ? (
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 text-red-600" />
            ) : (
              <CheckCircleIcon className="mt-0.5 h-4 w-4 text-emerald-600" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-0.5 opacity-60 transition hover:opacity-100"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
