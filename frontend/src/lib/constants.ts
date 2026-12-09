import type { AlgorithmName } from "../api/types";

export const ALGORITHM_ORDER: AlgorithmName[] = [
  "mean",
  "median",
  "knn",
  "available_only",
];

export const ALGORITHM_LABELS: Record<AlgorithmName, string> = {
  mean: "Typical-value advice",
  median: "Middle-value advice",
  knn: "Similar-field advice",
  available_only: "Use-what-we-have advice",
};

export const ALGORITHM_SHORT_LABELS: Record<AlgorithmName, string> = {
  mean: "Typical",
  median: "Middle",
  knn: "Similar fields",
  available_only: "Available data",
};

export const ALGORITHM_COLORS: Record<AlgorithmName, string> = {
  mean: "#245C40", // deep agricultural green
  median: "#7A8F80", // muted sage
  knn: "#A8B5A0", // soft olive-grey
  available_only: "#C08A2E", // restrained amber
};

export const WHOLE_DROPOUT_TABLE = [
  { nominalPct: 0, droppedFeatures: 0, effectivePct: "0.0%" },
  { nominalPct: 10, droppedFeatures: 1, effectivePct: "14.3%" },
  { nominalPct: 20, droppedFeatures: 2, effectivePct: "28.6%" },
  { nominalPct: 40, droppedFeatures: 3, effectivePct: "42.9%" },
  { nominalPct: 60, droppedFeatures: 5, effectivePct: "71.4%" },
  { nominalPct: 80, droppedFeatures: 6, effectivePct: "85.7%" },
];

export const CHART_GRID_STROKE = "#E5EAE5";
export const CHART_AXIS_TICK = { fill: "#737B73", fontSize: 12 };
export const CHART_TOOLTIP_STYLE = {
  backgroundColor: "#FFFFFF",
  border: "1px solid #E5EAE5",
  borderRadius: "6px",
  color: "#202820",
  fontSize: "12px",
  boxShadow: "0 2px 6px rgba(32, 40, 32, 0.08)",
};
