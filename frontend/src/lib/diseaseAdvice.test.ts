import {
  ALL_SUPPORTED_LABELS,
  getDiseaseAdvice,
  LABEL_ADVICE,
} from "./diseaseAdvice.ts";
import { buildCropPlan, CROP_NAMES } from "./cropGuide.ts";

function check(cond: unknown, message: string): asserts cond {
  if (!cond) {
    throw new Error(message);
  }
}

// 1. All 38 PlantVillage classes are covered and each advice card has <= 3 steps
check(ALL_SUPPORTED_LABELS.length === 38, "Expected all 38 labels");

const BANNED_TERMS = [
  "copper",
  "fungicide",
  "insecticide",
  "pesticide",
  "pathogen",
  "percentile",
  "imputation",
  "nutrient uptake",
  "fungal management",
];

for (const label of ALL_SUPPORTED_LABELS) {
  const [crop, condition] = label.split("___");
  const advice = getDiseaseAdvice(label, condition.replace(/_/g, " "), crop);
  check(advice, `Missing advice for ${label}`);
  check(
    advice.steps.length >= 1 && advice.steps.length <= 3,
    `${label} has ${advice.steps.length} steps (expected 1..3)`
  );
  if (condition.toLowerCase() === "healthy") {
    check(
      advice.title === "No disease found. Keep checking your plants.",
      `Healthy label ${label} has wrong title`
    );
  }
  const combined = `${advice.title} ${advice.steps.join(" ")}`.toLowerCase();
  for (const banned of BANNED_TERMS) {
    check(
      !combined.includes(banned),
      `Banned term "${banned}" found in ${label}`
    );
  }
}

// 2. For every crop with 2+ conditions, assert every condition has distinct advice text
const byCrop = new Map<string, string[]>();
for (const label of ALL_SUPPORTED_LABELS) {
  const [crop] = label.split("___");
  const list = byCrop.get(crop) ?? [];
  list.push(label);
  byCrop.set(crop, list);
}

for (const [crop, labels] of byCrop.entries()) {
  if (labels.length < 2) continue;
  const rendered = labels.map((lbl) => {
    const [, cond] = lbl.split("___");
    const a = getDiseaseAdvice(lbl, cond, crop);
    return `${a.title} | ${a.steps.join(" | ")}`;
  });
  const unique = new Set(rendered);
  check(
    unique.size === labels.length,
    `Duplicate advice found among conditions for crop ${crop}`
  );
}

// 3. Explicit check: Tomato Early blight vs Late blight differ
const early = getDiseaseAdvice("Tomato___Early_blight", "Early_blight", "Tomato");
const late = getDiseaseAdvice("Tomato___Late_blight", "Late_blight", "Tomato");
check(
  `${early.title} ${early.steps.join(" ")}` !==
    `${late.title} ${late.steps.join(" ")}`,
  "Expected Tomato Early blight and Late blight advice to differ"
);

// 4. cropGuide checks: 22 crops, 0-readings prompt, high NPK never says add fertiliser, low humidity never says airflow
check(CROP_NAMES.length === 22, "Expected 22 crops in cropGuide");

const emptyPlan = buildCropPlan("rice", {
  N: { value: "", status: "missing" },
});
check(emptyPlan, "Expected crop plan for rice");
check(emptyPlan.summary === "Enter some readings first.", "Expected empty summary");
check(emptyPlan.steps.length <= 3, "Expected <= 3 steps");

const highNpkPlan = buildCropPlan("rice", {
  N: { value: "140", status: "provided" },
  P: { value: "140", status: "provided" },
  K: { value: "200", status: "provided" },
});
check(highNpkPlan, "Expected high NPK plan");
check(highNpkPlan.steps.length <= 3, "Expected <= 3 steps for high NPK");
for (const step of highNpkPlan.steps) {
  check(
    !/add (compost|a source|potassium|fertiliser)/i.test(step),
    `Unexpected fertiliser add advice in: ${step}`
  );
  if (step.includes("Too much")) {
    check(
      step.includes("Do not add more."),
      `Expected "Do not add more." in: ${step}`
    );
  }
}

const lowHumPlan = buildCropPlan("rice", {
  humidity: { value: "15", status: "provided" },
});
check(lowHumPlan, "Expected low humidity plan");
check(
  !lowHumPlan.steps.join(" ").toLowerCase().includes("airflow"),
  "Low humidity advice must not say increase airflow"
);

console.log(
  `PASS: ${ALL_SUPPORTED_LABELS.length} disease classes (${Object.keys(LABEL_ADVICE).length} entries) and ${CROP_NAMES.length} crop guides verified.`
);
