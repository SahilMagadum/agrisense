/**
 * Simple farmer-facing growing steps derived from entered readings and
 * usual crop ranges built from data/raw/crop_recommendation.csv.
 */

import cropRangesJson from "./cropRanges.json";

export interface CropField {
  value: string;
  status: string;
  ageMinutes?: string;
}

export interface CropPlan {
  title: string;
  summary: string;
  steps: string[];
}

type FeatureKey = "N" | "P" | "K" | "ph" | "temperature" | "humidity" | "rainfall";
type CropRangeMap = Record<string, Record<FeatureKey, number[]>>;

const CROP_RANGES: CropRangeMap = cropRangesJson;

export const CROP_NAMES = Object.keys(CROP_RANGES).sort();

const READING_ADVICE: Record<
  FeatureKey,
  { label: string; unit: string; low: string; high: string }
> = {
  N: {
    label: "Nitrogen",
    unit: "kg/ha",
    low: "Low nitrogen. Add compost or ask your local agriculture officer.",
    high: "Too much nitrogen. Do not add more. Ask your local agriculture officer.",
  },
  P: {
    label: "Phosphorus",
    unit: "kg/ha",
    low: "Low phosphorus. Ask your local agriculture officer before adding fertiliser.",
    high: "Too much phosphorus. Do not add more. Ask your local agriculture officer.",
  },
  K: {
    label: "Potassium",
    unit: "kg/ha",
    low: "Low potassium. Ask your local agriculture officer before adding fertiliser.",
    high: "Too much potassium. Do not add more. Ask your local agriculture officer.",
  },
  ph: {
    label: "Soil pH",
    unit: "",
    low: "Soil is too acidic. Ask your local agriculture officer.",
    high: "Soil is too alkaline. Ask your local agriculture officer.",
  },
  temperature: {
    label: "Temperature",
    unit: "°C",
    low: "Weather is cool. Protect young plants or sow when warmer.",
    high: "Weather is hot. Water evenly and mulch the soil.",
  },
  humidity: {
    label: "Humidity",
    unit: "%",
    low: "Air is dry. Mulch soil and water evenly.",
    high: "Air is damp. Space plants so leaves dry faster.",
  },
  rainfall: {
    label: "Rainfall",
    unit: "mm",
    low: "Rain is low. Plan extra watering for this crop.",
    high: "Rain is heavy. Drain extra water away from roots.",
  },
};

function numberFrom(field: CropField | undefined): number | null {
  if (!field || field.status !== "provided") return null;
  const trimmed = field.value.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function buildCropPlan(
  crop: string,
  fields: Record<string, CropField>
): CropPlan | null {
  const targets = CROP_RANGES[crop];
  if (!targets) return null;

  let checkedCount = 0;
  const notes: string[] = [];

  for (const key of Object.keys(READING_ADVICE) as FeatureKey[]) {
    const value = numberFrom(fields[key]);
    if (value === null) continue;
    checkedCount += 1;
    const range = targets[key];
    if (!range) continue;
    const meta = READING_ADVICE[key];
    const shown = `${value}${meta.unit ? ` ${meta.unit}` : ""}`;
    if (value < range[0]) {
      notes.push(`${meta.label} (${shown}): ${meta.low}`);
    } else if (value > range[1]) {
      notes.push(`${meta.label} (${shown}): ${meta.high}`);
    }
  }

  if (checkedCount === 0) {
    return {
      title: `Steps to grow ${crop} well`,
      summary: "Enter some readings first.",
      steps: [
        "Enter your soil and weather readings to check your field.",
        "Keep weeds down and check leaves every few days.",
        "Ask your local agriculture officer or Krishi Vigyan Kendra for treatment.",
      ],
    };
  }

  const steps: string[] =
    notes.length > 0
      ? notes.slice(0, 2)
      : ["Readings match the usual range for this crop."];

  steps.push(
    "Ask your local agriculture officer or Krishi Vigyan Kendra for treatment."
  );

  const summary =
    notes.length === 0
      ? "Your readings are in the usual range for this crop."
      : `${notes.length} reading${notes.length === 1 ? " is" : "s are"} outside the usual range for this crop.`;

  return {
    title: `Steps to grow ${crop} well`,
    summary,
    steps: steps.slice(0, 3),
  };
}
