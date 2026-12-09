import {
  CheckCircle2,
  Download,
  FlaskConical,
  History,
  Info,
  Loader2,
  Play,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiClient } from "../api/client";
import type {
  AlgorithmName,
  ExperimentAggregateRow,
  MissingMechanism,
  ReportFormat,
} from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlassCard } from "../components/GlassCard";
import { LoadingState } from "../components/LoadingState";
import { useTechnicalView } from "../components/TechnicalViewContext";
import { useToast } from "../components/ToastProvider";
import {
  useCreateExperimentMutation,
  useExperiment,
  useExperiments,
  useSchema,
} from "../hooks/useApi";
import {
  ALGORITHM_COLORS,
  ALGORITHM_LABELS,
  ALGORITHM_ORDER,
  ALGORITHM_SHORT_LABELS,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_STYLE,
} from "../lib/constants";
import { computeKeyFindings } from "../lib/findings";
import {
  formatAlgorithm,
  formatDateTime,
  formatMechanism,
  formatNumber,
  formatPct,
  formatPercentValue,
} from "../lib/format";

const DEFAULT_MISSING_LEVELS = [0, 10, 20, 40, 60, 80];

export default function Experiments() {
  const { pushToast } = useToast();
  const { technicalView } = useTechnicalView();
  const schemaQuery = useSchema();
  const experimentsQuery = useExperiments();
  const createExperiment = useCreateExperimentMutation();

  const availableLevels =
    schemaQuery.data?.missing_levels ?? DEFAULT_MISSING_LEVELS;
  const availableAlgorithms = schemaQuery.data?.algorithms ?? ALGORITHM_ORDER;

  // Form state
  const [selectedLevels, setSelectedLevels] = useState<number[]>(
    DEFAULT_MISSING_LEVELS
  );
  const [selectedAlgorithms, setSelectedAlgorithms] =
    useState<AlgorithmName[]>(ALGORITHM_ORDER);
  const [nRepeats, setNRepeats] = useState<number>(3);
  const seed = 42;
  const [mechanism, setMechanism] = useState<MissingMechanism>("mcar");

  // Active inspected experiment ID
  const [selectedExpId, setSelectedExpId] = useState<string | null>(null);
  const [downloadingFormat, setDownloadingFormat] = useState<string | null>(
    null
  );

  // Auto-select newest experiment when list loads
  useEffect(() => {
    const list = experimentsQuery.data?.experiments;
    if (!selectedExpId && list && list.length > 0) {
      setSelectedExpId(list[0].experiment_id);
    }
  }, [experimentsQuery.data?.experiments, selectedExpId]);

  const detailQuery = useExperiment(selectedExpId);
  const detail = detailQuery.data;

  const toggleLevel = (lvl: number) => {
    setSelectedLevels((prev) =>
      prev.includes(lvl)
        ? prev.length > 1
          ? prev.filter((v) => v !== lvl)
          : prev
        : [...prev, lvl].sort((a, b) => a - b)
    );
  };

  const toggleAlgorithm = (alg: AlgorithmName) => {
    setSelectedAlgorithms((prev) =>
      prev.includes(alg)
        ? prev.length > 1
          ? prev.filter((a) => a !== alg)
          : prev
        : [...prev, alg]
    );
  };

  const handleLaunch = () => {
    createExperiment.mutate(
      {
        missing_levels: selectedLevels,
        algorithms: selectedAlgorithms,
        n_repeats: nRepeats,
        seed,
        mechanism,
      },
      {
        onSuccess: (res) => {
          setSelectedExpId(res.experiment_id);
          pushToast({
            title: "Check started",
            message: `Running ${nRepeats} passes at ${selectedLevels.length} missing-data levels.`,
            variant: "success",
          });
        },
        onError: (err) => {
          pushToast({
            title: "Could not start the check",
            message: err instanceof Error ? err.message : "Request failed",
            variant: "error",
            onRetry: handleLaunch,
          });
        },
      }
    );
  };

  const handleDownload = async (expId: string, format: ReportFormat) => {
    const key = `${expId}-${format}`;
    setDownloadingFormat(key);
    try {
      await apiClient.downloadExperimentReport(expId, format);
      pushToast({
        title: "Report downloaded",
        message: `Exported ${expId}.${format}`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Download failed",
        message: err instanceof Error ? err.message : "Unable to export report",
        variant: "error",
        onRetry: () => void handleDownload(expId, format),
      });
    } finally {
      setDownloadingFormat(null);
    }
  };

  const summaryAlgorithms = useMemo(() => {
    if (!detail?.summary) return availableAlgorithms;
    const present = new Set(detail.summary.map((s) => s.algorithm));
    return ALGORITHM_ORDER.filter((alg) => present.has(alg));
  }, [detail?.summary, availableAlgorithms]);

  // Build chart datasets strictly from API summary rows
  const chartSeries = useMemo(() => {
    const summary = detail?.summary ?? [];
    const byLevel = new Map<number, Record<string, number>>();
    const lookup = new Map<string, ExperimentAggregateRow>();

    for (const row of summary) {
      lookup.set(`${row.missing_pct}-${row.algorithm}`, row);
      const entry = byLevel.get(row.missing_pct) ?? {
        missing_pct: row.missing_pct,
        effective_missing_pct: Number(row.effective_missing_pct_mean.toFixed(1)),
      };
      entry[`${row.algorithm}_acc`] = Number(
        (row.accuracy_mean * 100).toFixed(2)
      );
      entry[`${row.algorithm}_acc_std`] = Number(
        (row.accuracy_std * 100).toFixed(2)
      );
      entry[`${row.algorithm}_f1`] = Number(
        (row.f1_macro_mean * 100).toFixed(2)
      );
      entry[`${row.algorithm}_f1_std`] = Number(
        (row.f1_macro_std * 100).toFixed(2)
      );
      if (
        row.imputation_rmse_mean !== null &&
        row.imputation_rmse_mean !== undefined
      ) {
        entry[`${row.algorithm}_rmse`] = Number(
          row.imputation_rmse_mean.toFixed(3)
        );
        entry[`${row.algorithm}_rmse_std`] = Number(
          (row.imputation_rmse_std ?? 0).toFixed(3)
        );
      }
      entry[`${row.algorithm}_fit_ms`] = Number(row.fit_ms_mean.toFixed(2));
      entry[`${row.algorithm}_infer_ms`] = Number(row.infer_ms_mean.toFixed(2));
      entry[`${row.algorithm}_entropy`] = Number(
        row.mean_entropy_mean.toFixed(3)
      );
      entry[`${row.algorithm}_cov`] = Number(
        (row.coverage_mean * 100).toFixed(2)
      );
      if (
        row.selective_accuracy_mean !== null &&
        row.selective_accuracy_mean !== undefined
      ) {
        entry[`${row.algorithm}_sel_acc`] = Number(
          (row.selective_accuracy_mean * 100).toFixed(2)
        );
      }
      byLevel.set(row.missing_pct, entry);
    }

    const sorted = Array.from(byLevel.values()).sort(
      (a, b) => a.missing_pct - b.missing_pct
    );

    return { rows: sorted, lookup };
  }, [detail?.summary]);

  const findings = useMemo(() => computeKeyFindings(detail), [detail]);

  const totalPlannedRuns =
    selectedLevels.length * selectedAlgorithms.length * nRepeats;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#202820]">
          Check how advice holds up
        </h1>
        <p className="mt-1 text-sm text-[#737B73]">
          See which approach gives the most reliable crop advice when readings
          are missing or late. Download a report if you want to keep the numbers.
        </p>
      </div>

      {/* Configuration & History Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Experiment Config Card */}
        <GlassCard
          className="xl:col-span-7"
          title="Set up a field check"
          subtitle="Choose how much data might be missing, then run the check."
        >
          <div className="space-y-5">
            {/* Missing Levels */}
            <div>
              <div className="mb-2 text-xs font-semibold text-[#202820]">
                How many readings are missing (%)
              </div>
              <div className="flex flex-wrap gap-2">
                {availableLevels.map((lvl) => {
                  const active = selectedLevels.includes(lvl);
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => toggleLevel(lvl)}
                      aria-pressed={active}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-medium transition-colors ${
                        active
                          ? "border-[#245C40]/300/45 bg-[#DCEFE2] text-[#245C40]"
                          : "border-[#E5EAE5] bg-white text-[#737B73] hover:text-[#202820]"
                      }`}
                    >
                      {lvl}%
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Algorithms */}
            <div>
              <div className="mb-2 text-xs font-semibold text-[#202820]">
                Ways of handling missing readings
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {availableAlgorithms.map((alg) => {
                  const active = selectedAlgorithms.includes(alg);
                  return (
                    <button
                      key={alg}
                      type="button"
                      onClick={() => toggleAlgorithm(alg)}
                      aria-pressed={active}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        active
                          ? "border-[#245C40]/300/45 bg-[#DCEFE2] text-[#245C40]"
                          : "border-[#E5EAE5] bg-white text-[#737B73] hover:text-[#202820]"
                      }`}
                    >
                      <span>{ALGORITHM_LABELS[alg]}</span>
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: ALGORITHM_COLORS[alg] }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Repeats, Seed, Mechanism */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#202820]">
                  Repeats (1–10)
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={nRepeats}
                  onChange={(e) =>
                    setNRepeats(
                      Math.min(10, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  aria-label="Number of repeats"
                  className="w-full rounded-lg border border-[#E5EAE5] bg-white px-3 py-2 text-xs text-[#202820]"
                />
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-[#202820]">
                  When data is missing
                </span>
                <select
                  value={mechanism}
                  onChange={(e) =>
                    setMechanism(e.target.value as MissingMechanism)
                  }
                  aria-label="Type of missing readings"
                  className="w-full rounded-lg border border-[#E5EAE5] bg-white px-3 py-2 text-xs text-[#202820]"
                >
                  <option value="mcar">Some readings are missing</option>
                  <option value="whole_feature_dropout">
                    A sensor stopped working
                  </option>
                </select>
              </label>
            </div>

            <div className="callout flex items-start gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#245C40]" />
              <span>
                If a sensor stops working, that whole reading is unavailable.
                AgriSense still advises using what you do have, and tells you
                when there is not enough information to be sure.
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[#737B73]">
                Checks to run:{" "}
                <strong className="font-mono text-[#202820]">
                  {totalPlannedRuns}
                </strong>{" "}
                runs
              </span>
              <button
                type="button"
                onClick={handleLaunch}
                disabled={createExperiment.isPending}
                className="btn-primary"
              >
                {createExperiment.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Queuing…
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Run checks
                  </>
                )}
              </button>
            </div>
          </div>
        </GlassCard>

        {/* Experiment History List */}
        <GlassCard
          className="xl:col-span-5"
          title="Past checks"
          subtitle="Click a check to see its result or download a report"
          badge={<History className="h-4 w-4 text-[#737B73]" />}
        >
          {experimentsQuery.isLoading ? (
            <LoadingState label="Loading past checks…" compact />
          ) : experimentsQuery.isError ? (
            <ErrorBanner
              error={experimentsQuery.error}
              title="Could not load past checks"
              onRetry={() => void experimentsQuery.refetch()}
            />
          ) : !experimentsQuery.data ||
            experimentsQuery.data.experiments.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title="No checks yet"
              description="Start a check on the left to see results here."
            />
          ) : (
            <div className="max-h-[430px] space-y-2.5 overflow-y-auto pr-1">
              {experimentsQuery.data.experiments.map((exp) => {
                const isSelected = exp.experiment_id === selectedExpId;
                return (
                  <div
                    key={exp.experiment_id}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? "border-[#245C40]/300/50 bg-[#DCEFE2]"
                        : "border-[#E5EAE5] bg-white hover:border-[#E5EAE5]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedExpId(exp.experiment_id)}
                        className="text-left text-xs font-semibold text-[#202820] hover:text-[#245C40]"
                      >
                        Check · {formatDateTime(exp.created_at)}
                      </button>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          exp.status === "completed"
                            ? "bg-[#DCEFE2] text-[#245C40]"
                            : exp.status === "failed"
                              ? "bg-[#FBEDED]0/15 text-[#A33A3A]"
                              : "bg-[#F5F7F5]0/15 text-[#245C40]"
                        }`}
                      >
                        {exp.status === "running" || exp.status === "queued" ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : exp.status === "completed" ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {exp.status === "completed"
                          ? "Done"
                          : exp.status === "failed"
                            ? "Could not finish"
                            : exp.status === "running"
                              ? "Running"
                              : "Waiting"}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#737B73]">
                      <span>
                        {formatMechanism(exp.config.mechanism)} ·{" "}
                        {exp.config.n_repeats} passes
                      </span>
                      <span>{formatDateTime(exp.created_at)}</span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedExpId(exp.experiment_id)}
                        className="text-xs font-medium text-[#245C40] hover:underline"
                      >
                        {isSelected ? "Viewing results" : "Open results"}
                      </button>

                      {exp.status === "completed" && (
                        <div className="flex items-center gap-1.5">
                          {(["csv", "json", "html"] as ReportFormat[]).map(
                            (fmt) => (
                              <button
                                key={fmt}
                                type="button"
                                disabled={
                                  downloadingFormat ===
                                  `${exp.experiment_id}-${fmt}`
                                }
                                onClick={() =>
                                  void handleDownload(exp.experiment_id, fmt)
                                }
                                aria-label={`Download ${fmt.toUpperCase()} report for ${exp.experiment_id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-2 py-1 text-[10px] font-semibold uppercase text-[#202820] hover:bg-[#F5F7F5]"
                              >
                                <Download className="h-3 w-3" />
                                {fmt}
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Selected Experiment Detail View */}
      {selectedExpId && (
        <div className="space-y-6">
          {detailQuery.isLoading ? (
            <LoadingState label="Loading this check…" />
          ) : detailQuery.isError ? (
            <ErrorBanner
              error={detailQuery.error}
              title="Could not load this check"
              onRetry={() => void detailQuery.refetch()}
            />
          ) : detail ? (
            <>
              {/* Live Progress / Header Card */}
              <GlassCard
                title="Check result"
                subtitle={`${formatMechanism(detail.config.mechanism)} · ${
                  detail.config.n_repeats
                } passes · ${formatDateTime(detail.created_at)}`}
                actions={
                  detail.status === "completed" && (
                    <div className="flex items-center gap-2">
                      {(["csv", "json", "html"] as ReportFormat[]).map(
                        (fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() =>
                              void handleDownload(detail.experiment_id, fmt)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-1.5 text-xs font-medium uppercase text-[#202820] hover:bg-[#F5F7F5]"
                          >
                            <Download className="h-3.5 w-3.5 text-[#245C40]" />
                            {fmt}
                          </button>
                        )
                      )}
                    </div>
                  )
                }
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#202820]">
                      {(detail.status === "queued" ||
                        detail.status === "running") && (
                        <Loader2 className="h-4 w-4 animate-spin text-[#245C40]" />
                      )}
                      Status:{" "}
                      <strong className="text-[#245C40]">
                        {detail.status === "completed"
                          ? "Done"
                          : detail.status === "failed"
                            ? "Could not finish"
                            : detail.status === "running"
                              ? "Running"
                              : "Waiting"}
                      </strong>
                    </span>
                    <span className="font-mono text-[#202820]">
                      {detail.progress.completed_runs} /{" "}
                      {detail.progress.total_runs}{" "}
                      {technicalView ? "runs" : "checks"} (
                      {detail.progress.pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F5F7F5]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        detail.status === "failed"
                          ? "bg-[#FBEDED]0"
                          : "bg-[#245C40]"
                      }`}
                      style={{ width: `${detail.progress.pct}%` }}
                    />
                  </div>
                  {detail.error && (
                    <div className="rounded-lg border border-[#D99A9A]/600/35 bg-[#FBEDED] p-3 text-xs text-[#A33A3A]">
                      {detail.error}
                    </div>
                  )}
                </div>
              </GlassCard>

              {/* Key Findings */}
              {findings.length > 0 && (
                <GlassCard
                  title="What this check showed"
                  badge={<Sparkles className="h-4 w-4 text-[#245C40]" />}
                >
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {findings.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg border border-[#E5EAE5] bg-white p-3.5"
                      >
                        <div className="text-xs font-semibold text-[#245C40]">
                          {f.title}
                        </div>
                        <p className="mt-1 text-xs text-[#202820] leading-relaxed">
                          {f.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </GlassCard>
              )}

              {/* Charts Grid */}
              {chartSeries.rows.length > 0 && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* 1. Accuracy (mean ± std) */}
                  <GlassCard
                    title="Right answers by missing readings"
                    subtitle="Each bar shows the average result; the line shows the usual variation"
                  >
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartSeries.rows}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={CHART_GRID_STROKE}
                          />
                          <XAxis
                            dataKey="missing_pct"
                            tick={CHART_AXIS_TICK}
                            unit="%"
                          />
                          <YAxis
                            domain={[0, 100]}
                            ticks={[0, 25, 50, 75, 100]}
                            allowDataOverflow
                            tick={CHART_AXIS_TICK}
                            unit="%"
                          />
                          <Tooltip
                            contentStyle={CHART_TOOLTIP_STYLE}
                            labelFormatter={(lbl) =>
                              `${lbl}% of readings missing`
                            }
                            formatter={(val: number, name: string) => [
                              `${val}%`,
                              name,
                            ]}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          {summaryAlgorithms.map((alg) => (
                            <Bar
                              key={alg}
                              dataKey={`${alg}_acc`}
                              name={ALGORITHM_SHORT_LABELS[alg]}
                              fill={ALGORITHM_COLORS[alg]}
                              radius={[4, 4, 0, 0]}
                            >
                              <ErrorBar
                                dataKey={`${alg}_acc_std`}
                                width={4}
                                strokeWidth={1.5}
                                stroke="#E5EAE5"
                              />
                            </Bar>
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </GlassCard>

                  {/* 2. Macro F1 */}
                  <GlassCard
                    title="Steady advice across crops"
                    subtitle="How consistent the suggestion is for different crops"
                  >
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartSeries.rows}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={CHART_GRID_STROKE}
                          />
                          <XAxis
                            dataKey="missing_pct"
                            tick={CHART_AXIS_TICK}
                            unit="%"
                          />
                          <YAxis
                            domain={[0, 100]}
                            ticks={[0, 25, 50, 75, 100]}
                            allowDataOverflow
                            tick={CHART_AXIS_TICK}
                            unit="%"
                          />
                          <Tooltip
                            contentStyle={CHART_TOOLTIP_STYLE}
                            labelFormatter={(lbl) =>
                              `${lbl}% of readings missing`
                            }
                            formatter={(val: number) => [`${val}%`, undefined]}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          {summaryAlgorithms.map((alg) => (
                            <Line
                              key={alg}
                              type="monotone"
                              dataKey={`${alg}_f1`}
                              name={ALGORITHM_SHORT_LABELS[alg]}
                              stroke={ALGORITHM_COLORS[alg]}
                              strokeWidth={2}
                              dot={{ r: 3.5 }}
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </GlassCard>

                  {/* 3. Imputation RMSE (Mean ± Std) */}
                  {technicalView && (
                    <GlassCard
                      title="Imputation RMSE (Z-Score Units)"
                      subtitle="Evaluated on masked cells only · A4 Available-Only does not impute (N/A)"
                    >
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartSeries.rows}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke={CHART_GRID_STROKE}
                            />
                            <XAxis
                              dataKey="missing_pct"
                              tick={CHART_AXIS_TICK}
                              unit="%"
                            />
                            <YAxis tick={CHART_AXIS_TICK} />
                            <Tooltip
                              contentStyle={CHART_TOOLTIP_STYLE}
                              labelFormatter={(lbl) =>
                                `${lbl}% of readings missing`
                              }
                            />
                            <Legend wrapperStyle={{ fontSize: "12px" }} />
                            {summaryAlgorithms
                              .filter((a) => a !== "available_only")
                              .map((alg) => (
                                <Bar
                                  key={alg}
                                  dataKey={`${alg}_rmse`}
                                  name={ALGORITHM_SHORT_LABELS[alg]}
                                  fill={ALGORITHM_COLORS[alg]}
                                  radius={[4, 4, 0, 0]}
                                >
                                  <ErrorBar
                                    dataKey={`${alg}_rmse_std`}
                                    width={4}
                                    strokeWidth={1.5}
                                    stroke="#E5EAE5"
                                  />
                                </Bar>
                              ))}
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </GlassCard>
                  )}

                  {/* 4. Fit & Inference Execution Time */}
                  {technicalView && (
                    <GlassCard
                      title="Inference Execution Time (ms)"
                      subtitle="Mean wall-clock inference time per missingness level"
                    >
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={chartSeries.rows}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke={CHART_GRID_STROKE}
                            />
                            <XAxis
                              dataKey="missing_pct"
                              tick={CHART_AXIS_TICK}
                              unit="%"
                            />
                            <YAxis tick={CHART_AXIS_TICK} unit=" ms" />
                            <Tooltip
                              contentStyle={CHART_TOOLTIP_STYLE}
                              labelFormatter={(lbl) =>
                                `${lbl}% of readings missing`
                              }
                              formatter={(val: number) => [`${val} ms`, undefined]}
                            />
                            <Legend wrapperStyle={{ fontSize: "12px" }} />
                            {summaryAlgorithms.map((alg) => (
                              <Line
                                key={alg}
                                type="monotone"
                                dataKey={`${alg}_infer_ms`}
                                name={`${ALGORITHM_SHORT_LABELS[alg]} infer`}
                                stroke={ALGORITHM_COLORS[alg]}
                                strokeWidth={2}
                                dot={{ r: 3.5 }}
                              />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </GlassCard>
                  )}

                  {/* 5. Coverage & Selective Accuracy */}
                  <GlassCard
                    className={technicalView ? "" : "lg:col-span-2"}
                    title="When we give an answer"
                    subtitle="Solid: right when answered · Dashed: how often we answered"
                  >
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartSeries.rows}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={CHART_GRID_STROKE}
                          />
                          <XAxis
                            dataKey="missing_pct"
                            tick={CHART_AXIS_TICK}
                            unit="%"
                          />
                          <YAxis
                            domain={[0, 100]}
                            ticks={[0, 25, 50, 75, 100]}
                            allowDataOverflow
                            tick={CHART_AXIS_TICK}
                            unit="%"
                          />
                          <Tooltip
                            contentStyle={CHART_TOOLTIP_STYLE}
                            labelFormatter={(lbl) =>
                              `${lbl}% of readings missing`
                            }
                            formatter={(val: number) => [`${val}%`, undefined]}
                          />
                          <Legend wrapperStyle={{ fontSize: "11px" }} />
                          {summaryAlgorithms.map((alg) => (
                            <Line
                              key={`${alg}-sel`}
                              type="monotone"
                              dataKey={`${alg}_sel_acc`}
                              name={`${ALGORITHM_SHORT_LABELS[alg]} · right when answered`}
                              stroke={ALGORITHM_COLORS[alg]}
                              strokeWidth={2}
                              dot={{ r: 3 }}
                            />
                          ))}
                          {summaryAlgorithms.map((alg) => (
                            <Line
                              key={`${alg}-cov`}
                              type="monotone"
                              dataKey={`${alg}_cov`}
                              name={`${ALGORITHM_SHORT_LABELS[alg]} · answered`}
                              stroke={ALGORITHM_COLORS[alg]}
                              strokeDasharray="5 4"
                              strokeWidth={1.75}
                              dot={false}
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </GlassCard>

                  {/* 6. Mean Normalized Entropy */}
                  {technicalView && (
                    <GlassCard
                      title="Mean Normalized Entropy"
                      subtitle="Normalized by log(22) ∈ [0, 1]; higher values indicate greater uncertainty"
                    >
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={chartSeries.rows}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke={CHART_GRID_STROKE}
                            />
                            <XAxis
                              dataKey="missing_pct"
                              tick={CHART_AXIS_TICK}
                              unit="%"
                            />
                            <YAxis domain={[0, 1]} tick={CHART_AXIS_TICK} />
                            <Tooltip
                              contentStyle={CHART_TOOLTIP_STYLE}
                              labelFormatter={(lbl) =>
                                `${lbl}% of readings missing`
                              }
                            />
                            <Legend wrapperStyle={{ fontSize: "12px" }} />
                            {summaryAlgorithms.map((alg) => (
                              <Line
                                key={alg}
                                type="monotone"
                                dataKey={`${alg}_entropy`}
                                name={ALGORITHM_SHORT_LABELS[alg]}
                                stroke={ALGORITHM_COLORS[alg]}
                                strokeWidth={2}
                                dot={{ r: 3.5 }}
                              />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </GlassCard>
                  )}
                </div>
              )}

              {/* Summary Mean ± Std Table */}
              {detail.summary.length > 0 && (
                <GlassCard
                  title="Check summary"
                  subtitle="Average results across repeated checks"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                          <th className="py-2.5 pr-3 font-medium">
                            {technicalView ? "Nominal %" : "Missing readings"}
                          </th>
                          {technicalView && (
                            <th className="py-2.5 pr-3 font-medium">Effective %</th>
                          )}
                          <th className="py-2.5 pr-3 font-medium">Approach</th>
                          <th className="py-2.5 pr-3 font-medium">Right answers</th>
                          {technicalView && (
                            <>
                              <th className="py-2.5 pr-3 font-medium">Precision</th>
                              <th className="py-2.5 pr-3 font-medium">Recall</th>
                              <th className="py-2.5 pr-3 font-medium">F1</th>
                              <th className="py-2.5 pr-3 font-medium">Impute RMSE</th>
                            </>
                          )}
                          <th className="py-2.5 pr-3 font-medium">Answered</th>
                          <th className="py-2.5 font-medium">Right when answered</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5EAE5] text-[#202820]">
                        {detail.summary.map((row) => (
                          <tr
                            key={`${row.missing_pct}-${row.algorithm}`}
                            className="hover:bg-[#F5F7F5]"
                          >
                            <td className="py-2.5 pr-3 font-mono">
                              {row.missing_pct}%
                            </td>
                            {technicalView && (
                              <td className="py-2.5 pr-3 font-mono text-[#202820]">
                                {formatPercentValue(row.effective_missing_pct_mean)}
                              </td>
                            )}
                            <td className="py-2.5 pr-3 font-medium">
                              {formatAlgorithm(row.algorithm)}
                            </td>
                            <td className="py-2.5 pr-3 font-mono">
                              {formatPct(row.accuracy_mean)} ±{" "}
                              {formatPct(row.accuracy_std)}
                            </td>
                            {technicalView && (
                              <>
                                <td className="py-2.5 pr-3 font-mono">
                                  {formatPct(row.precision_macro_mean)}
                                </td>
                                <td className="py-2.5 pr-3 font-mono">
                                  {formatPct(row.recall_macro_mean)}
                                </td>
                                <td className="py-2.5 pr-3 font-mono">
                                  {formatPct(row.f1_macro_mean)}
                                </td>
                                <td className="py-2.5 pr-3 font-mono text-[#202820]">
                                  {row.algorithm === "available_only" ||
                                  row.imputation_rmse_mean === null ||
                                  row.imputation_rmse_mean === undefined
                                    ? "N/A"
                                    : formatNumber(row.imputation_rmse_mean, 3)}
                                </td>
                              </>
                            )}
                            <td className="py-2.5 pr-3 font-mono">
                              {formatPct(row.coverage_mean)}
                            </td>
                            <td className="py-2.5 font-mono text-[#245C40]">
                              {formatPct(row.selective_accuracy_mean)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </GlassCard>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
