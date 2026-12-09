import type { FieldInputStatus } from "../api/types";

export interface DemoFieldValue {
  value: string;
  status: FieldInputStatus;
  ageMinutes: string;
}

export interface DemoPreset {
  id: string;
  label: string;
  description: string;
  fields: Record<string, DemoFieldValue>;
}

/**
 * DEMO DATA presets for quick-filling sensor inputs on the Prediction page.
 * Strictly input values only — never benchmark metrics or fake predictions.
 */
export const DEMO_INPUT_PRESETS: DemoPreset[] = [
  {
    id: "complete",
    label: "Example · All readings ready",
    description: "Try it with a complete set of fresh readings (sample inputs only).",
    fields: {
      N: { value: "90", status: "provided", ageMinutes: "15" },
      P: { value: "42", status: "provided", ageMinutes: "15" },
      K: { value: "43", status: "provided", ageMinutes: "15" },
      temperature: { value: "20.8", status: "provided", ageMinutes: "10" },
      humidity: { value: "82.0", status: "provided", ageMinutes: "10" },
      ph: { value: "6.5", status: "provided", ageMinutes: "30" },
      rainfall: { value: "202.9", status: "provided", ageMinutes: "60" },
      soil_moisture: { value: "64", status: "provided", ageMinutes: "10" },
    },
  },
  {
    id: "partial",
    label: "Example · Some readings missing",
    description: "Try it when a sensor is late or a reading looks unreliable (sample inputs only).",
    fields: {
      N: { value: "85", status: "provided", ageMinutes: "45" },
      P: { value: "", status: "missing", ageMinutes: "" },
      K: { value: "41", status: "unreliable", ageMinutes: "2100" },
      temperature: { value: "23.4", status: "provided", ageMinutes: "20" },
      humidity: { value: "79.5", status: "provided", ageMinutes: "20" },
      ph: { value: "6.8", status: "provided", ageMinutes: "120" },
      rainfall: { value: "", status: "missing", ageMinutes: "" },
      soil_moisture: { value: "58", status: "provided", ageMinutes: "25" },
    },
  },
  {
    id: "insufficient",
    label: "Example · Very few readings",
    description: "Try it when most readings are missing. We will tell you we are not sure (sample inputs only).",
    fields: {
      N: { value: "60", status: "provided", ageMinutes: "30" },
      P: { value: "", status: "missing", ageMinutes: "" },
      K: { value: "", status: "missing", ageMinutes: "" },
      temperature: { value: "26.1", status: "provided", ageMinutes: "15" },
      humidity: { value: "", status: "missing", ageMinutes: "" },
      ph: { value: "", status: "unreliable", ageMinutes: "1800" },
      rainfall: { value: "", status: "missing", ageMinutes: "" },
      soil_moisture: { value: "42", status: "provided", ageMinutes: "15" },
    },
  },
];
