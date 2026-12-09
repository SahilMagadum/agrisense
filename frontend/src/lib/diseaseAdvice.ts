/**
 * Farmer-facing care steps keyed by the full leaf-model label (crop + condition).
 * Every label has at most 3 short steps. No chemical names or doses.
 */

export interface DiseaseAdvice {
  title: string;
  urgency: "Routine care" | "Act soon" | "Act now";
  steps: string[];
}

const KVK_TREATMENT =
  "Ask your local agriculture officer or Krishi Vigyan Kendra for treatment.";

const HEALTHY_ADVICE: DiseaseAdvice = {
  title: "No disease found. Keep checking your plants.",
  urgency: "Routine care",
  steps: [
    "Check leaf tops and undersides every few days.",
    "Water the soil, not the leaves, and keep weeds down.",
    "Clear old plant waste after harvest.",
  ],
};

export const LABEL_ADVICE: Record<string, DiseaseAdvice> = {
  Apple___Apple_scab: {
    title: "Apple scab — keep leaves and fruit dry",
    urgency: "Act soon",
    steps: [
      "Collect fallen apple leaves and scabby fruit, then burn or bury them.",
      "Prune branches so sun and air reach inside the tree.",
      KVK_TREATMENT,
    ],
  },
  Apple___Black_rot: {
    title: "Apple black rot — remove dead wood and mummied fruit",
    urgency: "Act soon",
    steps: [
      "Cut out dead twigs and remove shrivelled black apples from trees.",
      "Clean pruning tools between cuts.",
      KVK_TREATMENT,
    ],
  },
  Apple___Cedar_apple_rust: {
    title: "Cedar apple rust — protect new apple leaves",
    urgency: "Act soon",
    steps: [
      "Pick off orange-spotted apple leaves early before spots spread.",
      "Check nearby cedar or juniper trees for swollen galls.",
      KVK_TREATMENT,
    ],
  },
  Apple___healthy: HEALTHY_ADVICE,

  Blueberry___healthy: HEALTHY_ADVICE,

  "Cherry_(including_sour)___Powdery_mildew": {
    title: "Cherry powdery mildew — open the tree canopy",
    urgency: "Act soon",
    steps: [
      "Trim shoots covered in white powder and dispose of them.",
      "Prune cherry trees to let sun and breeze dry the leaves.",
      KVK_TREATMENT,
    ],
  },
  "Cherry_(including_sour)___healthy": HEALTHY_ADVICE,

  "Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot": {
    title: "Maize gray leaf spot — clear crop residue",
    urgency: "Act soon",
    steps: [
      "Remove badly spotted lower maize leaves if the crop is young.",
      "Rotate maize with another crop next season and bury old stalks.",
      KVK_TREATMENT,
    ],
  },
  "Corn_(maize)___Common_rust_": {
    title: "Maize common rust — protect upper leaves",
    urgency: "Act soon",
    steps: [
      "Walk the maize field to see how fast rust spots spread.",
      "Avoid extra nitrogen so leaves do not stay soft and wet.",
      KVK_TREATMENT,
    ],
  },
  "Corn_(maize)___Northern_Leaf_Blight": {
    title: "Maize northern leaf blight — stop long leaf lesions",
    urgency: "Act soon",
    steps: [
      "Remove heavily blighted lower leaves on small maize plots.",
      "Plough under maize stalks after harvest and rotate next season.",
      KVK_TREATMENT,
    ],
  },
  "Corn_(maize)___healthy": HEALTHY_ADVICE,

  Grape___Black_rot: {
    title: "Grape black rot — clear dried berries",
    urgency: "Act soon",
    steps: [
      "Remove shrivelled black grapes and spotted vine leaves right away.",
      "Train and prune vines so clusters dry fast after rain.",
      KVK_TREATMENT,
    ],
  },
  "Grape___Esca_(Black_Measles)": {
    title: "Grape black measles — trim dying canes",
    urgency: "Act soon",
    steps: [
      "Cut back striped leaves and dying grape canes cleanly.",
      "Seal big pruning cuts and keep vines watered in hot weather.",
      KVK_TREATMENT,
    ],
  },
  "Grape___Leaf_blight_(Isariopsis_Leaf_Spot)": {
    title: "Grape leaf blight — thin leaves for airflow",
    urgency: "Act soon",
    steps: [
      "Pull off browned grape leaves and clear fallen leaves on the ground.",
      "Water at the vine base instead of wetting the foliage.",
      KVK_TREATMENT,
    ],
  },
  Grape___healthy: HEALTHY_ADVICE,

  "Orange___Haunglongbing_(Citrus_greening)": {
    title: "Citrus greening — act fast to save other trees",
    urgency: "Act now",
    steps: [
      "Ask an officer to check the tree before cutting it down.",
      "Control small sap-sucking insects on young citrus shoots.",
      KVK_TREATMENT,
    ],
  },

  Peach___Bacterial_spot: {
    title: "Peach bacterial spot — avoid working wet trees",
    urgency: "Act soon",
    steps: [
      "Prune twigs with dark spots and clear dropped peaches.",
      "Stay out of peach trees when leaves are wet from rain or dew.",
      KVK_TREATMENT,
    ],
  },
  Peach___healthy: HEALTHY_ADVICE,

  "Pepper,_bell___Bacterial_spot": {
    title: "Bell pepper bacterial spot — remove spotted leaves",
    urgency: "Act soon",
    steps: [
      "Pick off spotted pepper leaves and avoid touching wet plants.",
      "Water at the soil and rotate peppers away for two seasons.",
      KVK_TREATMENT,
    ],
  },
  "Pepper,_bell___healthy": HEALTHY_ADVICE,

  Potato___Early_blight: {
    title: "Potato early blight — protect lower leaves",
    urgency: "Act soon",
    steps: [
      "Remove ringed brown potato leaves and water at the soil.",
      "Keep plants well fed and rotate away from potato and tomato.",
      KVK_TREATMENT,
    ],
  },
  Potato___Late_blight: {
    title: "Potato late blight — act immediately",
    urgency: "Act now",
    steps: [
      "Pull out and destroy infected potato plants right away.",
      "Stop overhead watering and earth up ridges to protect tubers.",
      KVK_TREATMENT,
    ],
  },
  Potato___healthy: HEALTHY_ADVICE,

  Raspberry___healthy: HEALTHY_ADVICE,
  Soybean___healthy: HEALTHY_ADVICE,

  Squash___Powdery_mildew: {
    title: "Squash powdery mildew — keep vines airy",
    urgency: "Act soon",
    steps: [
      "Cut off squash leaves covered in white dust and discard them.",
      "Water the roots in the morning and space vines for airflow.",
      KVK_TREATMENT,
    ],
  },

  Strawberry___Leaf_scorch: {
    title: "Strawberry leaf scorch — keep foliage dry",
    urgency: "Act soon",
    steps: [
      "Remove purple-spotted strawberry leaves and destroy them.",
      "Water at the soil in the morning and mulch under plants.",
      KVK_TREATMENT,
    ],
  },
  Strawberry___healthy: HEALTHY_ADVICE,

  Tomato___Bacterial_spot: {
    title: "Tomato bacterial spot — do not handle wet plants",
    urgency: "Act soon",
    steps: [
      "Remove spotted tomato leaves and wash hands and tools after.",
      "Water at the root zone and rotate crops next season.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Early_blight: {
    title: "Tomato early blight — stop target-like spots",
    urgency: "Act soon",
    steps: [
      "Pick off ringed lower tomato leaves and mulch soil to block splash.",
      "Stake plants for airflow and water only at the soil.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Late_blight: {
    title: "Tomato late blight — act right now",
    urgency: "Act now",
    steps: [
      "Remove and destroy dark, water-soaked tomato plants immediately.",
      "Keep leaves dry and stop overhead watering in cool damp weather.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Leaf_Mold: {
    title: "Tomato leaf mold — lower dampness around plants",
    urgency: "Act soon",
    steps: [
      "Remove leaves with yellow tops and fuzzy undersides.",
      "Open greenhouse vents or space plants wider for dry air.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Septoria_leaf_spot: {
    title: "Tomato Septoria spot — strip spotted bottom leaves",
    urgency: "Act soon",
    steps: [
      "Cut off lower tomato leaves with small dark-rimmed spots.",
      "Mulch around stems and water early at the soil level.",
      KVK_TREATMENT,
    ],
  },
  "Tomato___Spider_mites Two-spotted_spider_mite": {
    title: "Tomato spider mites — check leaf undersides",
    urgency: "Act soon",
    steps: [
      "Look under speckled leaves for tiny mites and fine webs.",
      "Wash leaf undersides with clean water and clear dusty weeds.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Target_Spot: {
    title: "Tomato target spot — protect stems and fruit",
    urgency: "Act soon",
    steps: [
      "Remove older spotted leaves from the inner tomato canopy.",
      "Prune suckers for airflow and avoid evening watering.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Tomato_Yellow_Leaf_Curl_Virus: {
    title: "Yellow leaf curl — control whiteflies now",
    urgency: "Act now",
    steps: [
      "Pull out curled, stunted tomato plants so whiteflies do not spread it.",
      "Use yellow sticky traps and weed edges to reduce whiteflies.",
      KVK_TREATMENT,
    ],
  },
  Tomato___Tomato_mosaic_virus: {
    title: "Tomato mosaic — keep tools and hands clean",
    urgency: "Act now",
    steps: [
      "Remove mottled tomato plants gently without brushing healthy ones.",
      "Wash hands with soap and clean tools between plants.",
      KVK_TREATMENT,
    ],
  },
  Tomato___healthy: HEALTHY_ADVICE,
};

export const ALL_SUPPORTED_LABELS = Object.keys(LABEL_ADVICE);

function normaliseKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const NORMALISED_LOOKUP: Array<{ normLabel: string; advice: DiseaseAdvice }> =
  Object.entries(LABEL_ADVICE).map(([label, advice]) => ({
    normLabel: normaliseKey(label),
    advice,
  }));

export function getDiseaseAdvice(
  label?: string | null,
  condition?: string | null,
  crop?: string | null
): DiseaseAdvice {
  if (label && LABEL_ADVICE[label]) {
    return LABEL_ADVICE[label];
  }

  const candidate =
    label ||
    (crop && condition ? `${crop} ${condition}` : condition || "");
  const norm = normaliseKey(candidate);

  if (norm) {
    const exact = NORMALISED_LOOKUP.find((entry) => entry.normLabel === norm);
    if (exact) return exact.advice;
  }

  if (normaliseKey(condition || "") === "healthy") {
    return HEALTHY_ADVICE;
  }

  if (!norm) {
    return {
      title: "Take another clear leaf photo",
      urgency: "Routine care",
      steps: [
        "Place one leaf on a plain background in daylight.",
        "Show the whole leaf clearly.",
        KVK_TREATMENT,
      ],
    };
  }

  return {
    title: `${condition || label} — check plant closely`,
    urgency: "Act soon",
    steps: [
      "Remove badly affected leaves away from the field.",
      "Water at the soil and keep plants spaced for airflow.",
      KVK_TREATMENT,
    ],
  };
}
