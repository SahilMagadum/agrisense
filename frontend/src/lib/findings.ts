import type { ExperimentAggregateRow, ExperimentDetailResponse } from "../api/types";
import { formatAlgorithm, formatPct } from "./format";

export interface KeyFinding {
  id: string;
  title: string;
  detail: string;
  tone: "emerald" | "sky" | "amber" | "violet";
}

export function computeKeyFindings(
  experiment: ExperimentDetailResponse | undefined
): KeyFinding[] {
  if (!experiment?.summary?.length) return [];

  const summary = experiment.summary;
  const levels = Array.from(new Set(summary.map((r) => r.missing_pct))).sort((a, b) => a - b);
  const highest = levels[levels.length - 1];
  const lowest = levels[0];
  const highRows = summary.filter((r) => r.missing_pct === highest);
  const findings: KeyFinding[] = [];

  if (highRows.length) {
    const best = [...highRows].sort((a, b) => b.accuracy_mean - a.accuracy_mean)[0];
    findings.push({
      id: "best-when-missing",
      title: `Best result when ${highest}% of readings are missing`,
      detail: `${formatAlgorithm(best.algorithm)} got ${formatPct(
        best.accuracy_mean
      )} of suggestions right across ${best.n_repeats} checks.`,
      tone: "emerald",
    });
  }

  if (levels.length > 1) {
    const pairs: { low: ExperimentAggregateRow; high: ExperimentAggregateRow }[] = [];
    for (const low of summary.filter((r) => r.missing_pct === lowest)) {
      const high = highRows.find((r) => r.algorithm === low.algorithm);
      if (high) pairs.push({ low, high });
    }
    if (pairs.length) {
      const steady = pairs.sort(
        (a, b) =>
          Math.abs(a.low.accuracy_mean - a.high.accuracy_mean) -
          Math.abs(b.low.accuracy_mean - b.high.accuracy_mean)
      )[0];
      findings.push({
        id: "holds-up",
        title: "Holds up best when readings go missing",
        detail: `${formatAlgorithm(steady.high.algorithm)} changed by only ${formatPct(
          Math.abs(steady.low.accuracy_mean - steady.high.accuracy_mean)
        )} from complete readings to ${highest}% missing.`,
        tone: "sky",
      });
    }
  }

  const answered = highRows.filter((r) => r.selective_accuracy_mean != null);
  if (answered.length) {
    const best = [...answered].sort(
      (a, b) => (b.selective_accuracy_mean ?? 0) - (a.selective_accuracy_mean ?? 0)
    )[0];
    findings.push({
      id: "honest-answers",
      title: "Honest about uncertainty",
      detail: `When ${formatAlgorithm(best.algorithm)} did give an answer, it was right ${formatPct(
        best.selective_accuracy_mean
      )} of the time. It held back ${formatPct(best.abstain_rate_mean)} of the time rather than guess.`,
      tone: "amber",
    });
  }

  return findings;
}
