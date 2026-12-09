import type { AlgorithmName, PredictionStrategy } from "../api/types";
import { ALGORITHM_LABELS } from "./constants";

export function formatPct(
  value: number | null | undefined,
  decimals = 1
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatPercentValue(
  percent: number | null | undefined,
  decimals = 1
): string {
  if (percent === null || percent === undefined || Number.isNaN(percent)) {
    return "—";
  }
  return `${percent.toFixed(decimals)}%`;
}

export function formatNumber(
  value: number | null | undefined,
  decimals = 3
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return value.toFixed(decimals);
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) {
    return "—";
  }
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)} s`;
  }
  return `${ms.toFixed(1)} ms`;
}

const FEATURE_LABELS: Record<string, string> = {
  N: "Nitrogen",
  P: "Phosphorus",
  K: "Potassium",
  temperature: "Temperature",
  humidity: "Humidity",
  ph: "Soil pH",
  rainfall: "Rainfall",
  soil_moisture: "Soil moisture",
};

export function formatFeature(name: string): string {
  return FEATURE_LABELS[name] ?? name;
}

export function formatAlgorithm(
  strategy: AlgorithmName | PredictionStrategy
): string {
  if (strategy === "auto") {
    return "Smart choice";
  }
  return ALGORITHM_LABELS[strategy] ?? strategy;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatAbstainReason(reason: string | null | undefined): string {
  switch (reason) {
    case "insufficient_observed_features":
      return "Not enough readings to give a reliable suggestion.";
    case "low_confidence":
      return "The readings do not point strongly enough to one crop.";
    case "high_entropy":
      return "The readings do not point clearly to one crop.";
    case "all_features_missing":
      return "No usable readings were provided.";
    default:
      return reason ?? "We are not sure enough to give an answer.";
  }
}

export function formatMechanism(mechanism: string): string {
  if (mechanism === "whole_feature_dropout") {
    return "A sensor stopped working";
  }
  if (mechanism === "mcar") {
    return "Some readings are missing";
  }
  return mechanism;
}
