import { Loader2 } from "lucide-react";

interface LoadingStateProps {
  label?: string;
  compact?: boolean;
}

export function LoadingState({
  label = "Loading AgriSense data…",
  compact = false,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center rounded-lg border border-[#E5EAE5] bg-white text-[#202820] ${
        compact ? "p-6" : "p-10"
      }`}
    >
      <Loader2 className="h-6 w-6 animate-spin text-[#245C40]" />
      <p className="mt-3 text-sm font-medium text-[#202820]">{label}</p>
    </div>
  );
}
