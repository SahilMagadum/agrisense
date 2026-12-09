import {
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { ReliabilityLevel } from "../api/types";

interface ReliabilityBadgeProps {
  level: ReliabilityLevel;
  size?: "sm" | "md";
}

const CONFIG: Record<
  ReliabilityLevel,
  {
    label: string;
    classes: string;
    Icon: typeof ShieldCheck;
  }
> = {
  high: {
    label: "High confidence",
    classes: "border-[#245C40]/300/30 bg-[#DCEFE2] text-[#245C40]",
    Icon: ShieldCheck,
  },
  medium: {
    label: "Medium confidence",
    classes: "border-[#D9B45A]/500/30 bg-[#FAF3E3]0/10 text-[#9A6B18]",
    Icon: AlertCircle,
  },
  low: {
    label: "Low confidence",
    classes: "border-orange-500/30 bg-orange-500/10 text-orange-300",
    Icon: AlertTriangle,
  },
  insufficient: {
    label: "Not sure",
    classes: "border-[#D99A9A]/600/30 bg-[#FBEDED]0/10 text-[#A33A3A]",
    Icon: ShieldAlert,
  },
};

export function ReliabilityBadge({
  level,
  size = "md",
}: ReliabilityBadgeProps) {
  const cfg = CONFIG[level] ?? CONFIG.low;
  const Icon = cfg.Icon;
  const sizing =
    size === "sm"
      ? "px-2 py-0.5 text-[11px] gap-1"
      : "px-2.5 py-1 text-xs gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-full border font-medium ${cfg.classes} ${sizing}`}
    >
      <Icon className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} />
      {cfg.label}
    </span>
  );
}
