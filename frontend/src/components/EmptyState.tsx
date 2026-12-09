import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E5EAE5] bg-white px-6 py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#245C40]/300/25 bg-[#DCEFE2] text-[#245C40]">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#202820]">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs sm:text-sm text-[#737B73]">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
