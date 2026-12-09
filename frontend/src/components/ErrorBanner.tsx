import { AlertOctagon, RotateCw } from "lucide-react";

interface ErrorBannerProps {
  error: unknown;
  title?: string;
  onRetry?: () => void;
}

export function ErrorBanner({
  error,
  title = "Unable to load data",
  onRetry,
}: ErrorBannerProps) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "An unexpected error occurred.";

  return (
    <div
      role="alert"
      className="rounded-lg border border-[#D99A9A]/600/35 bg-[#FBEDED] p-4 sm:p-5 text-[#A33A3A]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#A33A3A]" />
          <div>
            <h3 className="text-sm font-semibold text-[#A33A3A]">{title}</h3>
            <p className="mt-1 text-xs sm:text-sm text-[#A33A3A] break-words">
              {message}
            </p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99A9A]/60 bg-[#FBEDED]0/15 px-3 py-1.5 text-xs font-medium text-[#A33A3A] hover:bg-[#FBEDED]0/25 transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
