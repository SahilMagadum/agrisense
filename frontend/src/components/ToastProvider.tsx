import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCw,
  X,
  XCircle,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastInput {
  title: string;
  message?: string;
  variant?: ToastVariant;
  onRetry?: () => void;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  pushToast: (toast: ToastInput) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; bg: string; icon: typeof Info; iconColor: string }
> = {
  success: {
    border: "border-[#245C40]/300/40",
    bg: "bg-white",
    icon: CheckCircle2,
    iconColor: "text-[#245C40]",
  },
  error: {
    border: "border-[#D99A9A]/600/40",
    bg: "bg-white",
    icon: XCircle,
    iconColor: "text-[#A33A3A]",
  },
  warning: {
    border: "border-[#D9B45A]/500/40",
    bg: "bg-white",
    icon: AlertTriangle,
    iconColor: "text-[#9A6B18]",
  },
  info: {
    border: "border-[#245C40]/200/40",
    bg: "bg-white",
    icon: Info,
    iconColor: "text-[#245C40]",
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: ToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const variant: ToastVariant = toast.variant ?? "info";
      setToasts((prev) => [...prev.slice(-4), { ...toast, id, variant }]);

      const duration = toast.durationMs ?? (toast.onRetry ? 8000 : 5000);
      if (duration > 0) {
        window.setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({ pushToast, dismissToast }),
    [pushToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0 pointer-events-none"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto rounded-lg border ${style.border} ${style.bg} p-4 shadow-sm  transition-all`}
            >
              <div className="flex items-start gap-3">
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#202820]">
                    {toast.title}
                  </p>
                  {toast.message && (
                    <p className="mt-1 text-xs text-[#202820] break-words">
                      {toast.message}
                    </p>
                  )}
                  {toast.onRetry && (
                    <button
                      type="button"
                      onClick={() => {
                        dismissToast(toast.id);
                        toast.onRetry?.();
                      }}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-2.5 py-1 text-xs font-medium text-[#245C40] hover:bg-[#F5F7F5] transition-colors"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="rounded-lg p-1 text-[#737B73] hover:bg-[#F5F7F5] hover:text-[#202820] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
