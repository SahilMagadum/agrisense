import {
  Activity,
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  FlaskConical,
  Leaf,
  Loader2,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sprout,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AlgorithmName, MissingMechanism } from "../api/types";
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
  useCreateExperimentMutation,
  useExperiment,
  useSchema,
} from "../hooks/useApi";
import {
  ALGORITHM_COLORS,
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
  formatPct,
} from "../lib/format";

export default function Home() {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const { technicalView } = useTechnicalView();

  const schemaQuery = useSchema();
  const overviewQuery = useAnalyticsOverview();
  const historyQuery = useAnalyticsHistory(5);
  const createExperiment = useCreateExperimentMutation();

  const [activeLaunchedId, setActiveLaunchedId] = useState<string | null>(null);
  const [simMechanism, setSimMechanism] = useState<MissingMechanism>("mcar");
  const [simRepeats, setSimRepeats] = useState<number>(3);

  const latestExperimentId =
    activeLaunchedId ?? overviewQuery.data?.latest_experiment_id ?? null;
  const latestExpQuery = useExperiment(latestExperimentId);

  const launchExperiment = () => {
    const missingLevels = schemaQuery.data?.missing_levels ?? [
      0, 10, 20, 40, 60, 80,
    ];
    const algorithms: AlgorithmName[] = schemaQuery.data?.algorithms ?? [
      "mean",
      "median",
      "knn",
      "available_only",
    ];

    createExperiment.mutate(
      {
        missing_levels: missingLevels,
        algorithms,
        n_repeats: simRepeats,
        seed: 42,
        mechanism: simMechanism,
      },
      {
        onSuccess: (res) => {
          setActiveLaunchedId(res.experiment_id);
          pushToast({
            title: "Check started",
            message: `Checking ${formatMechanism(simMechanism).toLowerCase()} with ${simRepeats} passes.`,
            variant: "success",
          });
        },
        onError: (err) => {
          pushToast({
            title: "Could not start the check",
            message: err instanceof Error ? err.message : "Unknown error",
            variant: "error",
            onRetry: launchExperiment,
          });
        },
      }
    );
  };

  const chartData = useMemo(() => {
    const summary = latestExpQuery.data?.summary;
    if (!summary || summary.length === 0) return [];
    const byLevel = new Map<number, Record<string, number | string>>();
    for (const row of summary) {
      const existing = byLevel.get(row.missing_pct) ?? {
        missing_pct: row.missing_pct,
      };
      existing[row.algorithm] = Number((row.accuracy_mean * 100).toFixed(2));
      byLevel.set(row.missing_pct, existing);
    }
    return Array.from(byLevel.values()).sort(
      (a, b) => Number(a.missing_pct) - Number(b.missing_pct)
    );
  }, [latestExpQuery.data?.summary]);

  const activeAlgorithms = useMemo(() => {
    const summary = latestExpQuery.data?.summary;
    if (!summary) return ALGORITHM_ORDER;
    const present = new Set(summary.map((s) => s.algorithm));
    return ALGORITHM_ORDER.filter((alg) => present.has(alg));
  }, [latestExpQuery.data?.summary]);

  const findings = useMemo(
    () => computeKeyFindings(latestExpQuery.data),
    [latestExpQuery.data]
  );

  const overview = overviewQuery.data;
  const isExperimentRunning =
    latestExpQuery.data?.status === "queued" ||
    latestExpQuery.data?.status === "running";

  return (
    <div className="space-y-6">
      <section className="panel panel-pad">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <span className="chip">
              <Sprout className="h-3.5 w-3.5 text-[#245C40]" />
              For real fields with missing readings
            </span>
            <h1 className="text-xl font-semibold text-[#202820] sm:text-2xl">
              Crop advice you can count on
            </h1>
            <p className="subtle max-w-2xl">
              Enter your soil and weather readings to get a crop suggestion. If
              a reading is missing or late, AgriSense works with what you have
              and tells you how sure it is. You can also check a leaf photo
              separately. Every number shown comes from a real check.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/prediction"
                className="btn-primary"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Get crop advice
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/experiments"
                className="btn-secondary"
              >
                <FlaskConical className="h-4 w-4 text-[#245C40]" />
                Check results
              </Link>
            </div>
          </div>

          {/* Vector illustration badge grid */}
          <div className="grid grid-cols-2 gap-3 sm:w-80 shrink-0">
            <div className="stat-card">
              <Leaf className="h-5 w-5 text-[#245C40]" />
              <div className="mt-2 text-xs font-semibold text-[#202820]">
                Soil &amp; weather readings
              </div>
              <div className="mt-0.5 text-[11px] text-[#737B73]">
                Works even with missing readings
              </div>
            </div>
            <div className="stat-card">
              <ShieldCheck className="h-5 w-5 text-[#245C40]" />
              <div className="mt-2 text-xs font-semibold text-[#202820]">
                Honest answers
              </div>
              <div className="mt-0.5 text-[11px] text-[#737B73]">
                We say when we are not sure
              </div>
            </div>
            <div className="stat-card">
              <Camera className="h-5 w-5 text-[#9A6B18]" />
              <div className="mt-2 text-xs font-semibold text-[#202820]">
                Leaf check
              </div>
              <div className="mt-0.5 text-[11px] text-[#737B73]">
                Common crop diseases
              </div>
            </div>
            <div className="stat-card">
              <Activity className="h-5 w-5 text-[#737B73]" />
              <div className="mt-2 text-xs font-semibold text-[#202820]">
                Missing readings
              </div>
              <div className="mt-0.5 text-[11px] text-[#737B73]">
                Handles gaps in your data
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="callout">
        <span className="font-medium text-[#202820]">How to read this page:</span>{" "}
        The cards show what has been checked so far. The chart shows how often each
        approach gave the right crop when readings were missing. A lower
        “answered” figure simply means the tool held back instead of guessing.
      </div>

      {/* Overview Metric Cards */}
      {overviewQuery.isLoading ? (
        <LoadingState label="Loading system overview…" compact />
      ) : overviewQuery.isError ? (
        <ErrorBanner
          error={overviewQuery.error}
          title="Failed to load overview metrics"
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#737B73]">
              Completed checks
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#202820]">
                {overview?.completed_experiments ?? 0}
              </span>
              <span className="text-xs text-[#737B73]">
                of {overview?.total_experiments ?? 0} total
              </span>
            </div>
          </GlassCard>

          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#737B73]">
              Best advice when 40% of readings are missing
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-lg font-bold text-[#245C40]">
                {overview?.best_strategy_at_40pct
                  ? formatAlgorithm(overview.best_strategy_at_40pct)
                  : "No runs yet"}
              </span>
            </div>
          </GlassCard>

          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#737B73]">
              Checks done so far
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#202820]">
                {overview?.total_predictions ?? 0}
              </span>
              <span className="text-xs text-[#245C40]">
                {overview?.total_image_analyses ?? 0} image checks
              </span>
            </div>
          </GlassCard>

          <GlassCard className="p-4 sm:p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#737B73]">
              Times we said “not sure”
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#202820]">
                {overview?.abstain_rate !== null &&
                overview?.abstain_rate !== undefined
                  ? formatPct(overview.abstain_rate)
                  : "—"}
              </span>
              <span className="text-xs text-[#737B73]">held back</span>
            </div>
          </GlassCard>
        </div>
      )}

      {/* Quick Action Shortcuts & Real Simulation Launcher */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Link
          to="/prediction#image"
          className="group glass-card p-5 transition-all hover:border-[#245C40]/300/40 hover:bg-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#DCEFE2] text-[#245C40]">
              <Camera className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-[#737B73] group-hover:text-[#245C40] transition-colors" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#202820]">
            Check a leaf photo
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#737B73]">
            Upload a clear leaf photo to see possible diseases on crops this
            tool knows. It does not replace a lab test.
          </p>
        </Link>

        <Link
          to="/prediction#tabular"
          className="group glass-card p-5 transition-all hover:border-[#245C40]/200/40 hover:bg-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F5F7F5]0/15 text-[#245C40]">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-[#737B73] group-hover:text-[#245C40] transition-colors" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#202820]">
            Enter your field readings
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#737B73]">
            Add your soil and weather readings. You can leave a reading blank
            if you do not have it, or mark it as old or unreliable.
          </p>
        </Link>

        <GlassCard
          title="Try a field check"
          subtitle="See how advice holds up when readings go missing"
          badge={
            <span className="rounded-full border border-[#245C40]/20 bg-[#DCEFE2] px-2 py-0.5 text-[11px] font-medium text-[#245C40]">
              New check
            </span>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5">
              <label className="block text-xs text-[#202820]">
                <span className="mb-1 block text-[#737B73]">When readings are missing</span>
                <select
                  value={simMechanism}
                  onChange={(e) =>
                    setSimMechanism(e.target.value as MissingMechanism)
                  }
                  aria-label="Type of missing readings"
                  className="w-full rounded-lg border border-[#E5EAE5] bg-white px-2.5 py-2 text-xs text-[#202820]"
                >
                  <option value="mcar">Some readings missing</option>
                  <option value="whole_feature_dropout">
                    A sensor stopped working
                  </option>
                </select>
              </label>
              <label className="block text-xs text-[#202820]">
                <span className="mb-1 block text-[#737B73]">Repeats</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={simRepeats}
                  onChange={(e) =>
                    setSimRepeats(
                      Math.min(10, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  aria-label="Simulation repeat count"
                  className="w-full rounded-lg border border-[#E5EAE5] bg-white px-2.5 py-2 text-xs text-[#202820]"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={launchExperiment}
                disabled={createExperiment.isPending || isExperimentRunning}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#245C40] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E4A34] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {createExperiment.isPending || isExperimentRunning ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {isExperimentRunning
                      ? `Running (${Math.round(
                          latestExpQuery.data?.progress.pct ?? 0
                        )}%)`
                      : "Running…"}
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Run check
                  </>
                )}
              </button>
              {latestExperimentId && (
                <button
                  type="button"
                  onClick={() => navigate("/experiments")}
                  className="rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-2 text-xs font-medium text-[#202820] hover:bg-[#F5F7F5] transition-colors"
                >
                  Inspect
                </button>
              )}
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Latest Experiment Results OR Honest Empty State */}
      {!overviewQuery.isLoading &&
      !overviewQuery.isError &&
      overview?.has_runs === false &&
      !activeLaunchedId ? (
        <EmptyState
          icon={FlaskConical}
          title="No field checks recorded yet"
          description="Numbers appear here only after a real check runs. Start one above to see how often the advice was right."
          action={
            <button
              type="button"
              onClick={launchExperiment}
              disabled={createExperiment.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[#245C40] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E4A34] disabled:opacity-50 transition-colors"
            >
              <Play className="h-4 w-4" />
              Run first check
            </button>
          }
        />
      ) : latestExpQuery.isLoading ? (
        <LoadingState label="Loading latest check…" />
      ) : latestExpQuery.isError ? (
        <ErrorBanner
          error={latestExpQuery.error}
          title="Unable to load the latest check"
          onRetry={() => void latestExpQuery.refetch()}
        />
      ) : latestExpQuery.data ? (
        <div className="space-y-6">
          {/* Progress banner if running */}
          {isExperimentRunning && (
            <GlassCard className="border-[#245C40]/200/30 bg-[#F5F7F5]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="h-4 w-4 animate-spin text-[#245C40]" />
                  <span className="text-sm font-semibold text-[#202820]">
                    {technicalView
                      ? `Field check ${latestExpQuery.data.experiment_id} is ${latestExpQuery.data.status}`
                      : latestExpQuery.data.status === "queued"
                        ? "Field check is waiting to start…"
                        : "Field check is running…"}
                  </span>
                </div>
                <span className="font-mono text-xs text-[#245C40]">
                  {latestExpQuery.data.progress.completed_runs} /{" "}
                  {latestExpQuery.data.progress.total_runs} runs (
                  {latestExpQuery.data.progress.pct.toFixed(0)}%)
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#F5F7F5]">
                <div
                  className="h-full rounded-full bg-[#245C40] transition-all duration-300"
                  style={{ width: `${latestExpQuery.data.progress.pct}%` }}
                />
              </div>
            </GlassCard>
          )}

          {chartData.length > 0 && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              <GlassCard
                className="xl:col-span-2"
                title="Right answers when readings are missing"
                subtitle={`Latest check · ${formatMechanism(
                  latestExpQuery.data.config.mechanism
                )}`}
                actions={
                  <Link
                    to="/experiments"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#245C40] hover:text-[#245C40]"
                  >
                    See all checks <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              >
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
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
                        domain={["auto", 100]}
                        tick={CHART_AXIS_TICK}
                        unit="%"
                      />
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        formatter={(value: number) => [`${value}%`, undefined]}
                        labelFormatter={(label) => `${label}% of readings missing`}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      {activeAlgorithms.map((alg) => (
                        <Line
                          key={alg}
                          type="monotone"
                          dataKey={alg}
                          name={ALGORITHM_SHORT_LABELS[alg]}
                          stroke={ALGORITHM_COLORS[alg]}
                          strokeWidth={2.25}
                          dot={{ r: 3.5 }}
                          activeDot={{ r: 5 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </GlassCard>

              <GlassCard
                title="Key takeaways"
                subtitle="Summary from the latest completed check"
                badge={<Sparkles className="h-4 w-4 text-[#245C40]" />}
              >
                {findings.length === 0 ? (
                  <p className="text-xs text-[#737B73]">
                    Waiting for check results…
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {findings.map((finding) => (
                      <li
                        key={finding.id}
                        className="rounded-lg border border-[#E5EAE5] bg-white p-3"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#245C40]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{finding.title}</span>
                        </div>
                        <p className="mt-1 text-xs text-[#202820] leading-relaxed">
                          {finding.detail}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </GlassCard>
            </div>
          )}

          {/* Algorithm Comparison Table (Technical view) */}
          {technicalView && latestExpQuery.data.summary.length > 0 && (
            <GlassCard
              title="Latest check, in numbers"
              subtitle="Average results across repeated checks"
              actions={
                <Link
                  to="/analytics"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-1.5 text-xs font-medium text-[#202820] hover:bg-[#F5F7F5]"
                >
                  <BarChart3 className="h-3.5 w-3.5 text-[#245C40]" />
                  Field insights
                </Link>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                      <th className="py-2.5 pr-3 font-medium">Missing readings</th>
                      <th className="py-2.5 pr-3 font-medium">Approach</th>
                      <th className="py-2.5 pr-3 font-medium">Right answers</th>
                      <th className="py-2.5 pr-3 font-medium">Answered</th>
                      <th className="py-2.5 font-medium">Right when answered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAE5] text-[#202820]">
                    {latestExpQuery.data.summary.map((row) => (
                      <tr
                        key={`${row.missing_pct}-${row.algorithm}`}
                        className="hover:bg-[#F5F7F5]"
                      >
                        <td className="py-2.5 pr-3 font-mono">
                          {row.missing_pct}%
                        </td>
                        <td className="py-2.5 pr-3 font-medium">
                          {formatAlgorithm(row.algorithm)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">
                          {formatPct(row.accuracy_mean)} ±{" "}
                          {formatPct(row.accuracy_std)}
                        </td>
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
        </div>
      ) : null}

      {/* Latest Predictions Panel */}
      <GlassCard
        title="Recent crop advice"
        subtitle="Your last 5 crop advice checks"
        actions={
          <Link
            to="/prediction"
            className="text-xs font-medium text-[#245C40] hover:text-[#245C40]"
          >
            New check →
          </Link>
        }
      >
        {historyQuery.isLoading ? (
          <LoadingState label="Loading recent checks…" compact />
        ) : historyQuery.isError ? (
          <ErrorBanner
            error={historyQuery.error}
            title="Unable to load recent checks"
            onRetry={() => void historyQuery.refetch()}
          />
        ) : !historyQuery.data ||
          historyQuery.data.predictions.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#737B73]">
            No crop advice checked yet. Run one on the{" "}
            <Link to="/prediction" className="text-[#245C40] underline">
              Get advice page
            </Link>
            .
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE5] text-[#737B73]">
                  <th className="py-2 pr-3 font-medium">Time</th>
                  <th className="py-2 pr-3 font-medium">Recommended Crop</th>
                  <th className="py-2 pr-3 font-medium">Approach</th>
                  <th className="py-2 pr-3 font-medium">Answered</th>
                  <th className="py-2 pr-3 font-medium">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE5] text-[#202820]">
                {historyQuery.data.predictions.map((item) => (
                  <tr key={item.prediction_id} className="hover:bg-[#F5F7F5]">
                    <td className="py-2.5 pr-3 text-[#737B73]">
                      {formatDateTime(item.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">
                      {item.abstained ? (
                        <span className="text-[#A33A3A]">
                          Not sure enough to answer
                        </span>
                      ) : (
                        <span className="capitalize text-[#245C40]">
                          {item.crop}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      {formatAlgorithm(item.strategy)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {formatPct(item.observed_ratio, 0)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <ReliabilityBadge
                        level={item.reliability_level}
                        size="sm"
                      />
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
