import {
  AlertTriangle,
  BarChart3,
  Cpu,
  Download,
  FlaskConical,
  Layers,
  PieChart as PieChartIcon,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiClient } from "../api/client";
import type { ReliabilityLevel, ReportFormat } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlassCard } from "../components/GlassCard";
import { LoadingState } from "../components/LoadingState";
import { ReliabilityBadge } from "../components/ReliabilityBadge";
import { useTechnicalView } from "../components/TechnicalViewContext";
import { useToast } from "../components/ToastProvider";
import {
  useAnalyticsHistory,
  useAnalyticsOverview,
  useClusters,
  useComplexity,
  useExperiment,
  useFeatureImportance,
  useMissingDistribution,
} from "../hooks/useApi";
import {
  ALGORITHM_COLORS,
  ALGORITHM_ORDER,
  ALGORITHM_SHORT_LABELS,
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_STYLE,
} from "../lib/constants";
import {
  formatAlgorithm,
  formatDateTime,
  formatFeature,
  formatMs,
  formatNumber,
  formatPct,
} from "../lib/format";

const RELIABILITY_COLORS: Record<ReliabilityLevel, string> = {
  high: "#245C40",
  medium: "#C08A2E",
  low: "#7A8F80",
  insufficient: "#A33A3A",
};

