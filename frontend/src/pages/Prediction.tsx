import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Link2,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import type {
  FieldInputStatus,
  ImageAnalyzeResponse,
  PredictFieldInput,
  PredictResponse,
  PredictionStrategy,
  ValidateFieldInput,
  ValidationFlag,
} from "../api/types";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlassCard } from "../components/GlassCard";
import { LoadingState } from "../components/LoadingState";
import { ReliabilityBadge } from "../components/ReliabilityBadge";
import { useTechnicalView } from "../components/TechnicalViewContext";
import { useToast } from "../components/ToastProvider";
import {
  useAnalyzeImageMutation,
  usePredictMutation,
  useSchema,
  useSupportedImageClasses,
  useValidateMutation,
} from "../hooks/useApi";
import { DEMO_INPUT_PRESETS } from "../lib/demoPresets";
import { buildCropPlan, CROP_NAMES } from "../lib/cropGuide";
import { getDiseaseAdvice } from "../lib/diseaseAdvice";
import {
  formatAbstainReason,
  formatAlgorithm,
  formatFeature,
  formatMs,
  formatNumber,
  formatPct,
} from "../lib/format";

interface FieldDraft {
  value: string;
  status: FieldInputStatus;
  ageMinutes: string;
}

const STATUS_OPTIONS: { value: FieldInputStatus; label: string }[] = [
  { value: "provided", label: "Provided" },
  { value: "missing", label: "Missing" },
  { value: "unreliable", label: "Unreliable" },
];