export default function Analytics() {
  const { pushToast } = useToast();
  const { technicalView } = useTechnicalView();
  const overviewQuery = useAnalyticsOverview();
  const historyQuery = useAnalyticsHistory(50);
  const featureImportanceQuery = useFeatureImportance();
  const clustersQuery = useClusters();
  const missingDistQuery = useMissingDistribution();
  const complexityQuery = useComplexity();

  const latestExpId = overviewQuery.data?.latest_experiment_id ?? null;
  const latestExpQuery = useExperiment(latestExpId);

  const [historyTab, setHistoryTab] = useState<"predictions" | "images">(
    "predictions"
  );

  const handleDownload = async (format: ReportFormat) => {
    if (!latestExpId) return;
    try {
      await apiClient.downloadExperimentReport(latestExpId, format);
      pushToast({
        title: "Report exported",
        message: `Downloaded ${latestExpId}.${format}`,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Report export failed",
        message: err instanceof Error ? err.message : "Download failed",
        variant: "error",
        onRetry: () => void handleDownload(format),
      });
    }
  };

  // Latest experiment chart data
  const expChartData = useMemo(() => {
    const summary = latestExpQuery.data?.summary ?? [];
    const byLevel = new Map<number, Record<string, number>>();
    for (const row of summary) {
      const entry = byLevel.get(row.missing_pct) ?? {
        missing_pct: row.missing_pct,
      };
      entry[`${row.algorithm}_acc`] = Number(
        (row.accuracy_mean * 100).toFixed(2)
      );
      if (
        row.imputation_rmse_mean !== null &&
        row.imputation_rmse_mean !== undefined
      ) {
        entry[`${row.algorithm}_rmse`] = Number(
          row.imputation_rmse_mean.toFixed(3)
        );
      }
      entry[`${row.algorithm}_infer_ms`] = Number(row.infer_ms_mean.toFixed(2));
      entry[`${row.algorithm}_fit_ms`] = Number(row.fit_ms_mean.toFixed(2));
      byLevel.set(row.missing_pct, entry);
    }
    return Array.from(byLevel.values()).sort(
      (a, b) => a.missing_pct - b.missing_pct
    );
  }, [latestExpQuery.data?.summary]);

  const activeAlgorithms = useMemo(() => {
    const summary = latestExpQuery.data?.summary;
    if (!summary) return ALGORITHM_ORDER;
    const present = new Set(summary.map((r) => r.algorithm));
    return ALGORITHM_ORDER.filter((a) => present.has(a));
  }, [latestExpQuery.data?.summary]);

  // Reliability distribution computed strictly from history predictions
  const reliabilityData = useMemo(() => {
    const preds = historyQuery.data?.predictions ?? [];
    const counts: Record<ReliabilityLevel, number> = {
      high: 0,
      medium: 0,
      low: 0,
      insufficient: 0,
    };
    for (const p of preds) {
      counts[p.reliability_level] = (counts[p.reliability_level] ?? 0) + 1;
    }
    return (Object.keys(counts) as ReliabilityLevel[])
      .filter((lvl) => counts[lvl] > 0)
      .map((lvl) => ({
        level: lvl,
        name: lvl === "insufficient" ? "Not sure" : lvl.charAt(0).toUpperCase() + lvl.slice(1),
        value: counts[lvl],
      }));
  }, [historyQuery.data?.predictions]);

  const overview = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#202820]">
            Field insights
          </h1>
          <p className="mt-1 text-sm text-[#737B73]">
            Clear numbers from completed field checks — which readings matter,
            how often we answer, and where we are less sure.
          </p>
        </div>

        {latestExpId && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#737B73]">Latest field check</span>
            {(["csv", "json", "html"] as ReportFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => void handleDownload(fmt)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-1.5 text-xs font-medium uppercase text-[#202820] hover:bg-[#F5F7F5] transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-[#245C40]" />
                {fmt}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Overview Metric Cards */}
      {overviewQuery.isLoading ? (
        <LoadingState label="Loading your field summary…" compact />
      ) : overviewQuery.isError ? (
        <ErrorBanner
          error={overviewQuery.error}
          title="Could not load your field summary"
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs uppercase tracking-wider text-[#737B73]">
              Checks completed
            </div>
            <div className="mt-2 text-2xl font-bold text-[#202820]">
              {overview?.completed_experiments ?? 0}{" "}
              <span className="text-xs font-normal text-[#737B73]">
                / {overview?.total_experiments ?? 0} total
              </span>
            </div>
          </GlassCard>
          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs uppercase tracking-wider text-[#737B73]">
              Best when 40% of readings are missing
            </div>
            <div className="mt-2 text-lg font-bold text-[#245C40]">
              {overview?.best_strategy_at_40pct
                ? formatAlgorithm(overview.best_strategy_at_40pct)
                : "No runs yet"}
            </div>
          </GlassCard>
          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs uppercase tracking-wider text-[#737B73]">
              Advice and leaf checks done
            </div>
            <div className="mt-2 text-2xl font-bold text-[#202820]">
              {overview?.total_predictions ?? 0}{" "}
              <span className="text-xs font-normal text-[#245C40]">
                / {overview?.total_image_analyses ?? 0} leaf checks
              </span>
            </div>
          </GlassCard>
          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs uppercase tracking-wider text-[#737B73]">
              Times we were not sure
            </div>
            <div className="mt-2 text-2xl font-bold text-[#202820]">
              {overview?.abstain_rate !== null &&
              overview?.abstain_rate !== undefined
                ? formatPct(overview.abstain_rate)
                : "—"}{" "}
              <span className="text-xs font-normal text-[#737B73]">
                of answers held back
              </span>
            </div>
          </GlassCard>
        </div>
      )}

      {/* Latest Experiment Comparison Charts */}
      {!latestExpId ? (
        <EmptyState
          icon={FlaskConical}
          title="No completed checks yet"
          description="Run a field check first to see how often the advice was right."
          action={
            <Link
              to="/experiments"
              className="inline-flex items-center gap-2 rounded-lg bg-[#245C40] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E4A34]"
            >
              See check results
            </Link>
          }
        />
      ) : latestExpQuery.isLoading ? (
        <LoadingState label="Loading your latest check…" compact />
      ) : latestExpQuery.isError ? (
        <ErrorBanner
          error={latestExpQuery.error}
          title="Could not load check results"
          onRetry={() => void latestExpQuery.refetch()}
        />
      ) : expChartData.length > 0 ? (
        <div className={`grid grid-cols-1 gap-6 ${technicalView ? "lg:grid-cols-3" : ""}`}>
          <GlassCard
            title="Right answers by missing readings"
            subtitle="From the latest completed field check"
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={expChartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={CHART_GRID_STROKE}
                  />
                  <XAxis
                    dataKey="missing_pct"
                    tick={CHART_AXIS_TICK}
                    unit="%"
                  />
                  <YAxis domain={[0, 100]} tick={CHART_AXIS_TICK} unit="%" />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(val: number) => [`${val}%`, undefined]}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {activeAlgorithms.map((alg) => (
                    <Line
                      key={alg}
                      type="monotone"
                      dataKey={`${alg}_acc`}
                      name={ALGORITHM_SHORT_LABELS[alg]}
                      stroke={ALGORITHM_COLORS[alg]}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>

          {technicalView && (
            <GlassCard
              title="Imputation RMSE"
              subtitle="Z-score units on masked cells (A1–A3)"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={expChartData}>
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
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    {activeAlgorithms
                      .filter((a) => a !== "available_only")
                      .map((alg) => (
                        <Line
                          key={alg}
                          type="monotone"
                          dataKey={`${alg}_rmse`}
                          name={ALGORITHM_SHORT_LABELS[alg]}
                          stroke={ALGORITHM_COLORS[alg]}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {technicalView && (
            <GlassCard
              title="Execution Time (Infer ms)"
              subtitle="Mean inference latency per missingness level"
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={expChartData}>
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
                      formatter={(val: number) => [`${val} ms`, undefined]}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    {activeAlgorithms.map((alg) => (
                      <Bar
                        key={alg}
                        dataKey={`${alg}_infer_ms`}
                        name={ALGORITHM_SHORT_LABELS[alg]}
                        fill={ALGORITHM_COLORS[alg]}
                        radius={[4, 4, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}
        </div>
      ) : null}

      {/* Feature Importance & Clustering */}
      <div className={`grid grid-cols-1 gap-6 ${technicalView ? "xl:grid-cols-12" : ""}`}>
        {/* Feature Importance */}
        <GlassCard
          className={technicalView ? "xl:col-span-7" : ""}
          title="Which readings matter most"
          subtitle="A higher bar means the reading helps more when choosing a crop"
          badge={<BarChart3 className="h-4 w-4 text-[#245C40]" />}
        >
          {featureImportanceQuery.isLoading ? (
            <LoadingState label="Loading which readings matter…" compact />
          ) : featureImportanceQuery.isError ? (
            <ErrorBanner
              error={featureImportanceQuery.error}
              title="Could not load reading importance"
              onRetry={() => void featureImportanceQuery.refetch()}
            />
          ) : !featureImportanceQuery.data?.computed ||
            featureImportanceQuery.data.features.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="Reading importance not ready yet"
              description="Run a field check to see which readings help most."
            />
          ) : (
            <div className="space-y-4">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={featureImportanceQuery.data.features}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_GRID_STROKE}
                    />
                    <XAxis
                      dataKey="name"
                      tick={CHART_AXIS_TICK}
                      tickFormatter={(value: string) => formatFeature(value)}
                    />
                    <YAxis tick={CHART_AXIS_TICK} />
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      labelFormatter={(label) => formatFeature(String(label))}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar
                      dataKey="rf_importance"
                      name="Importance"
                      fill="#245C40"
                      radius={[4, 4, 0, 0]}
                    />
                    {technicalView && (
                      <Bar
                        dataKey="permutation_importance_mean"
                        name="When changed"
                        fill="#7A8F80"
                        radius={[4, 4, 0, 0]}
                      />
                    )}
                    {technicalView && (
                      <Bar
                        dataKey="mutual_information"
                        name="Unique signal"
                        fill="#A8B5A0"
                        radius={[4, 4, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {technicalView && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                        <th className="py-2 pr-3 font-medium">Reading</th>
                        <th className="py-2 pr-3 font-medium">Importance</th>
                        <th className="py-2 pr-3 font-medium">When changed</th>
                        <th className="py-2 font-medium">Unique signal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAE5] text-[#202820] font-mono">
                      {featureImportanceQuery.data.features.map((f) => (
                        <tr key={f.name}>
                          <td className="py-2 pr-3 font-semibold text-[#202820]">
                            {formatFeature(f.name)}
                          </td>
                          <td className="py-2 pr-3">
                            {formatNumber(f.rf_importance, 4)}
                          </td>
                          <td className="py-2 pr-3">
                            {formatNumber(f.permutation_importance_mean, 4)} ±{" "}
                            {formatNumber(f.permutation_importance_std, 4)}
                          </td>
                          <td className="py-2">
                            {formatNumber(f.mutual_information, 4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </GlassCard>

        {/* Clustering Panel */}
        {technicalView && (
          <GlassCard
            className="xl:col-span-5"
            title="KMeans Clustering Validity"
            subtitle="Evaluates k ∈ [2, 10] by silhouette score against threshold"
            badge={<Layers className="h-4 w-4 text-[#245C40]" />}
          >
          {clustersQuery.isLoading ? (
            <LoadingState label="Loading clustering diagnostics…" compact />
          ) : clustersQuery.isError ? (
            <ErrorBanner
              error={clustersQuery.error}
              title="Failed to load clustering diagnostics"
              onRetry={() => void clustersQuery.refetch()}
            />
          ) : !clustersQuery.data?.computed ? (
            <EmptyState
              icon={Layers}
              title="Clustering not computed yet"
              description="Fit tabular artifacts to compute the KMeans silhouette sweep."
            />
          ) : (
            <div className="space-y-4">
              {/* Prominent "not supported by data" notice when meaningful === false */}
              {!clustersQuery.data.meaningful ? (
                <div
                  role="status"
                  className="rounded-lg border border-[#D9B45A]/500/40 bg-[#FAF3E3] p-3.5 text-xs text-[#9A6B18]"
                >
                  <div className="flex items-center gap-2 font-semibold text-[#9A6B18]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Clustering Verdict:{" "}
                      {clustersQuery.data.message || "not supported by data"}
                    </span>
                  </div>
                  <p className="mt-1 text-[#9A6B18]">
                    Best silhouette{" "}
                    <strong className="font-mono">
                      {formatNumber(clustersQuery.data.best_silhouette, 3)}
                    </strong>{" "}
                    (at k={clustersQuery.data.best_k ?? "—"}) is below the
                    configured validity threshold{" "}
                    <strong className="font-mono">
                      {clustersQuery.data.silhouette_threshold}
                    </strong>
                    , so misleading cluster labels are withheld.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-[#245C40]/300/35 bg-[#DCEFE2] p-3 text-xs text-[#245C40]">
                  Best k = <strong>{clustersQuery.data.best_k}</strong> with
                  silhouette{" "}
                  <strong className="font-mono">
                    {formatNumber(clustersQuery.data.best_silhouette, 3)}
                  </strong>{" "}
                  (threshold {clustersQuery.data.silhouette_threshold}).
                </div>
              )}

              {/* Silhouette Sweep Chart */}
              {clustersQuery.data.candidates.length > 0 && (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={clustersQuery.data.candidates}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={CHART_GRID_STROKE}
                      />
                      <XAxis dataKey="k" tick={CHART_AXIS_TICK} />
                      <YAxis domain={[0, 1]} tick={CHART_AXIS_TICK} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <ReferenceLine
                        y={clustersQuery.data.silhouette_threshold}
                        stroke="#C08A2E"
                        strokeDasharray="4 4"
                        label={{
                          value: `Threshold ${clustersQuery.data.silhouette_threshold}`,
                          fill: "#C08A2E",
                          fontSize: 10,
                          position: "insideTopRight",
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="silhouette"
                        name="Silhouette"
                        stroke="#7A8F80"
                        strokeWidth={2.25}
                        dot={{ r: 3.5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Cluster Summaries only when meaningful === true */}
              {clustersQuery.data.meaningful &&
                clustersQuery.data.clusters.length > 0 && (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {clustersQuery.data.clusters.map((cluster) => (
                      <div
                        key={cluster.cluster_id}
                        className="rounded-lg border border-[#E5EAE5] bg-white p-3 text-xs"
                      >
                        <div className="flex items-center justify-between font-semibold text-[#202820]">
                          <span>Cluster #{cluster.cluster_id}</span>
                          <span className="font-mono text-[#245C40]">
                            n = {cluster.size}
                          </span>
                        </div>
                        <div className="mt-1 text-[#202820]">
                          Top crops: {cluster.top_crops.join(", ")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
            </div>
          )}
          </GlassCard>
        )}
      </div>

      {/* Complexity Scaling & Missingness Distribution + Reliability */}
      <div className={`grid grid-cols-1 gap-6 ${technicalView ? "xl:grid-cols-12" : ""}`}>
        {/* Complexity Table & Measured Scaling */}
        {technicalView && (
          <GlassCard
            className="xl:col-span-7"
            title="Algorithm Complexity & Measured Scaling"
            subtitle="Theoretical bounds paired with measured wall-clock fit/inference timings"
            badge={<Cpu className="h-4 w-4 text-[#737B73]" />}
          >
          {complexityQuery.isLoading ? (
            <LoadingState label="Loading complexity benchmarks…" compact />
          ) : complexityQuery.isError ? (
            <ErrorBanner
              error={complexityQuery.error}
              title="Failed to load complexity diagnostics"
              onRetry={() => void complexityQuery.refetch()}
            />
          ) : !complexityQuery.data ||
            complexityQuery.data.points.length === 0 ? (
            <EmptyState
              icon={Cpu}
              title="No measured scaling points yet"
              description="Run an experiment or fit models to capture empirical fit_ms and infer_ms timings alongside theoretical bounds."
            />
          ) : (
            <div className="space-y-4">
              {complexityQuery.data.notes && (
                <p className="rounded-lg border border-[#E5EAE5] bg-white p-3 text-xs text-[#202820]">
                  {complexityQuery.data.notes}
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                      <th className="py-2 pr-3 font-medium">Algorithm</th>
                      <th className="py-2 pr-3 font-medium">n / m / d</th>
                      <th className="py-2 pr-3 font-medium">Fit (measured)</th>
                      <th className="py-2 pr-3 font-medium">
                        Infer (measured)
                      </th>
                      <th className="py-2 pr-3 font-medium">Theory Fit</th>
                      <th className="py-2 font-medium">Theory Infer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAE5] text-[#202820]">
                    {complexityQuery.data.points.map((pt, idx) => (
                      <tr key={`${pt.algorithm}-${pt.n_train}-${idx}`}>
                        <td className="py-2 pr-3 font-medium">
                          {formatAlgorithm(pt.algorithm)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[#202820]">
                          {pt.n_train} / {pt.m_query} / {pt.d_features}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          {formatMs(pt.fit_ms)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[#245C40]">
                          {formatMs(pt.infer_ms)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#245C40]">
                          {pt.theoretical_fit}
                        </td>
                        <td className="py-2 font-mono text-[11px] text-[#737B73]">
                          {pt.theoretical_infer}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          </GlassCard>
        )}

        {/* Reliability Distribution & Missingness Distribution */}
        <div
          className={
            technicalView
              ? "space-y-6 xl:col-span-5"
              : "grid grid-cols-1 gap-6 lg:grid-cols-2"
          }
        >
          <GlassCard
            title="How sure our answers are"
            subtitle="From past crop advice checks"
            badge={<PieChartIcon className="h-4 w-4 text-[#245C40]" />}
          >
            {reliabilityData.length === 0 ? (
              <p className="text-xs text-[#737B73]">
                No crop advice checked yet, so there is nothing to summarize.
              </p>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={reliabilityData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {reliabilityData.map((entry) => (
                        <Cell
                          key={entry.level}
                          fill={RELIABILITY_COLORS[entry.level]}
                        />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </GlassCard>

          <GlassCard
            title="Which readings were missing"
            subtitle={`Across ${
              missingDistQuery.data?.total_predictions ?? 0
            } crop advice checks`}
          >
            {missingDistQuery.isLoading ? (
              <LoadingState label="Loading missing readings…" compact />
            ) : missingDistQuery.isError ? (
              <ErrorBanner
                error={missingDistQuery.error}
                title="Could not load missing readings"
                onRetry={() => void missingDistQuery.refetch()}
              />
            ) : !missingDistQuery.data ||
              missingDistQuery.data.per_feature.length === 0 ? (
              <p className="text-xs text-[#737B73]">
                Run a crop advice check to see which readings were missing or
                filled in for you.
              </p>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={missingDistQuery.data.per_feature}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_GRID_STROKE}
                    />
                    <XAxis
                      dataKey="name"
                      tick={CHART_AXIS_TICK}
                      tickFormatter={(value: string) => formatFeature(value)}
                    />
                    <YAxis allowDecimals={false} tick={CHART_AXIS_TICK} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="provided_count"
                      name="Provided"
                      stackId="a"
                      fill="#245C40"
                    />
                    <Bar
                      dataKey="missing_count"
                      name="Missing"
                      stackId="a"
                      fill="#737B73"
                    />
                    <Bar
                      dataKey="unreliable_count"
                      name="Unreliable"
                      stackId="a"
                      fill="#C08A2E"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </GlassCard>
        </div>
      </div>

      {/* Prediction & Image History Table */}
      <GlassCard
        title="Recent checks"
        subtitle="Your latest crop advice and leaf photo checks"
        badge={<ShieldCheck className="h-4 w-4 text-[#245C40]" />}
        actions={
          <div className="inline-flex rounded-lg border border-[#E5EAE5] bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setHistoryTab("predictions")}
              className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                historyTab === "predictions"
                  ? "bg-[#DCEFE2] text-[#245C40]"
                  : "text-[#737B73] hover:text-[#202820]"
              }`}
            >
              Crop advice ({historyQuery.data?.predictions.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab("images")}
              className={`rounded-lg px-3 py-1 font-medium transition-colors ${
                historyTab === "images"
                  ? "bg-[#F5F7F5]0/20 text-[#245C40]"
                  : "text-[#737B73] hover:text-[#202820]"
              }`}
            >
              Leaf checks ({historyQuery.data?.image_analyses.length ?? 0})
            </button>
          </div>
        }
      >
        {historyQuery.isLoading ? (
          <LoadingState label="Loading recent checks…" compact />
        ) : historyQuery.isError ? (
          <ErrorBanner
            error={historyQuery.error}
            title="Could not load recent checks"
            onRetry={() => void historyQuery.refetch()}
          />
        ) : historyTab === "predictions" ? (
          !historyQuery.data?.predictions.length ? (
            <p className="text-xs text-[#737B73]">
              No crop advice checked yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium">Result</th>
                    <th className="py-2 pr-3 font-medium">Approach</th>
                    <th className="py-2 pr-3 font-medium">Answered</th>
                    <th className="py-2 font-medium">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAE5] text-[#202820]">
                  {historyQuery.data.predictions.map((p) => (
                    <tr key={p.prediction_id} className="hover:bg-[#F5F7F5]">
                      <td className="py-2.5 pr-3 text-[#737B73]">
                        {formatDateTime(p.created_at)}
                      </td>

                      <td className="py-2.5 pr-3 font-semibold">
                        {p.abstained ? (
                          <span className="text-[#A33A3A]">
                            Not sure enough to answer
                          </span>
                        ) : (
                          <span className="capitalize text-[#245C40]">
                            {p.crop}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {formatAlgorithm(p.strategy)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {formatPct(p.observed_ratio, 0)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <ReliabilityBadge level={p.reliability_level} size="sm" />
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !historyQuery.data?.image_analyses.length ? (
          <p className="text-xs text-[#737B73]">
            No leaf photo checks yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                  <th className="py-2 pr-3 font-medium">Time</th>
                  <th className="py-2 pr-3 font-medium">Photo</th>
                  <th className="py-2 pr-3 font-medium">Matched name</th>
                  <th className="py-2 pr-3 font-medium">Confidence</th>
                  <th className="py-2 pr-3 font-medium">Could check</th>
                  <th className="py-2 font-medium">Not sure flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE5] text-[#202820]">
                {historyQuery.data.image_analyses.map((img) => (
                  <tr key={img.analysis_id} className="hover:bg-[#F5F7F5]">
                    <td className="py-2.5 pr-3 text-[#737B73]">
                      {formatDateTime(img.created_at)}
                    </td>

                    <td className="py-2.5 pr-3">{img.filename}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">
                      {img.label ?? "—"}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {formatPct(img.confidence)}
                    </td>
                    <td className="py-2.5 pr-3">
                      {img.supported ? (
                        <span className="text-[#245C40]">Yes</span>
                      ) : (
                        <span className="text-[#A33A3A]">No</span>
                      )}
                    </td>
                    <td className="py-2.5">
                      {img.ood_flag ? (
                        <span className="text-[#9A6B18]">Flagged</span>
                      ) : (
                        <span className="text-[#737B73]">Clear</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