export default function Prediction() {
  const { pushToast } = useToast();
  const { technicalView } = useTechnicalView();
  const schemaQuery = useSchema();
  const validateMutation = useValidateMutation();
  const predictMutation = usePredictMutation();
  const analyzeImageMutation = useAnalyzeImageMutation();

  // Image Evidence State (Independent Stream 1)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [imageResult, setImageResult] = useState<ImageAnalyzeResponse | null>(
    null
  );
  const [showSupportedClasses, setShowSupportedClasses] = useState(false);
  const [classFilter, setClassFilter] = useState("");
  const supportedClassesQuery = useSupportedImageClasses(showSupportedClasses);

  // Tabular Sensor State (Independent Stream 2)
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, FieldDraft>>(
    {}
  );
  const [growingCrop, setGrowingCrop] = useState<string>("");
  const [strategy, setStrategy] = useState<PredictionStrategy>("auto");
  const [treatUnreliableAsMissing, setTreatUnreliableAsMissing] =
    useState<boolean>(true);
  const [validationFlags, setValidationFlags] = useState<ValidationFlag[]>([]);
  const [validationValid, setValidationValid] = useState<boolean | null>(null);
  const [predictResult, setPredictResult] = useState<PredictResponse | null>(
    null
  );

  // Initialize field drafts from config-driven /api/schema
  useEffect(() => {
    if (!schemaQuery.data) return;
    setStrategy(schemaQuery.data.default_strategy);
    setFieldDrafts((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const initial: Record<string, FieldDraft> = {};
      for (const f of schemaQuery.data.features) {
        initial[f.name] = {
          value: "",
          status: "missing",
          ageMinutes: "",
        };
      }
      return initial;
    });
  }, [schemaQuery.data]);

  // Cleanup object URL on preview change
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setImageResult(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelect(file);
  };

  const runImageAnalysis = () => {
    if (!selectedFile) return;
    analyzeImageMutation.mutate(selectedFile, {
      onSuccess: (res) => {
        setImageResult(res);
        pushToast({
          title:
            res.supported && !res.ood_flag
              ? "Leaf photo checked"
              : "We could not confirm this leaf",
          message:
            res.supported && !res.ood_flag
              ? `Looks like ${res.crop ?? "crop"} — ${(
                  res.condition ?? "checked"
                ).replace(/_/g, " ")} (${formatPct(res.confidence)}).`
              : "Please upload a clearer photo of a supported crop leaf, or ask a local expert.",
          variant: res.supported && !res.ood_flag ? "success" : "warning",
        });
      },
      onError: (err) => {
        pushToast({
          title: "Could not check this photo",
          message: err instanceof Error ? err.message : "Upload failed",
          variant: "error",
          onRetry: runImageAnalysis,
        });
      },
    });
  };

  const clearImageEvidence = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setImageResult(null);
    analyzeImageMutation.reset();
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Build ValidateRequest & PredictRequest payloads
  const buildValidateFields = useCallback(
    (drafts: Record<string, FieldDraft>): Record<string, ValidateFieldInput> => {
      const out: Record<string, ValidateFieldInput> = {};
      for (const [name, draft] of Object.entries(drafts)) {
        const trimmedVal = draft.value.trim();
        const trimmedAge = draft.ageMinutes.trim();
        const parsedAge =
          trimmedAge === "" ? null : Number(trimmedAge);
        out[name] = {
          value:
            draft.status === "missing"
              ? null
              : trimmedVal === ""
                ? ""
                : Number.isNaN(Number(trimmedVal))
                  ? trimmedVal
                  : Number(trimmedVal),
          status: draft.status,
          age_minutes:
            parsedAge !== null && Number.isFinite(parsedAge) ? parsedAge : null,
        };
      }
      return out;
    },
    []
  );

  const buildPredictFields = useCallback(
    (drafts: Record<string, FieldDraft>): Record<string, PredictFieldInput> => {
      const out: Record<string, PredictFieldInput> = {};
      for (const [name, draft] of Object.entries(drafts)) {
        const trimmedVal = draft.value.trim();
        const parsedVal = trimmedVal === "" ? null : Number(trimmedVal);
        const trimmedAge = draft.ageMinutes.trim();
        const parsedAge = trimmedAge === "" ? null : Number(trimmedAge);

        out[name] = {
          value:
            draft.status === "missing" ||
            parsedVal === null ||
            !Number.isFinite(parsedVal)
              ? null
              : parsedVal,
          status: draft.status,
          age_minutes:
            parsedAge !== null && Number.isFinite(parsedAge) ? parsedAge : null,
        };
      }
      return out;
    },
    []
  );

  // Live debounced POST /api/validate
  useEffect(() => {
    if (Object.keys(fieldDrafts).length === 0) return;
    const timer = window.setTimeout(() => {
      validateMutation.mutate(
        { fields: buildValidateFields(fieldDrafts) },
        {
          onSuccess: (res) => {
            setValidationValid(res.valid);
            setValidationFlags(res.flags);
          },
        }
      );
    }, 120);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldDrafts, buildValidateFields]);

  const updateField = (name: string, patch: Partial<FieldDraft>) => {
    setFieldDrafts((prev) => {
      const current = prev[name] ?? {
        value: "",
        status: "missing" as FieldInputStatus,
        ageMinutes: "",
      };
      const next: FieldDraft = { ...current, ...patch };
      if (patch.status === "missing") {
        next.value = "";
      }
      return { ...prev, [name]: next };
    });
  };

  const applyDemoPreset = (presetId: string) => {
    const preset = DEMO_INPUT_PRESETS.find((p) => p.id === presetId);
    if (!preset || !schemaQuery.data) return;
    const next: Record<string, FieldDraft> = {};
    for (const f of schemaQuery.data.features) {
      const presetField = preset.fields[f.name];
      next[f.name] = presetField
        ? { ...presetField }
        : { value: "", status: "missing", ageMinutes: "" };
    }
    setFieldDrafts(next);
    setPredictResult(null);
    pushToast({
      title: "Sample readings loaded",
      message: `${preset.label} applied to your form only.`,
      variant: "info",
    });
  };

  const resetAllFields = () => {
    if (!schemaQuery.data) return;
    const next: Record<string, FieldDraft> = {};
    for (const f of schemaQuery.data.features) {
      next[f.name] = { value: "", status: "missing", ageMinutes: "" };
    }
    setFieldDrafts(next);
    setPredictResult(null);
  };

  const runPrediction = () => {
    // Check for non-numeric provided inputs before sending
    const invalidNumericFields = Object.entries(fieldDrafts).filter(
      ([, draft]) =>
        draft.status !== "missing" &&
        draft.value.trim() !== "" &&
        !Number.isFinite(Number(draft.value.trim()))
    );
    if (invalidNumericFields.length > 0) {
      pushToast({
        title: "Please enter numbers only",
        message: `Check the number in: ${invalidNumericFields
          .map(([k]) => formatFeature(k))
          .join(", ")}.`,
        variant: "warning",
      });
      return;
    }

    predictMutation.mutate(
      {
        fields: buildPredictFields(fieldDrafts),
        strategy,
        treat_unreliable_as_missing: treatUnreliableAsMissing,
        image_analysis_id: imageResult?.analysis_id ?? null,
      },
      {
        onSuccess: (res) => {
          setPredictResult(res);
          pushToast({
            title: res.abstained
              ? "We are not sure"
              : `Suggested crop: ${res.crop ?? "crop"}`,
            message: res.abstained
              ? formatAbstainReason(res.abstain_reason)
              : "See the result below.",
            variant: res.abstained ? "warning" : "success",
          });
        },
        onError: (err) => {
          pushToast({
            title: "Could not get crop advice",
            message: err instanceof Error ? err.message : "Request failed",
            variant: "error",
            onRetry: runPrediction,
          });
        },
      }
    );
  };

  const flagsByField = useMemo(() => {
    const map = new Map<string, ValidationFlag[]>();
    for (const flag of validationFlags) {
      const list = map.get(flag.name) ?? [];
      list.push(flag);
      map.set(flag.name, list);
    }
    return map;
  }, [validationFlags]);

  const filteredSupportedClasses = useMemo(() => {
    const classes = supportedClassesQuery.data?.classes ?? [];
    const q = classFilter.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(
      (c) =>
        c.crop.toLowerCase().includes(q) ||
        c.condition.toLowerCase().includes(q) ||
        c.label.toLowerCase().includes(q)
    );
  }, [supportedClassesQuery.data?.classes, classFilter]);

  const imageAdvice = imageResult
    ? imageResult.supported && !imageResult.ood_flag
      ? getDiseaseAdvice(
          imageResult.label,
          imageResult.condition,
          imageResult.crop
        )
      : {
          title: "We could not confirm a disease",
          urgency: "Routine care" as const,
          steps: [
            "Take a clear photo of one leaf in daylight on a plain background.",
            "Show the whole leaf clearly.",
            "Ask your local agriculture officer or Krishi Vigyan Kendra for treatment.",
          ],
        }
    : null;

  const cropPlan = useMemo(
    () => (growingCrop ? buildCropPlan(growingCrop, fieldDrafts) : null),
    [growingCrop, fieldDrafts]
  );

  return (
    <div className="space-y-6">
      {/* Page Header & Independent Stream Notice */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#202820]">
            Get crop advice &amp; check a leaf
          </h1>
          <p className="mt-1 text-sm text-[#737B73]">
            Check a leaf photo for common diseases, or enter your soil and
            weather readings for a crop suggestion.
          </p>
        </div>
      </div>

      <div
        role="note"
        className="callout flex items-start gap-3"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#245C40]" />
        <div>
          <span className="font-semibold">Two separate checks:</span>{" "}
          the leaf photo and the crop suggestion are independent. A photo never
          changes your crop advice.
        </div>
      </div>

      {/* SECTION 1: IMAGE EVIDENCE CARD (Strictly separate from Tabular) */}
      <GlassCard
        title="1 · Leaf image check"
        subtitle="Upload a clear photo of one leaf — checked separately from your crop suggestion"
        badge={
          <span className="rounded-full border border-[#245C40]/300/30 bg-[#DCEFE2] px-2.5 py-0.5 text-[11px] font-medium text-[#245C40]">
            Photo check
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => setShowSupportedClasses((v) => !v)}
            aria-expanded={showSupportedClasses}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-1.5 text-xs font-medium text-[#202820] hover:bg-[#F5F7F5] transition-colors"
          >
            <span>Crops &amp; diseases we know (38)</span>
            {showSupportedClasses ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        }
      >
        <div id="image" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Dropzone & Upload Controls */}
          <div className="space-y-4 lg:col-span-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                isDragging
                  ? "border-[#245C40]/30 bg-[#DCEFE2]"
                  : "border-[#E5EAE5] bg-white hover:border-[#E5EAE5]"
              }`}
            >
              {previewUrl ? (
                <div className="w-full space-y-3">
                  <div className="relative mx-auto h-48 w-full overflow-hidden rounded-lg border border-[#E5EAE5] bg-white">
                    <img
                      src={previewUrl}
                      alt="Selected leaf preview"
                      className="h-full w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={clearImageEvidence}
                      aria-label="Clear selected image"
                      className="absolute right-2 top-2 rounded-lg bg-white p-1.5 text-[#202820] hover:bg-white hover:text-[#202820]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#737B73]">
                    <span className="truncate font-medium text-[#202820]">
                      {selectedFile?.name}
                    </span>
                    <span>
                      {selectedFile
                        ? `${(selectedFile.size / 1024).toFixed(0)} KB`
                        : ""}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#245C40]/300/25 bg-[#DCEFE2] text-[#245C40]">
                    <Upload className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-[#202820]">
                    Drag &amp; drop a leaf photo here
                  </p>
                  <p className="mt-1 text-xs text-[#737B73]">
                    JPEG, PNG, or WEBP · max 5 MB
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3.5 py-2 text-xs font-medium text-[#202820] hover:bg-[#F5F7F5] transition-colors"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#245C40]" />
                    Choose leaf photo
                  </button>
                </>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Upload leaf image file"
                className="sr-only"
                onChange={(e) =>
                  handleFileSelect(e.target.files?.[0] ?? null)
                }
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={runImageAnalysis}
                disabled={!selectedFile || analyzeImageMutation.isPending}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#245C40] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E4A34] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {analyzeImageMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Checking photo…
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" />
                    Check leaf photo
                  </>
                )}
              </button>
              {selectedFile && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-2.5 text-xs font-medium text-[#202820] hover:bg-[#F5F7F5]"
                >
                  Replace
                </button>
              )}
            </div>

            {analyzeImageMutation.isError && (
              <ErrorBanner
                error={analyzeImageMutation.error}
                title="Could not use this photo"
                onRetry={runImageAnalysis}
              />
            )}
          </div>

          {/* Image Analysis Result Panel */}
          <div className="lg:col-span-7">
            {!imageResult ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-lg border border-[#E5EAE5] bg-white p-6 text-center">
                <Camera className="h-7 w-7 text-[#737B73]" />
                <p className="mt-3 text-sm font-medium text-[#202820]">
                  No leaf photo checked yet
                </p>
                <p className="mt-1 max-w-md text-xs text-[#737B73]">
                  Upload a clear photo of one leaf to check for possible
                  diseases. This check is separate from the crop advice below.
                </p>
              </div>
            ) : (
              <div className="space-y-4 rounded-lg border border-[#E5EAE5] bg-white p-5">
                {/* Supported / Unsupported & OOD Banner */}
                <div className="flex flex-wrap items-center gap-2">
                  {imageResult.supported ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#245C40]/300/40 bg-[#DCEFE2] px-3 py-1 text-xs font-medium text-[#245C40]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Checked
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D99A9A]/600/40 bg-[#FBEDED]0/15 px-3 py-1 text-xs font-medium text-[#A33A3A]">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Outside what we can check
                    </span>
                  )}

                  {imageResult.ood_flag && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D9B45A]/500/40 bg-[#FAF3E3]0/15 px-3 py-1 text-xs font-medium text-[#9A6B18]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Not sure about this photo
                    </span>
                  )}

                  {technicalView && (
                    <span className="ml-auto font-mono text-[11px] text-[#737B73]">
                      ID: {imageResult.analysis_id}
                    </span>
                  )}
                </div>

                {/* Primary Prediction Readout (only shown when photo is confirmed) */}
                {imageResult.supported && !imageResult.ood_flag && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-[#E5EAE5] bg-white p-3">
                      <div className="text-[11px] uppercase tracking-wider text-[#737B73]">
                        Crop
                      </div>
                      <div className="mt-1 text-base font-semibold text-[#202820]">
                        {imageResult.crop ?? "Unknown"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E5EAE5] bg-white p-3">
                      <div className="text-[11px] uppercase tracking-wider text-[#737B73]">
                        Condition
                      </div>
                      <div className="mt-1 text-base font-semibold text-[#245C40]">
                        {imageResult.condition
                          ? imageResult.condition.replace(/_/g, " ")
                          : "Unknown"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E5EAE5] bg-white p-3">
                      <div className="text-[11px] uppercase tracking-wider text-[#737B73]">
                        Confidence
                      </div>
                      <div className="mt-1 text-base font-semibold text-[#245C40] font-mono">
                        {formatPct(imageResult.confidence)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Top-k probabilities */}
                {imageResult.supported &&
                  !imageResult.ood_flag &&
                  imageResult.top_k.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#202820]">
                        Possible matches
                      </div>
                      <div className="space-y-2">
                        {imageResult.top_k.map((item) => (
                          <div key={item.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="truncate text-[#202820]">
                                {item.label.replace(/___/g, " — ").replace(/_/g, " ")}
                              </span>
                              <span className="font-mono text-[#245C40]">
                                {formatPct(item.prob)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F5F7F5]">
                              <div
                                className="h-full rounded-full bg-[#245C40]"
                                style={{
                                  width: `${Math.min(100, item.prob * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {imageAdvice && (
                  <div className="rounded-lg border border-[#245C40]/300/30 bg-[#DCEFE2] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-[#245C40]">
                          What to do now
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-[#202820]">
                          {imageAdvice.title}
                        </h3>
                      </div>
                      <span className="chip">{imageAdvice.urgency}</span>
                    </div>
                    <ol className="mt-3 space-y-2">
                      {imageAdvice.steps.map((step, idx) => (
                        <li key={idx} className="flex gap-2.5 text-sm text-[#202820]">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DCEFE2] text-[11px] font-semibold text-[#245C40]">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                    <p className="mt-3 border-t border-[#245C40]/300/20 pt-2 text-[11px] text-[#737B73]">
                      General guidance, not a diagnosis. Ask your local
                      agriculture officer.
                    </p>
                  </div>
                )}

                {technicalView && (
                  <div className="rounded-lg border border-[#E5EAE5] bg-white p-3 text-xs space-y-1.5 text-[#202820]">
                    <div>
                      Model:{" "}
                      <code className="font-mono text-[#202820]">
                        {imageResult.model_info.hf_id}
                      </code>{" "}
                      ({imageResult.model_info.model_version}) ·{" "}
                      {imageResult.model_info.license} ·{" "}
                      {imageResult.model_info.n_classes} classes
                    </div>
                    <div className="text-[#737B73]">
                      Dataset: {imageResult.model_info.dataset}
                    </div>
                    {imageResult.model_info.upstream_reported && (
                      <div className="text-[11px] text-[#737B73]">
                        upstream_reported:
                        {imageResult.model_info.upstream_reported
                          .plantvillage_test_accuracy != null &&
                          ` PlantVillage test ${formatPct(
                            imageResult.model_info.upstream_reported
                              .plantvillage_test_accuracy,
                            2
                          )}`}
                        {imageResult.model_info.upstream_reported
                          .cropped_plantdoc_accuracy != null &&
                          ` · Cropped PlantDoc ${formatPct(
                            imageResult.model_info.upstream_reported
                              .cropped_plantdoc_accuracy,
                            1
                          )}`}
                      </div>
                    )}
                    {imageResult.warnings.length > 0 && (
                      <ul className="list-disc pl-4 text-[11px] text-[#9A6B18] space-y-0.5 pt-1">
                        {imageResult.warnings.map((w, idx) => (
                          <li key={idx}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Expandable Supported Classes Drawer */}
        {showSupportedClasses && (
          <div className="mt-5 rounded-lg border border-[#E5EAE5] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#202820]">
                  Crops and diseases we can check (
                  {supportedClassesQuery.data?.n_classes ?? "…"})
                </h3>
                <p className="text-xs text-[#737B73]">
                  {technicalView
                    ? "Fetched live from GET /api/image/supported-classes (runtime id2label)."
                    : "Search by crop or disease name."}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#737B73]" />
                <input
                  type="text"
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  placeholder="Search crop or disease…"
                  aria-label="Filter supported image classes"
                  className="w-full rounded-lg border border-[#E5EAE5] bg-white pl-8 pr-3 py-1.5 text-xs text-[#202820] placeholder:text-[#737B73]"
                />
              </div>
            </div>

            {supportedClassesQuery.isLoading ? (
              <LoadingState label="Loading supported crops and diseases…" compact />
            ) : supportedClassesQuery.isError ? (
              <ErrorBanner
                error={supportedClassesQuery.error}
                title="Could not load crops and diseases"
                onRetry={() => void supportedClassesQuery.refetch()}
              />
            ) : (
              <div className="max-h-72 overflow-y-auto grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 pr-1">
                {filteredSupportedClasses.map((cls) => (
                  <div
                    key={cls.index}
                    className="flex items-center justify-between rounded-lg border border-[#E5EAE5] bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#202820] truncate">
                        {cls.crop}
                      </div>
                      <div className="text-[11px] text-[#737B73] truncate">
                        {cls.condition.replace(/_/g, " ")}
                      </div>
                    </div>
                    {technicalView && (
                      <span className="ml-2 font-mono text-[10px] text-[#737B73]">
                        #{cls.index}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {/* SECTION 2: TABULAR SENSOR CARD & TABULAR RESULT CARD */}
      <div id="tabular" className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Tabular Sensor Card */}
        <GlassCard
          className="xl:col-span-7"
          title="2 · Soil & weather inputs"
          subtitle={
            schemaQuery.data
              ? technicalView
                ? `Config-driven from /api/schema · ${schemaQuery.data.n_classes} crop classes · min_features = ${schemaQuery.data.min_features} · stale > ${schemaQuery.data.stale_threshold_minutes} min`
                : `Supports ${schemaQuery.data.n_classes} crops · leave any unknown reading marked Missing`
              : "Loading input fields…"
          }
          badge={
            validationValid !== null &&
            (() => {
              const issueCount = technicalView
                ? validationFlags.length
                : validationFlags.filter((f) => f.issue !== "missing").length;
              const clean = issueCount === 0;
              return (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    clean
                      ? "border-[#245C40]/300/35 bg-[#DCEFE2] text-[#245C40]"
                      : "border-[#D9B45A]/500/35 bg-[#FAF3E3]0/15 text-[#9A6B18]"
                  }`}
                >
                  {clean ? "Inputs ready" : `${issueCount} reading note(s)`}
                </span>
              );
            })()
          }
        >
          {schemaQuery.isLoading ? (
            <LoadingState label="Loading input fields…" compact />
          ) : schemaQuery.isError || !schemaQuery.data ? (
            <ErrorBanner
              error={schemaQuery.error}
              title="Could not load input fields"
              onRetry={() => void schemaQuery.refetch()}
            />
          ) : (
            <div className="space-y-5">
              {/* Crop the farmer is growing */}
              <div className="rounded-lg border border-[#E5EAE5] bg-white p-4">
                <label htmlFor="growing-crop" className="text-xs font-semibold text-[#202820]">
                  Which crop are you growing?
                </label>
                <p className="subtle mt-1">
                  Pick your crop and we will suggest steps using the readings you enter.
                </p>
                <select
                  id="growing-crop"
                  value={growingCrop}
                  onChange={(e) => setGrowingCrop(e.target.value)}
                  className="field-input mt-2 w-full sm:w-80"
                >
                  <option value="">Select a crop</option>
                  {CROP_NAMES.map((name) => (
                    <option key={name} value={name} className="capitalize">
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sample quick-fill buttons */}
              <div className="rounded-lg border border-[#D9B45A]/500/25 bg-[#FAF3E3] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A6B18]">
                    Try an example (sample readings only)
                  </span>
                  <button
                    type="button"
                    onClick={resetAllFields}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-2 py-1 text-[11px] text-[#202820] hover:bg-[#F5F7F5]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Clear All
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {DEMO_INPUT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyDemoPreset(preset.id)}
                      title={preset.description}
                      className="rounded-lg border border-[#D9B45A]/50 bg-[#FAF3E3]0/10 px-3 py-1.5 text-xs font-medium text-[#9A6B18] hover:bg-[#FAF3E3]0/20 transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Feature Inputs */}
              <div className="space-y-3">
                {schemaQuery.data.features.map((feature) => {
                  const draft = fieldDrafts[feature.name] ?? {
                    value: "",
                    status: "missing" as FieldInputStatus,
                    ageMinutes: "",
                  };
                  const allFlags = flagsByField.get(feature.name) ?? [];
                  const flags = technicalView
                    ? allFlags
                    : allFlags.filter((f) => f.issue !== "missing");

                  return (
                    <div
                      key={feature.name}
                      className={`rounded-lg border p-3.5 transition-colors ${
                        flags.length > 0
                          ? "border-[#D9B45A]/500/35 bg-white"
                          : "border-[#E5EAE5] bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor={`field-${feature.name}`}
                            className="text-sm font-semibold text-[#202820]"
                          >
                            {feature.label}
                          </label>
                          <span className="rounded bg-[#F5F7F5] px-1.5 py-0.5 text-[11px] text-[#202820]">
                            {technicalView
                              ? `${feature.name} (${feature.unit})`
                              : feature.unit}
                          </span>
                          <span className="text-[11px] text-[#737B73]">
                            Range: {feature.min}–{feature.max}
                          </span>
                          {!feature.used_by_model && (
                            <span className="rounded-full border border-[#E5EAE5]/40 bg-[#F5F7F5] px-2 py-0.5 text-[10px] font-medium text-[#202820]">
                              {technicalView
                                ? "not used by model"
                                : "for your records only"}
                            </span>
                          )}
                        </div>

                        {/* 3-State Segmented Control */}
                        <div
                          role="radiogroup"
                          aria-label={`${feature.label} status`}
                          className="inline-flex rounded-lg border border-[#E5EAE5] bg-white p-0.5"
                        >
                          {STATUS_OPTIONS.map((opt) => {
                            const active = draft.status === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() =>
                                  updateField(feature.name, {
                                    status: opt.value,
                                  })
                                }
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                  active
                                    ? opt.value === "provided"
                                      ? "bg-[#DCEFE2] text-[#245C40] border border-[#245C40]/300/40"
                                      : opt.value === "unreliable"
                                        ? "bg-[#FAF3E3]0/20 text-[#9A6B18] border border-[#D9B45A]/500/40"
                                        : "bg-[#EEF2EE] text-[#202820] border border-[#E5EAE5]"
                                    : "text-[#737B73] hover:text-[#202820] border border-transparent"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <input
                            id={`field-${feature.name}`}
                            type="text"
                            inputMode="decimal"
                            disabled={draft.status === "missing"}
                            value={draft.value}
                            onChange={(e) =>
                              updateField(feature.name, {
                                value: e.target.value,
                              })
                            }
                            placeholder={
                              draft.status === "missing"
                                ? "Marked as missing"
                                : `Enter ${feature.label.toLowerCase()} (${feature.unit})`
                            }
                            aria-label={`${feature.label} value`}
                            className="w-full rounded-lg border border-[#E5EAE5] bg-white px-3 py-2 text-xs sm:text-sm text-[#202820] placeholder:text-[#737B73] disabled:cursor-not-allowed disabled:opacity-50"
                          />
                        </div>
                        <div className="relative">
                          <Clock className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#737B73]" />
                          <input
                            type="number"
                            min={0}
                            disabled={draft.status === "missing"}
                            value={draft.ageMinutes}
                            onChange={(e) =>
                              updateField(feature.name, {
                                ageMinutes: e.target.value,
                              })
                            }
                            placeholder="Reading age in minutes (optional)"
                            aria-label={`${feature.label} measured age in minutes`}
                            className="w-full rounded-lg border border-[#E5EAE5] bg-white pl-8 pr-3 py-2 text-xs sm:text-sm text-[#202820] placeholder:text-[#737B73] disabled:cursor-not-allowed disabled:opacity-50"
                          />
                        </div>
                      </div>

                      {/* Inline validation flags */}
                      {flags.length > 0 && (
                        <div className="mt-2.5 space-y-1">
                          {flags.map((flag, i) => (
                            <div
                              key={`${flag.issue}-${i}`}
                              className="flex flex-wrap items-center gap-2 text-[11px] text-[#9A6B18]"
                            >
                              {technicalView ? (
                                <>
                                  <span className="rounded bg-[#FAF3E3]0/20 px-1.5 py-0.5 font-mono font-semibold text-[#9A6B18]">
                                    {flag.issue}
                                  </span>
                                  <span className="font-mono text-[#737B73]">
                                    [{flag.rule}]
                                  </span>
                                </>
                              ) : (
                                <span className="rounded bg-[#FAF3E3]0/20 px-1.5 py-0.5 font-medium text-[#9A6B18]">
                                  Check reading
                                </span>
                              )}
                              {flag.message && (
                                <span className="text-[#202820]">
                                  {flag.message}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Strategy & Unreliable/Stale Policy Controls */}
              <div className="rounded-lg border border-[#E5EAE5] bg-white p-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="mb-1.5 block font-semibold text-[#202820]">
                      How to handle missing readings
                    </span>
                    <select
                      value={strategy}
                      onChange={(e) =>
                        setStrategy(e.target.value as PredictionStrategy)
                      }
                      aria-label="How to handle missing readings"
                      className="w-full rounded-lg border border-[#E5EAE5] bg-white px-3 py-2 text-xs sm:text-sm text-[#202820]"
                    >
                      <option value="auto">
                        {technicalView
                          ? "Auto (KNN if observed ≥ 50%, else Available-Only)"
                          : "Smart choice (recommended)"}
                      </option>
                      {schemaQuery.data.algorithms.map((alg) => (
                        <option key={alg} value={alg}>
                          {formatAlgorithm(alg)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-col justify-end">
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5EAE5] bg-white px-3 py-2">
                      <div>
                        <div className="text-xs font-semibold text-[#202820]">
                          Ignore old or unreliable readings
                        </div>
                        <div className="text-[11px] text-[#737B73]">
                          Treats readings marked Unreliable or older than{" "}
                          {schemaQuery.data.stale_threshold_minutes >= 60
                            ? `${Math.round(schemaQuery.data.stale_threshold_minutes / 60)} hours`
                            : `${schemaQuery.data.stale_threshold_minutes} min`}{" "}
                          as missing
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={treatUnreliableAsMissing}
                        onChange={(e) =>
                          setTreatUnreliableAsMissing(e.target.checked)
                        }
                        aria-label="Treat unreliable and stale readings as missing"
                        className="h-4 w-4 accent-emerald-500 rounded"
                      />
                    </label>
                  </div>
                </div>

                {/* Linked Image Audit Notice */}
                {imageResult && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#245C40]/200/25 bg-[#F5F7F5] px-3 py-2 text-xs text-[#245C40]">
                    <div className="flex items-center gap-2">
                      <Link2 className="h-3.5 w-3.5 text-[#245C40] shrink-0" />
                      <span>
                        A leaf photo was checked separately. It does not change
                        your crop advice.
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={runPrediction}
                  disabled={predictMutation.isPending}
                  className="btn-primary w-full"
                >
                  {predictMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Finding best crop…
                    </>
                  ) : (
                    <>
                      <SlidersHorizontal className="h-4 w-4" />
                      Get crop advice
                    </>
                  )}
                </button>

                {predictMutation.isError && (
                  <ErrorBanner
                    error={predictMutation.error}
                    title="Could not get crop advice"
                    onRetry={runPrediction}
                  />
                )}
              </div>
            </div>
          )}
        </GlassCard>

        {/* SECTION 3: TABULAR RESULT CARD (Strictly separate from Image card) */}
        <GlassCard
          className="xl:col-span-5"
          title="3 · Crop recommendation"
          subtitle="Best crop match, how sure we are, and steps for the crop you grow"
          badge={
            predictResult && (
              <ReliabilityBadge
                level={predictResult.uncertainty.reliability_level}
              />
            )
          }
        >
          {!predictResult ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-[#E5EAE5] bg-white p-6 text-center">
              <Sparkles className="h-8 w-8 text-[#737B73]" />
              <h3 className="mt-3 text-sm font-semibold text-[#202820]">
                Ready for your readings
              </h3>
              <p className="mt-1.5 max-w-sm text-xs text-[#737B73]">
                Enter your soil and weather readings (or load an example), then
                click <strong>Get crop advice</strong>. You will see the
                suggestion, how sure we are, and which readings were filled in.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Predicted Crop OR Prominent Abstention Banner */}
              {predictResult.abstained ? (
                <div
                  role="alert"
                  className="rounded-lg border border-[#D99A9A]/600/40 bg-[#FBEDED] p-4"
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-[#A33A3A]" />
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#A33A3A]">
                        We are not sure enough to answer
                      </div>
                      <div className="mt-1 text-lg font-bold text-[#202820]">
                        No Crop Recommended
                      </div>
                      <p className="mt-1 text-xs text-[#A33A3A]">
                        {formatAbstainReason(predictResult.abstain_reason)}
                      </p>
                      <p className="mt-2 text-xs text-[#A33A3A]">
                        Please check a local expert or add more readings.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-[#245C40]/300/30 bg-[#DCEFE2] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-[#245C40]">
                      Recommended Crop
                    </span>
                    {technicalView && (
                      <span className="font-mono text-[11px] text-[#737B73]">
                        {formatMs(predictResult.latency_ms)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-2xl font-bold capitalize text-[#202820]">
                    {predictResult.crop}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#202820]">
                    <span className="rounded-lg bg-[#F5F7F5] px-2 py-0.5">
                      How we handled gaps:{" "}
                      <strong className="text-[#245C40]">
                        {formatAlgorithm(predictResult.strategy_used)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Top-K Probabilities */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#737B73]">
                  Other possible crops
                </h3>
                {predictResult.top_k.length === 0 ? (
                  <p className="text-xs text-[#737B73]">
                    No other crop matches available.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {predictResult.top_k.map((item, idx) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="capitalize font-medium text-[#202820]">
                            {idx + 1}. {item.label}
                          </span>
                          <span className="font-mono text-[#245C40]">
                            {formatPct(item.prob)}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#F5F7F5]">
                          <div
                            className={`h-full rounded-full ${
                              idx === 0 ? "bg-[#245C40]" : "bg-[#F5F7F5]0/70"
                            }`}
                            style={{
                              width: `${Math.min(100, item.prob * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Uncertainty Breakdown (Technical view) */}
              {technicalView && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#737B73]">
                    Uncertainty Breakdown
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-lg border border-[#E5EAE5] bg-white p-2.5">
                      <div className="text-[11px] text-[#737B73]">
                        Uncertainty
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold text-[#202820]">
                        {formatNumber(predictResult.uncertainty.entropy, 3)}
                      </div>
                      <div className="text-[10px] text-[#737B73]">
                        gate eps ≤ {formatNumber(predictResult.model_info.eps, 2)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E5EAE5] bg-white p-2.5">
                      <div className="text-[11px] text-[#737B73]">
                        Top-2 Margin
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold text-[#202820]">
                        {formatNumber(predictResult.uncertainty.margin, 3)}
                      </div>
                      <div className="text-[10px] text-[#737B73]">
                        gate tau ≥ {formatNumber(predictResult.model_info.tau, 2)}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1 rounded-lg border border-[#E5EAE5] bg-white p-2.5">
                      <div className="text-[11px] text-[#737B73]">
                        Observed Ratio
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold text-[#202820]">
                        {formatPct(predictResult.uncertainty.observed_ratio, 1)}
                      </div>
                      <div className="text-[10px] text-[#737B73]">
                        {predictResult.uncertainty.observed_count} obs ·{" "}
                        {predictResult.uncertainty.estimated_count} est
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Empirical Reference (Technical view) */}
              {technicalView && (
                <div className="rounded-lg border border-[#E5EAE5] bg-white p-3 text-xs">
                  <div className="font-semibold text-[#202820] flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#245C40]" />
                    Empirical Reference at Nearest Missing Level
                  </div>
                  {predictResult.uncertainty.empirical_reference ? (
                    <div className="mt-1.5 space-y-1 text-[#202820]">
                      <div>
                        At{" "}
                        <strong>
                          {
                            predictResult.uncertainty.empirical_reference
                              .missing_pct
                          }
                          %
                        </strong>{" "}
                        missingness using{" "}
                        <strong>
                          {formatAlgorithm(
                            predictResult.uncertainty.empirical_reference
                              .algorithm
                          )}
                        </strong>{" "}
                        ({predictResult.uncertainty.empirical_reference.n_repeats}{" "}
                        repeats):
                      </div>
                      <div className="flex flex-wrap gap-3 font-mono text-[#245C40]">
                        <span>
                          Mean Acc:{" "}
                          {formatPct(
                            predictResult.uncertainty.empirical_reference
                              .mean_accuracy
                          )}
                        </span>
                        {predictResult.uncertainty.empirical_reference
                          .mean_selective_accuracy !== null &&
                          predictResult.uncertainty.empirical_reference
                            .mean_selective_accuracy !== undefined && (
                            <span>
                              Selective Acc:{" "}
                              {formatPct(
                                predictResult.uncertainty.empirical_reference
                                  .mean_selective_accuracy
                              )}
                            </span>
                          )}
                      </div>
                      <div className="font-mono text-[10px] text-[#737B73]">
                        Source:{" "}
                        {
                          predictResult.uncertainty.empirical_reference
                            .experiment_id
                        }
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-[#737B73]">
                      No stored checks exist yet for reference accuracy. Run a
                      check on Check results first.
                    </p>
                  )}
                </div>
              )}

              {/* Fields Report Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#737B73]">
                  Readings used (your values vs filled-in estimates)
                </h3>
                <div className="overflow-x-auto rounded-lg border border-[#E5EAE5]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white text-[#737B73]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Reading</th>
                        <th className="px-3 py-2 font-medium">Value used</th>
                        <th className="px-3 py-2 font-medium">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAE5] bg-white text-[#202820]">
                      {predictResult.fields_report.map((row) => (
                        <tr key={row.name}>
                          <td className="px-3 py-2 font-medium">
                            {technicalView ? (
                              <span className="font-mono">{row.name}</span>
                            ) : (
                              formatFeature(row.name)
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono">
                            {row.used_value !== null &&
                            row.used_value !== undefined
                              ? formatNumber(row.used_value, 2)
                              : "—"}
                          </td>
                          <td className="px-3 py-2">
                            {row.method === "not_used_by_model" ? (
                              <span className="inline-flex items-center rounded-md border border-[#E5EAE5] bg-[#F5F7F5] px-2 py-0.5 text-[11px] text-[#202820]">
                                Not used for crop choice
                              </span>
                            ) : row.is_estimated ? (
                              <span className="inline-flex items-center rounded-md border border-[#D9B45A]/500/35 bg-[#FAF3E3]0/15 px-2 py-0.5 text-[11px] font-medium text-[#9A6B18]">
                                {technicalView
                                  ? `Estimated (${row.method})`
                                  : "Estimated"}
                              </span>
                            ) : row.used_value === null ||
                              row.used_value === undefined ? (
                              <span className="inline-flex items-center rounded-md border border-[#E5EAE5] bg-[#F5F7F5] px-2 py-0.5 text-[11px] text-[#202820]">
                                Missing
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-[#245C40]/300/35 bg-[#DCEFE2] px-2 py-0.5 text-[11px] font-medium text-[#245C40]">
                                {technicalView
                                  ? `Measured (${row.method})`
                                  : "Measured"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mandatory Disclaimer */}
              <div className="rounded-lg border border-[#E5EAE5] bg-white p-3 text-[11px] text-[#202820] leading-relaxed">
                <strong className="text-[#202820]">A note on confidence:</strong>{" "}
                Confidence is a guide from past checks, not a promise for your
                field. Always use your local knowledge too.
              </div>
            </div>
          )}

          {growingCrop && cropPlan ? (
            <div className="mt-4 rounded-lg border border-[#245C40]/300/30 bg-[#DCEFE2] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#245C40]">
                    Growing plan
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-[#202820]">
                    {cropPlan.title}
                  </h3>
                </div>
                <span className="chip capitalize">{growingCrop}</span>
              </div>
              <p className="subtle mt-1.5">{cropPlan.summary}</p>
              <ol className="mt-3 space-y-2">
                {cropPlan.steps.map((step, idx) => (
                  <li key={idx} className="flex gap-2.5 text-sm text-[#202820]">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DCEFE2] text-[11px] font-semibold text-[#245C40]">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 border-t border-[#245C40]/300/20 pt-2 text-[11px] text-[#737B73]">
                General guidance, not a diagnosis. Ask your local agriculture
                officer.
              </p>
            </div>
          ) : (
            <div className="callout mt-4">
              Select the crop you are growing in step 2, then enter your
              readings for a short growing plan.
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
